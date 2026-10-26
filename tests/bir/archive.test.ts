/**
 * BIR archive.
 *
 * The archive is the off-site copy: invoices issued in a closed year, the
 * register rows that number them, and the fiscal years that closed. These tests
 * build one against a real database and check the artefacts (JSON, Sales Book
 * CSV, manifest) and the year boundary.
 *
 * The upload half runs against MinIO when it is reachable and skips with a
 * diagnostic when it is not — `pnpm test` must not fail on a missing optional
 * service. The upload path itself is a thin call into dubbl's existing
 * backup-storage client.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { seedOrgWithContact, setupTestDb, teardownTestDb, type SeededOrg } from "../helpers/db";
import {
  buildBirArchive,
  birArchiveKeyPrefix,
  closeAppDb,
  defaultArchiveYear,
  downloadBackup,
  runBirArchiveForOrg,
} from "../helpers/app-db";

let pool: Pool;
let org: SeededOrg;

const UNTIL_YEAR = 2025;

before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool);
  await pool.query(`UPDATE "organization" SET "bir_enabled" = true WHERE "id" = $1`, [
    org.organizationId,
  ]);
  await pool.query(`UPDATE "contact" SET "tax_number" = '123456789' WHERE "id" = $1`, [
    org.contactId,
  ]);
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

let invoiceSeq = 0;

/** Insert one invoice with an explicit issue date and exact amounts. */
async function insertInvoice(
  issueDate: string,
  options: { status?: string; total?: number; currency?: string } = {}
): Promise<string> {
  invoiceSeq += 1;
  const total = options.total ?? 11200;
  const tax = Math.round(total * 0.12);
  const result = await pool.query<{ id: string }>(
    `INSERT INTO "invoice"
       ("organization_id", "contact_id", "invoice_number", "issue_date", "due_date",
        "status", "subtotal", "tax_total", "total", "amount_due", "currency_code")
     VALUES ($1, $2, $3, $4::date, ($4::date + interval '30 days')::date,
             $5, $6, $7, $8, $8, $9)
     RETURNING "id"`,
    [
      org.organizationId,
      org.contactId,
      `ARCH-${invoiceSeq}`,
      issueDate,
      options.status ?? "draft",
      total - tax,
      tax,
      total,
      options.currency ?? "PHP",
    ]
  );
  return result.rows[0].id;
}

/** Post an invoice: the trigger issues its BIR number. */
async function finalize(invoiceId: string): Promise<void> {
  await pool.query(`UPDATE "invoice" SET "status" = 'sent', "sent_at" = now() WHERE "id" = $1`, [
    invoiceId,
  ]);
}

async function birNumberFor(invoiceId: string): Promise<string> {
  const result = await pool.query<{ bir_invoice_number: string }>(
    `SELECT "bir_invoice_number" FROM "bir_document_register"
      WHERE "invoice_id" = $1 AND "action" = 'ISSUED'`,
    [invoiceId]
  );
  assert.equal(result.rowCount, 1, `invoice ${invoiceId} was not issued a number`);
  return result.rows[0].bir_invoice_number;
}

function s3Reachable(host = "localhost", port = 9000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (value: boolean) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(1500);
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.once("timeout", () => done(false));
  });
}

test("the archive cut-off is the previous year", () => {
  assert.equal(defaultArchiveYear(new Date("2026-05-01T00:00:00Z")), 2025);
  assert.equal(defaultArchiveYear(new Date("2027-01-01T00:00:00Z")), 2026);
});

test("the archive contains issued invoices of closed years only", async () => {
  // In scope: two issued 2025 invoices, one of them cancelled after issue.
  const issuedA = await insertInvoice("2025-03-10", { total: 11200 });
  await finalize(issuedA);
  const numberA = await birNumberFor(issuedA);

  const cancelled = await insertInvoice("2025-11-02", { total: 5000 });
  await finalize(cancelled);
  const numberCancelled = await birNumberFor(cancelled);
  // Cancelling keeps the number, so the document stays in the Sales Book.
  await pool.query(`UPDATE "invoice" SET "status" = 'void', "voided_at" = now() WHERE "id" = $1`, [
    cancelled,
  ]);

  // Out of scope: a draft, and an invoice from the still-open current year.
  await insertInvoice("2025-06-01");
  const currentYear = await insertInvoice("2026-02-20");
  await finalize(currentYear);

  // A closed fiscal year for 2025.
  await pool.query(
    `INSERT INTO "fiscal_year" ("organization_id", "name", "start_date", "end_date", "is_closed")
     VALUES ($1, 'FY2025', DATE '2025-01-01', DATE '2025-12-31', true)`,
    [org.organizationId]
  );

  const archive = await buildBirArchive(org.organizationId, { untilYear: UNTIL_YEAR });

  assert.equal(archive.untilYear, UNTIL_YEAR);
  assert.equal(archive.payload.format, "bir-archive/1");
  assert.equal(archive.payload.counts.invoices, 2, "draft and current-year invoices are excluded");
  // Two ISSUED rows, plus the VOID row that cancelled one of them: the
  // cancellation is part of the archived series, not an omission.
  assert.equal(archive.payload.counts.registerRows, 3, "ISSUED x2 + VOID x1");
  assert.equal(archive.payload.counts.fiscalYears, 1);
  assert.ok(archive.payload.counts.auditLogRows > 0, "the audit trail is counted");

  const voidRow = archive.payload.register.find((row) => row.action === "VOID");
  assert.ok(voidRow, "the cancellation must be archived with the document it cancels");
  assert.equal(voidRow.birInvoiceNumber, numberCancelled);
  assert.equal(
    voidRow.reason,
    "Voided by system or script",
    "a void with no session reason records the documented default"
  );

  const numbers = archive.payload.invoices.map((inv) => inv.birInvoiceNumber).sort();
  assert.deepEqual(numbers, [numberA, numberCancelled].sort());
  assert.ok(
    archive.payload.invoices.every((inv) => inv.birInvoiceNumber?.startsWith("INV-2025-")),
    "the label year follows the document date"
  );

  const cancelledRow = archive.payload.invoices.find(
    (inv) => inv.birInvoiceNumber === numberCancelled
  );
  assert.equal(cancelledRow?.status, "void", "a cancelled document is exported, not dropped");

  // Customer identity travels with the invoice: a Sales Book needs the TIN.
  assert.equal(cancelledRow?.customerTin, "123456789");
});

