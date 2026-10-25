import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/api/auth-context";
import { handleError } from "@/lib/api/response";
import { logAudit } from "@/lib/api/audit";
import { BIR_ARCHIVE_ROLE, requireBirRole } from "@/lib/bir/roles";
import { runBirArchiveForOrg } from "@/lib/bir/archive/run";

/**
 * POST /api/v1/bir/archive/run — archive this organization's closed years now.
 *
 * Runs synchronously rather than enqueueing a Trigger.dev job, so it can be
 * tested locally without a worker running. Body is optional:
 *   { "untilYear": 2025 }
 * Defaults to last year (the current year is still open and still numbering).
 *
 * Admin-only: this writes to object storage and produces the organisation's
 * official export, so it sits behind the same role as retention settings.
 */
export async function POST(request: Request) {
  try {
    const ctx = await getAuthContext(request);
    requireBirRole(ctx, BIR_ARCHIVE_ROLE);

    const body = (await request.json().catch(() => ({}))) as { untilYear?: unknown };
    const untilYear =
      typeof body.untilYear === "number" && Number.isFinite(body.untilYear)
        ? Math.trunc(body.untilYear)
        : undefined;

    const result = await runBirArchiveForOrg(ctx.organizationId, { untilYear });

    logAudit({
      ctx,
      action: "archive",
      entityType: "bir_archive",
      entityId: ctx.organizationId,
      changes: {
        untilYear: result.untilYear,
        keys: result.keys,
        counts: result.counts,
      },
      request,
    });

    return NextResponse.json({ archive: result });
  } catch (err) {
    return handleError(err);
  }
}
