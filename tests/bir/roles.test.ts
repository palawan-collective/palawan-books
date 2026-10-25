/**
 * BIR roles.
 *
 * Pure policy tests: the mapping from dubbl's permissions to the three BIR roles
 * and the guards built on it. No database is involved — which is the point of
 * keeping lib/bir/roles.ts free of queries.
 *
 * Note what IS and IS NOT enforced here. dubbl's own `approve:invoices` is an
 * admin-level permission, so a Viewer is already refused finalize/void by
 * requireRole() before this layer runs. The rules this layer is solely
 * responsible for are: the void-reason requirement, and the Admin-only archive.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { ALL_PERMISSIONS, PRESET_ROLES, READ_ONLY_PERMISSIONS } from "../../lib/plans";
import {
  assertBirVoidAllowed,
  birRoleAtLeast,
  birRoleOf,
  BIR_ARCHIVE_ROLE,
  closeAppDb,
  requireBirRole,
} from "../helpers/app-db";

after(async () => {
  await closeAppDb();
});

function presetPermissions(name: string): string[] {
  const preset = PRESET_ROLES.find((role) => role.name === name);
  assert.ok(preset, `preset role ${name} not found`);
  return preset.permissions;
}

function statusOf(err: unknown): number | undefined {
  return (err as { status?: number } | undefined)?.status;
}

test("owner and admin map to Admin", () => {
  assert.equal(birRoleOf({ role: "owner" }), "Admin");
  assert.equal(birRoleOf({ role: "admin" }), "Admin");
  // Even when a custom role is attached, the legacy admin role wins.
  assert.equal(birRoleOf({ role: "admin", permissions: READ_ONLY_PERMISSIONS }), "Admin");
});

test("the Read-only preset maps to Viewer", () => {
  assert.equal(birRoleOf({ role: "member", permissions: presetPermissions("Read-only") }), "Viewer");
});

test("Standard, Invoice-only and Advisor presets map to Bookkeeper", () => {
  assert.equal(birRoleOf({ role: "member", permissions: presetPermissions("Standard") }), "Bookkeeper");
  assert.equal(birRoleOf({ role: "member", permissions: presetPermissions("Invoice-only") }), "Bookkeeper");

  // Advisor holds EVERY permission yet maps to Bookkeeper, as agreed. Asserted
  // explicitly because it is the surprising case: it means an advisor cannot run
  // the BIR archive job (see BIR_ARCHIVE_ROLE below).
  assert.equal(birRoleOf({ role: "member", permissions: presetPermissions("Advisor") }), "Bookkeeper");
  assert.deepEqual(presetPermissions("Advisor"), ALL_PERMISSIONS);
});

test("a legacy member with no custom role maps to Bookkeeper", () => {
  assert.equal(birRoleOf({ role: "member" }), "Bookkeeper");
});

test("a custom role is classified by what it can do, not by its name", () => {
  // Can invoice -> Bookkeeper, even though it has nothing else.
  assert.equal(birRoleOf({ role: "member", permissions: ["view:data", "manage:invoices"] }), "Bookkeeper");
  // Cannot invoice -> Viewer, even though it can do other things.
  assert.equal(birRoleOf({ role: "member", permissions: ["view:data", "manage:bills"] }), "Viewer");
});

test("rank comparison is ordered Viewer < Bookkeeper < Admin", () => {
  const viewer = { role: "member" as const, permissions: READ_ONLY_PERMISSIONS };
  const bookkeeper = { role: "member" as const, permissions: presetPermissions("Standard") };
  const admin = { role: "owner" as const };

  assert.ok(birRoleAtLeast(viewer, "Viewer"));
  assert.ok(!birRoleAtLeast(viewer, "Bookkeeper"));
  assert.ok(!birRoleAtLeast(viewer, "Admin"));

  assert.ok(birRoleAtLeast(bookkeeper, "Viewer"));
  assert.ok(birRoleAtLeast(bookkeeper, "Bookkeeper"));
  assert.ok(!birRoleAtLeast(bookkeeper, "Admin"));

  assert.ok(birRoleAtLeast(admin, "Admin"));
});

test("a Viewer is refused every mutating BIR action with a 403", () => {
  const viewer = { role: "member" as const, permissions: READ_ONLY_PERMISSIONS };

  for (const required of ["Bookkeeper", "Admin"] as const) {
    assert.throws(
      () => requireBirRole(viewer, required),
      (err: unknown) => {
        assert.equal(statusOf(err), 403, `expected 403 for ${required}`);
        assert.match((err as Error).message, /BIR/);
        return true;
      }
    );
  }

  // A Bookkeeper passes the Bookkeeper gate but not the Admin one.
  const bookkeeper = { role: "member" as const, permissions: presetPermissions("Standard") };
  assert.doesNotThrow(() => requireBirRole(bookkeeper, "Bookkeeper"));
  assert.throws(() => requireBirRole(bookkeeper, "Admin"), (err: unknown) => statusOf(err) === 403);
});

test("only Admin may run the BIR archive job", () => {
  assert.equal(BIR_ARCHIVE_ROLE, "Admin");

  const bookkeeper = { role: "member" as const, permissions: presetPermissions("Standard") };
  const advisor = { role: "member" as const, permissions: presetPermissions("Advisor") };
  const admin = { role: "admin" as const };

  assert.throws(() => requireBirRole(bookkeeper, BIR_ARCHIVE_ROLE), (err: unknown) => statusOf(err) === 403);
  assert.throws(() => requireBirRole(advisor, BIR_ARCHIVE_ROLE), (err: unknown) => statusOf(err) === 403);
  assert.doesNotThrow(() => requireBirRole(admin, BIR_ARCHIVE_ROLE));
});

test("voiding: a Viewer is refused, a numbered document needs a reason", () => {
  const viewer = { role: "member" as const, permissions: READ_ONLY_PERMISSIONS };
  const bookkeeper = { role: "member" as const, permissions: presetPermissions("Standard") };

  // Viewer: refused regardless of reason.
  assert.throws(
    () => assertBirVoidAllowed(viewer, true, "customer cancelled"),
    (err: unknown) => statusOf(err) === 403
  );
  assert.throws(
    () => assertBirVoidAllowed(viewer, false, "customer cancelled"),
    (err: unknown) => statusOf(err) === 403
  );

  // Bookkeeper + BIR-numbered document + no reason: refused with 400.
  for (const empty of ["", "   ", null, undefined]) {
    assert.throws(
      () => assertBirVoidAllowed(bookkeeper, true, empty),
      (err: unknown) => {
        assert.equal(statusOf(err), 400, `expected 400 for reason ${JSON.stringify(empty)}`);
        return true;
      }
    );
  }

  // Bookkeeper + reason: allowed.
  assert.doesNotThrow(() => assertBirVoidAllowed(bookkeeper, true, "Guest cancelled the booking"));

  // Bookkeeper + draft (no number): allowed with no reason — nothing is cancelled
  // from the series, so there is nothing to explain.
  assert.doesNotThrow(() => assertBirVoidAllowed(bookkeeper, false, ""));
});
