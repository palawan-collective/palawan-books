import { z } from "zod";

/**
 * Philippine BIR taxpayer identifiers: TIN and branch code.
 *
 * A TIN is nine digits. Anything longer is a TIN *plus* a branch code, and the
 * two are printed together as `123-456-789-00000`. The branch code is five
 * digits, and `00000` means "head office" — which is why it is the default and
 * why "no branch code" is not the same as "unknown branch": a document printed
 * without one is not a valid BIR document.
 *
 * Storage is always the bare digits. Hyphens, spaces and full-width characters
 * are a presentation concern: a TIN stored as "123-456-789" and one stored as
 * "123456789" are the same taxpayer, and letting both exist is how a Sales Book
 * ends up with two entries for one customer. Normalise on the way in, format on
 * the way out.
 *
 * These schemas are used by the contact and organization routes. They are
 * deliberately lenient about separators and strict about digit count — a user
 * pasting "123-456-789" from their Certificate of Registration should not be
 * told they typed it wrong.
 */

export const TIN_DIGITS = 9;
export const BRANCH_CODE_DIGITS = 5;
/** BIR's code for the head office / single-establishment taxpayer. */
export const DEFAULT_BRANCH_CODE = "00000";

/** Strip every non-digit. Full-width digits are normalised first. */
export function digitsOnly(value: string): string {
  const halfWidth = value.replace(/[０-９]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0xfee0)
  );
  return halfWidth.replace(/\D/g, "");
}

export function isValidTin(value: string | null | undefined): boolean {
  if (value == null) return false;
  return digitsOnly(value).length === TIN_DIGITS;
}

export function isValidBranchCode(value: string | null | undefined): boolean {
  if (value == null) return false;
  return digitsOnly(value).length === BRANCH_CODE_DIGITS;
}

/**
 * `123-456-789-00000`, or null when there is no TIN to print.
 * The branch code falls back to head office, because a TIN without one is
 * incomplete on a BIR document rather than branch-less.
 */
export function formatTin(
  tin: string | null | undefined,
  branchCode: string | null | undefined = DEFAULT_BRANCH_CODE
): string | null {
  const digits = tin == null ? "" : digitsOnly(tin);
  if (digits.length !== TIN_DIGITS) return null;
  const branch = digitsOnly(branchCode ?? "") || DEFAULT_BRANCH_CODE;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 9)}-${branch}`;
}

/**
 * Contact TIN. `undefined` passes through untouched so a PATCH that omits the
 * field leaves the stored value alone; `null` or "" clears it.
 */
export const tinSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const digits = digitsOnly(value);
    return digits === "" ? null : digits;
  })
  .refine((value) => value === undefined || value === null || value.length === TIN_DIGITS, {
    message: `TIN must be exactly ${TIN_DIGITS} digits (e.g. 123-456-789)`,
  });

/**
 * BIR branch code. Empty, null or omitted all mean head office — the field has
 * a usable default, so "I didn't say" and "00000" are the same answer. An
 * explicit `undefined` still passes through untouched for PATCH.
 */
export const branchCodeSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    const digits = digitsOnly(value ?? "");
    return digits === "" ? DEFAULT_BRANCH_CODE : digits;
  })
  .refine((value) => value === undefined || value.length === BRANCH_CODE_DIGITS, {
    message: `Branch code must be exactly ${BRANCH_CODE_DIGITS} digits (00000 for head office)`,
  });

/** BIR Revenue District Office code, e.g. "075" for Palawan. Digits only. */
export const rdoCodeSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const digits = digitsOnly(value);
    return digits === "" ? null : digits;
  })
  .refine((value) => value === undefined || value === null || value.length <= 3, {
    message: "RDO code is at most 3 digits (e.g. 075)",
  });
