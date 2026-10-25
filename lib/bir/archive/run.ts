/**
 * BIR archive: run an export and put it in object storage.
 *
 * Storage reuses dubbl's existing S3/MinIO client (`lib/api/backup-storage.ts`),
 * so the archive needs no new dependency and no new credentials — whatever the
 * deployment already uses for backups is what the BIR archive uses.
 *
 * Object layout is deterministic, so re-running a year overwrites its artefacts
 * rather than scattering duplicates:
 *
 *   bir-archive/{organizationId}/{untilYear}/invoices.json
 *   bir-archive/{organizationId}/{untilYear}/sales-book.csv
 *   bir-archive/{organizationId}/{untilYear}/manifest.json
 *
 * The manifest carries a sha256 of each artefact, so a stored file can be proven
 * to be the one that was exported.
 */
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { organization } from "@/lib/db/schema";
import { uploadBackup } from "@/lib/api/backup-storage";
import { BIR_ARCHIVE_FORMAT, buildBirArchive, type BirArchivePayload } from "./export";

export interface BirArchiveRunResult {
  organizationId: string;
  untilYear: number;
  keys: { json: string; csv: string; manifest: string };
  bytes: { json: number; csv: number; manifest: number };
  counts: BirArchivePayload["counts"];
}

export function birArchiveKeyPrefix(organizationId: string, untilYear: number): string {
  return `bir-archive/${organizationId}/${untilYear}`;
}

/** Export one closed year for one organization and upload all three artefacts. */
export async function runBirArchiveForOrg(
  organizationId: string,
  options: { untilYear?: number; now?: Date } = {}
): Promise<BirArchiveRunResult> {
  const archive = await buildBirArchive(organizationId, options);
  const prefix = birArchiveKeyPrefix(organizationId, archive.untilYear);

  const keys = {
    json: `${prefix}/invoices.json`,
    csv: `${prefix}/sales-book.csv`,
    manifest: `${prefix}/manifest.json`,
  };

  const bytes = {
    json: await uploadBackup(keys.json, archive.json, "application/json"),
    csv: await uploadBackup(keys.csv, archive.csv, "text/csv; charset=utf-8"),
    manifest: await uploadBackup(keys.manifest, archive.manifest, "application/json"),
  };

  return {
    organizationId,
    untilYear: archive.untilYear,
    keys,
    bytes,
    counts: archive.payload.counts,
  };
}

/**
 * Run the archive for every BIR-enabled organization. This is what the monthly
 * scheduled task calls: an organization is only archived once it has been
 * flagged as a BIR tenant (`organization.bir_enabled`).
 */
export async function runBirArchiveForAllBirOrgs(
  options: { untilYear?: number; now?: Date } = {}
): Promise<{ organizations: number; results: BirArchiveRunResult[]; failures: { organizationId: string; error: string }[] }> {
  const orgs = await db.query.organization.findMany({
    where: eq(organization.birEnabled, true),
    columns: { id: true },
  });

  const results: BirArchiveRunResult[] = [];
  const failures: { organizationId: string; error: string }[] = [];

  // Sequential on purpose: one tenant's failure must not abandon the others, and
  // archiving is an off-peak monthly job, not a latency-sensitive path.
  for (const org of orgs) {
    try {
      results.push(await runBirArchiveForOrg(org.id, options));
    } catch (error) {
      failures.push({
        organizationId: org.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { organizations: orgs.length, results, failures };
}

export { BIR_ARCHIVE_FORMAT };