test("the Sales Book CSV is complete and correctly formatted", async () => {
  const archive = await buildBirArchive(org.organizationId, { untilYear: UNTIL_YEAR });
  const lines = archive.csv.trim().split("\r\n");

  assert.equal(
    lines[0],
    "Date,Invoice No.,BIR Invoice No.,Customer TIN,Customer Name,Gross Amount,VAT Amount,Net Amount,Currency,Status"
  );
  assert.equal(lines.length, archive.payload.counts.invoices + 1);

  // Amounts are minor units in the JSON and decimal in the CSV. The fixture
  // inserts total = 11200 minor, tax = round(total * 0.12) = 1344, net = 9856:
  //   11200 -> "112.00", 1344 -> "13.44", 9856 -> "98.56"
  const gross = lines.find((line) => line.includes("112.00"));
  assert.ok(gross, `expected a 112.00 gross row in:\n${lines.join("\n")}`);
  assert.match(gross, /INV-2025-\d{6}/);
  assert.match(gross, /123456789/);
  assert.match(gross, /PHP/);
  assert.match(gross, /,13\.44,/); // VAT
  assert.match(gross, /,98\.56,/); // net

  // The JSON carries the same figures as exact minor units, not strings.
  const jsonInvoice = archive.payload.invoices.find((inv) => inv.total === 11200);
  assert.ok(jsonInvoice, "the JSON keeps exact minor units");
  assert.equal(jsonInvoice.taxTotal, 1344);
});

test("the manifest checksums the artefacts it describes", async () => {
  const archive = await buildBirArchive(org.organizationId, { untilYear: UNTIL_YEAR });
  const manifest = JSON.parse(archive.manifest) as {
    format: string;
    sha256: { json: string; csv: string };
    counts: { invoices: number };
    retentionYears: number;
  };

  assert.equal(manifest.format, "bir-archive-manifest/1");
  assert.equal(manifest.retentionYears, 10);
  assert.equal(manifest.counts.invoices, archive.payload.counts.invoices);
  assert.equal(
    manifest.sha256.json,
    createHash("sha256")
      .update(JSON.stringify({ ...archive.payload, generatedAt: undefined }, null, 2), "utf8")
      .digest("hex"),
    "the JSON checksum covers the payload, excluding the run timestamp"
  );
  assert.equal(
    manifest.sha256.csv,
    createHash("sha256").update(archive.csv, "utf8").digest("hex")
  );
});

test("the archive JSON round-trips", async () => {
  const archive = await buildBirArchive(org.organizationId, { untilYear: UNTIL_YEAR });
  const parsed = JSON.parse(archive.json) as {
    organization: { id: string; birEnabled: boolean };
    invoices: { lines: unknown[] }[];
    register: { action: string }[];
  };

  assert.equal(parsed.organization.id, org.organizationId);
  assert.equal(parsed.organization.birEnabled, true);
  assert.ok(parsed.register.some((row) => row.action === "ISSUED"));
});

const hasS3 = await s3Reachable();

test(
  "an archive run uploads JSON, CSV and a manifest to object storage",
  { skip: hasS3 ? false : "MinIO is not reachable at localhost:9000" },
  async () => {
    const run = await runBirArchiveForOrg(org.organizationId, { untilYear: UNTIL_YEAR });

    assert.equal(run.untilYear, UNTIL_YEAR);
    assert.equal(
      birArchiveKeyPrefix(org.organizationId, UNTIL_YEAR),
      `bir-archive/${org.organizationId}/${UNTIL_YEAR}`
    );
    assert.ok(run.bytes.json > 0 && run.bytes.csv > 0 && run.bytes.manifest > 0);

    // Round-trip the artefacts so this proves storage, not just a returned size.
    // The manifest must describe the JSON that was actually stored: strip the
    // run timestamp from the stored file and reproduce the checksum from it.
    const storedJson = await downloadBackup(run.keys.json);
    const uploaded = await downloadBackup(run.keys.manifest);
    const remote = JSON.parse(uploaded) as { sha256: { json: string }; organizationId: string };

    assert.equal(remote.organizationId, org.organizationId);
    assert.equal(
      remote.sha256.json,
      createHash("sha256")
        .update(JSON.stringify({ ...JSON.parse(storedJson), generatedAt: undefined }, null, 2), "utf8")
        .digest("hex"),
      "the stored manifest checksums the stored JSON"
    );
  }
);
