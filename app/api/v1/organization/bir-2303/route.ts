import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/lib/db";
import { organization } from "@/lib/db/schema";
import { getAuthContext, AuthError } from "@/lib/api/auth-context";
import { requireRole } from "@/lib/api/require-role";
import { logAudit } from "@/lib/api/audit";
import { deleteObject, getDownloadUrl, putObject } from "@/lib/s3";

/**
 * BIR Form 2303 (Certificate of Registration) for this organization.
 *
 *   POST   multipart/form-data, field `file`  -> store it, mark unverified
 *   GET                                       -> 302 to a short-lived signed URL
 *   DELETE                                    -> remove it, mark unverified
 *
 * Why a server-side upload instead of the presigned flow used elsewhere:
 * `organization.bir_2303_url` is a compliance flag as well as a document
 * pointer. Writing it before the object exists — or for a file we never looked
 * at — would let a caller claim a Certificate of Registration it never
 * uploaded. Here the bytes arrive, get checked, are stored, and only then is
 * the column updated.
 *
 * Re-uploading always clears `isBirVerified`: a verification was an assertion
 * about the *previous* document, and it must not survive a replacement.
 */

/** 10 MB. A scanned COR is a couple of pages; anything larger is not one. */
const MAX_BYTES = 10 * 1024 * 1024;

const ALLOWED_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
};

export async function POST(request: Request) {
  try {
    const ctx = await getAuthContext(request);
    requireRole(ctx, "manage:billing");

    const form = await request.formData().catch(() => null);
    if (!form) {
      return NextResponse.json(
        { error: "Expected a multipart/form-data upload." },
        { status: 400 }
      );
    }

    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Attach the BIR Form 2303 file." },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "The BIR Form 2303 must be 10 MB or smaller." },
        { status: 400 }
      );
    }
    const extension = ALLOWED_TYPES[file.type];
    if (!extension) {
      return NextResponse.json(
        { error: "Upload the BIR Form 2303 as a PDF, PNG or JPEG." },
        { status: 400 }
      );
    }

    const existing = await db.query.organization.findFirst({
      where: eq(organization.id, ctx.organizationId),
      columns: { bir2303Url: true, isBirVerified: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    }

    const key = `${ctx.organizationId}/bir-2303/${nanoid()}.${extension}`;
    try {
      await putObject(key, Buffer.from(await file.arrayBuffer()), file.type);
    } catch (err) {
      console.error("BIR 2303 upload failed:", err);
      return NextResponse.json(
        { error: "Could not store the document. Try again." },
        { status: 500 }
      );
    }

    const [updated] = await db
      .update(organization)
      .set({
        bir2303Url: key,
        isBirVerified: false,
        updatedAt: new Date(),
      })
      .where(eq(organization.id, ctx.organizationId))
      .returning();

    logAudit({
      ctx,
      action: "update",
      entityType: "organization",
      entityId: ctx.organizationId,
      changes: {
        bir2303Url: { from: existing.bir2303Url, to: key },
        isBirVerified: { from: existing.isBirVerified, to: false },
      },
      request,
    });

    return NextResponse.json(
      {
        organization: {
          id: updated.id,
          bir2303Url: updated.bir2303Url,
          isBirVerified: updated.isBirVerified,
        },
        fileName: file.name,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /organization/bir-2303 error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const ctx = await getAuthContext(request);
    requireRole(ctx, "view:data");

    const row = await db.query.organization.findFirst({
      where: eq(organization.id, ctx.organizationId),
      columns: { bir2303Url: true },
    });

    if (!row?.bir2303Url) {
      return NextResponse.json(
        { error: "No BIR Form 2303 has been uploaded." },
        { status: 404 }
      );
    }

    const url = await getDownloadUrl(row.bir2303Url, 300);
    return NextResponse.redirect(url, {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("GET /organization/bir-2303 error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await getAuthContext(request);
    requireRole(ctx, "manage:billing");

    const row = await db.query.organization.findFirst({
      where: eq(organization.id, ctx.organizationId),
      columns: { bir2303Url: true, isBirVerified: true },
    });

    if (!row?.bir2303Url) {
      return NextResponse.json(
        { error: "No BIR Form 2303 has been uploaded." },
        { status: 404 }
      );
    }

    // The row is the source of truth. If the object is already gone, the
    // organization still must stop claiming it has one.
    try {
      await deleteObject(row.bir2303Url);
    } catch (err) {
      console.error("BIR 2303 delete from storage failed:", err);
    }

    const [updated] = await db
      .update(organization)
      .set({ bir2303Url: null, isBirVerified: false, updatedAt: new Date() })
      .where(eq(organization.id, ctx.organizationId))
      .returning();

    logAudit({
      ctx,
      action: "update",
      entityType: "organization",
      entityId: ctx.organizationId,
      changes: {
        bir2303Url: { from: row.bir2303Url, to: null },
        isBirVerified: { from: row.isBirVerified, to: false },
      },
      request,
    });

    return NextResponse.json({
      organization: {
        id: updated.id,
        bir2303Url: updated.bir2303Url,
        isBirVerified: updated.isBirVerified,
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("DELETE /organization/bir-2303 error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
