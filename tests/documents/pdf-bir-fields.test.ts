/**
 * BIR fields on the printed invoice.
 *
 * A Philippine sales invoice is not a valid document unless it shows:
 *   - the seller's TIN and branch code,
 *   - the buyer's TIN and branch code,
 *   - the BIR-issued invoice number,
 *   - and, when the prices already include VAT, that fact ("VAT Inclusive").
 *
 * An examiner rejects the document over any one of those, so they are asserted
 * here against the same HTML generator the PDF renderer mirrors. The renderer
 * itself is exercised as a smoke test (it must still produce a PDF buffer),
 * because a PDF's text layer is compressed and cannot be pattern-matched
 * cheaply; the HTML is the readable source of truth for the content.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateInvoiceHtml } from "../../lib/documents/pdf-generator";
import { renderInvoicePdf } from "../../lib/documents/pdf-renderer";

const phOrg = {
  name: "Palawan Collective Trading",
  address: "Rizal St, El Nido, Palawan",
  taxId: null,
  tin: "123-456-789",
  branchCode: "00000",
  registrationNumber: "DTI-2026-001",
  phone: "+63 917 000 0000",
  email: "billing@example.ph",
  countryCode: "PH",
};

const phInvoice = {
  invoiceNumber: "INV-2026-000042",
  birInvoiceNumber: "BIR-2026-000042",
  issueDate: "2026-03-01",
  dueDate: "2026-03-31",
  status: "sent",
  contactName: "Boracay Beach Resort",
  contactEmail: "ap@example.ph",
  contactAddress: "Station 2, Boracay",
  contactTaxNumber: null,
  contactTin: "987-654-321",
  contactBranchCode: "00001",
  isTaxInclusive: true,
  lines: [
    {
      description: "Deluxe room, 1 night",
      quantity: 100,
      unitPrice: 250_000,
      taxAmount: 26_786,
      amount: 223_214,
    },
  ],
  subtotal: 223_214,
  taxTotal: 26_786,
  total: 250_000,
  amountPaid: 0,
  amountDue: 250_000,
  currencyCode: "PHP",
  reference: null,
  notes: null,
};

const template = { accentColor: "#10b981", showTaxBreakdown: true };

test("the printed invoice shows the seller's TIN and branch code", () => {
  const html = generateInvoiceHtml(phInvoice, phOrg, template);

  assert.match(html, /TIN: 123-456-789-00000/);
});

test("the printed invoice shows the buyer's TIN and branch code", () => {
  const html = generateInvoiceHtml(phInvoice, phOrg, template);

  assert.match(html, /TIN: 987-654-321-00001/);
});

test("the printed invoice shows the BIR invoice number", () => {
  const html = generateInvoiceHtml(phInvoice, phOrg, template);

  assert.match(html, /BIR Invoice No/);
  assert.match(html, /BIR-2026-000042/);
});

test("a tax-inclusive invoice says so under the total", () => {
  const html = generateInvoiceHtml(phInvoice, phOrg, template);

  assert.match(html, /VAT Inclusive/);
  assert.match(html, /VAT ₱267\.86/);
});

test("a tax-exclusive invoice does not claim to include VAT", () => {
  const html = generateInvoiceHtml(
    { ...phInvoice, isTaxInclusive: false },
    phOrg,
    template
  );

  assert.doesNotMatch(html, /VAT Inclusive/);
});

test("a non-PH document keeps its generic tax label", () => {
  // No TIN on either party: the previous behaviour must be unchanged, or every
  // existing non-Philippine invoice changes appearance.
  const html = generateInvoiceHtml(
    {
      ...phInvoice,
      contactTin: null,
      contactBranchCode: null,
      contactTaxNumber: "GB123456789",
      isTaxInclusive: false,
    },
    { ...phOrg, tin: null, branchCode: null, taxId: "GB999999999", countryCode: "GB" },
    template
  );

  assert.match(html, /VAT: GB999999999/);
  assert.match(html, /VAT: GB123456789/);
  assert.doesNotMatch(html, /TIN:/);
});

test("a partial TIN is not printed as if it were valid", () => {
  // formatTin validates the digit count. A half-entered TIN must fall back to
  // the generic tax number rather than print "TIN: 123-45" on a legal document.
  const html = generateInvoiceHtml(phInvoice, { ...phOrg, tin: "12345" }, template);

  assert.doesNotMatch(html, /TIN: 123/);
});

test("the PDF renderer still produces a document for the same data", async () => {
  const buffer = await renderInvoicePdf(
    {
      invoiceNumber: phInvoice.invoiceNumber,
      birInvoiceNumber: phInvoice.birInvoiceNumber,
      issueDate: phInvoice.issueDate,
      dueDate: phInvoice.dueDate,
      lines: phInvoice.lines,
      subtotal: phInvoice.subtotal,
      taxTotal: phInvoice.taxTotal,
      total: phInvoice.total,
      isTaxInclusive: true,
      amountPaid: 0,
      amountDue: 250_000,
      currencyCode: "PHP",
      reference: null,
      notes: null,
    },
    phOrg,
    {
      name: phInvoice.contactName,
      email: phInvoice.contactEmail,
      address: phInvoice.contactAddress,
      taxNumber: null,
      tin: phInvoice.contactTin,
      branchCode: phInvoice.contactBranchCode,
    },
    template
  );

  const bytes = new Uint8Array(buffer);
  assert.equal(Buffer.from(bytes.subarray(0, 4)).toString("latin1"), "%PDF");
  assert.ok(bytes.length > 1000, `expected a real PDF, got ${bytes.length} bytes`);
});
