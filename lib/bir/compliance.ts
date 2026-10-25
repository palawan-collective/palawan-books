/**
 * BIR compliance gate.
 *
 * A Philippine taxpayer may only issue BIR-registered documents once Revenue
 * has actually registered them. The proof of registration is BIR Form 2303
 * (Certificate of Registration), and the whole point of this module is that
 * "the user typed a TIN" is NOT that proof: anyone can type nine digits.
 *
 * The rule enforced here is therefore three conditions, all required:
 *   1. a TIN on file,
 *   2. an uploaded BIR Form 2303,
 *   3. an explicit verification mark (`isBirVerified`).
 *
 * While any condition is missing the organization is in "BIR pending" state:
 * it may create and edit drafts, but it may not finalize an invoice, print one,
 * or run any BIR report. Drafts are deliberately allowed — a bookkeeper needs
 * to prepare the paperwork before registration comes through.
 *
 * This file is intentionally dependency-free (no db, no auth, no Next imports)
 * so the dashboard banner, the API routes and the tests can all share exactly
 * one definition of "compliant". The database-loading guard lives in
 * `lib/bir/compliance-guard.ts`.
 */

/** BIR taxpayer classifications from the Certificate of Registration. */
export const BIR_TAX_TYPES = ["VAT", "Percentage", "Exempt"] as const;

export type BirTaxType = (typeof BIR_TAX_TYPES)[number];

export function isBirTaxType(value: unknown): value is BirTaxType {
  return typeof value === "string" && (BIR_TAX_TYPES as readonly string[]).includes(value);
}

/** The fields of `organization` that decide compliance. */
export interface BirComplianceOrg {
  tin?: string | null;
  bir2303Url?: string | null;
  isBirVerified?: boolean | null;
}

export const BIR_VERIFICATION_MESSAGE =
  "BIR Verification Pending. Upload your BIR Form 2303 in Settings.";

/**
 * True only when all three registration conditions hold.
 *
 * `isBirVerified` must be strictly `true`: a null (a row written before the
 * column existed, or by a client that omits it) is unverified, never verified.
 */
export function isBirCompliant(org: BirComplianceOrg | null | undefined): boolean {
  if (!org) return false;
  return (
    typeof org.tin === "string" &&
    org.tin.trim() !== "" &&
    typeof org.bir2303Url === "string" &&
    org.bir2303Url.trim() !== "" &&
    org.isBirVerified === true
  );
}

/**
 * Human-readable list of what is still missing. Used by the settings page and
 * the dashboard banner so the message names the actual next step instead of
 * repeating "not compliant".
 */
export function birComplianceBlockers(
  org: BirComplianceOrg | null | undefined
): string[] {
  if (!org) return ["Organization details have not been loaded yet."];
  const blockers: string[] = [];
  if (!org.tin || org.tin.trim() === "") {
    blockers.push("TIN is not set.");
  }
  if (!org.bir2303Url || org.bir2303Url.trim() === "") {
    blockers.push("BIR Form 2303 (Certificate of Registration) has not been uploaded.");
  }
  if (org.isBirVerified !== true) {
    blockers.push("Registration has not been verified yet.");
  }
  return blockers;
}
