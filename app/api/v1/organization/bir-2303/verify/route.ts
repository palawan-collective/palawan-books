import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { organization } from "@/lib/db/schema";
import { getAuthContext, AuthError } from "@/lib/api/auth-context";
import { requireRole } from "@/lib/api/require-role";
import { logAudit } from "@/lib/api/audit";
import { isValidTin } from "@/lib/bir/format";

/**
 * Mark the uploaded BIR Form 2303 as verified, unlocking BIR documents.
 *
 * Manual review is the intended long-term flow. For now this is an
 * administrator's own attestation: they state that the uploaded certificate
 * matches the taxpayer details on file. That is why it is gated on
 * `manage:billing` (owner/admin) and why it refuses to run unless both the TIN
 * and the document exist — a "verified" org with no TIN would pass the
 * compliance check while still printing an invalid invoice.
 *
 * Deliberately not wired to any external BIR API: there is no public
 * verification endpoint, and inventing one would produce false confidence.
 */
export async function POST(request: Request) {
  try {
    const ctx = await getAuthContext(request);
    requireRole(ctx, "manage:billing");

    const current = await db.query.organization.findFirst({
      where: eq(organization.id, ctx.organizationId),
      columns: { tin: true, bir2303Url: true, isBirVerified: true },
    });

    if (!current) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    }

    if (!current.tin || !isValidTin(current.tin)) {
      return NextResponse.json(
        { error: "Add your 9-digit TIN before verifying BIR registration." },
        { status: 400 }
      );
    }

    if (!current.bir2303Url) {
      return NextResponse.json(
        { error: "Upload your BIR Form 2303 before verifying." },
        { status: 400 }
      );
    }

    if (current.isBirVerified) {
      return NextResponse.json({
        organization: { id: ctx.organizationId, isBirVerified: true },
        alreadyVerified: true,
      });
    }

    const [updated] = await db
      .update(organization)
      .set({ isBirVerified: true, updatedAt: new Date() })
      .where(eq(organization.id, ctx.organizationId))
      .returning();

    logAudit({
      ctx,
      action: "update",
      entityType: "organization",
      entityId: ctx.organizationId,
      changes: { isBirVerified: { from: false, to: true } },
      request,
    });

    return NextResponse.json({
      organization: {
        id: updated.id,
        isBirVerified: updated.isBirVerified,
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /organization/bir-2303/verify error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
