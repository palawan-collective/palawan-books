/**
 * Server-side half of the BIR compliance gate.
 *
 * Split from `lib/bir/compliance.ts` on purpose: that module is pure and is
 * imported by client components, this one reaches into the database and throws
 * `AuthError`, which `handleError` turns into a 403. Keeping the two apart is
 * what lets the banner and the API agree on the definition without dragging
 * next-auth into the browser bundle.
 */
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { organization } from "@/lib/db/schema";
import { AuthError } from "@/lib/api/auth-context";
import {
  BIR_VERIFICATION_MESSAGE,
  isBirCompliant,
  type BirComplianceOrg,
} from "./compliance";

/** The three columns that decide compliance, and nothing else. */
export async function loadBirCompliance(
  organizationId: string
): Promise<BirComplianceOrg | null> {
  const row = await db.query.organization.findFirst({
    where: eq(organization.id, organizationId),
    columns: { tin: true, bir2303Url: true, isBirVerified: true },
  });
  return row ?? null;
}

/**
 * Throw a 403 unless the organization may issue BIR documents.
 *
 * Call this immediately after the auth/role checks and BEFORE any work that
 * would have a lasting effect (sending an email, issuing a BIR serial number,
 * rendering a document). An unverified org must not be able to do half of a
 * finalize and then fail.
 */
export async function assertBirCompliant(organizationId: string): Promise<void> {
  const org = await loadBirCompliance(organizationId);
  if (!isBirCompliant(org)) {
    throw new AuthError(BIR_VERIFICATION_MESSAGE, 403);
  }
}
