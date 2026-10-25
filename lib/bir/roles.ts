/**
 * BIR roles.
 *
 * dubbl already has a permission model (lib/plans.ts + requireRole). This module
 * does NOT replace it — it expresses the three roles BIR expects in terms of the
 * permissions dubbl already enforces, so a BIR rule can be stated as
 * "Bookkeeper or above" instead of re-listing permission strings at each call
 * site and letting them drift.
 *
 * Mapping (as agreed):
 *   owner / admin              -> Admin       full, including the archive job
 *   Advisor / Standard /       -> Bookkeeper  may create, finalize, and void
 *   Invoice-only / member                      (void requires a reason)
 *   Read-only (or anything     -> Viewer      read-only; cannot finalize or void
 *   without manage:invoices)
 *
 * Notes on the mapping, so the consequences are visible rather than surprising:
 * - Roles are derived from PERMISSIONS, not from the preset's name. That means a
 *   custom role is classified by what it can actually do, and no extra database
 *   query is needed to resolve the role's name.
 * - The "Advisor" preset holds every permission, but maps to Bookkeeper as
 *   agreed. Practical consequence: an advisor cannot trigger the BIR archive
 *   job, which is Admin-only. Move "advisor" to Admin here if that bites.
 * - dubbl's own `approve:invoices` (an admin-level permission) is what actually
 *   gates finalize at the API today, so Viewer is already blocked before this
 *   layer runs. This layer is what makes the rule explicit, and it is the sole
 *   gate for the BIR archive endpoint and for the void-reason rule.
 */
import { AuthError } from "@/lib/api/auth-context";
import { hasPermission, type MemberRole } from "@/lib/plans";

export type BirRole = "Admin" | "Bookkeeper" | "Viewer";

/** Higher rank implies every capability of the lower ranks. */
const BIR_ROLE_RANK: Record<BirRole, number> = {
  Viewer: 1,
  Bookkeeper: 2,
  Admin: 3,
};

export const BIR_ROLE_DESCRIPTIONS: Record<BirRole, string> = {
  Admin: "Full access, including retention settings and the BIR archive job.",
  Bookkeeper:
    "Can create, edit and finalize documents and void one with a recorded reason. Cannot run the archive job or alter retention.",
  Viewer: "Read-only. Cannot create, finalize or void any document.",
};

export interface BirRoleSubject {
  role: MemberRole;
  /** Custom-role permission array; takes precedence, as in requireRole(). */
  permissions?: string[] | null;
}

/**
 * Classify a caller into a BIR role.
 *
 * Invoice handling is the axis: it is what separates someone who may issue a
 * document (Bookkeeper) from someone who may only read (Viewer).
 */
export function birRoleOf(subject: BirRoleSubject): BirRole {
  if (subject.role === "owner" || subject.role === "admin") return "Admin";

  const canManageInvoices = subject.permissions
    ? hasPermission(subject.permissions, "manage:invoices")
    : hasPermission(subject.role, "manage:invoices");

  return canManageInvoices ? "Bookkeeper" : "Viewer";
}

export function birRoleAtLeast(subject: BirRoleSubject, required: BirRole): boolean {
  return BIR_ROLE_RANK[birRoleOf(subject)] >= BIR_ROLE_RANK[required];
}

/**
 * Throw a 403 unless the caller holds at least `required`.
 *
 * Throws dubbl's own AuthError so the existing route error handling
 * (handleError in lib/api/response.ts) turns it into a clean 403 rather than a
 * 500.
 */
export function requireBirRole(subject: BirRoleSubject, required: BirRole): void {
  if (birRoleAtLeast(subject, required)) return;
  throw new AuthError(
    `This action requires the BIR ${required} role; your role is ${birRoleOf(subject)}.`,
    403
  );
}

export const BIR_ARCHIVE_ROLE: BirRole = "Admin";

/**
 * Guard for voiding an invoice.
 *
 * A BIR-numbered document may only be cancelled with an explanation recorded
 * against it — a cancellation with no reason is worse than no cancellation
 * record at all, because it breaks the audit of the series. Drafts carry no
 * number, so `hasBirNumber` is false and no reason is demanded.
 */
export function assertBirVoidAllowed(
  subject: BirRoleSubject,
  hasBirNumber: boolean,
  reason: string | null | undefined
): void {
  requireBirRole(subject, "Bookkeeper");

  if (hasBirNumber && !reason?.trim()) {
    throw new AuthError(
      "Voiding a BIR-numbered invoice requires a reason: supply { reason } in the request body.",
      400
    );
  }
}
