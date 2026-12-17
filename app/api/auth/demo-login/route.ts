import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { member, organization, users } from "@/lib/db/schema";

/**
 * Hands the browser the shared demo account so /sign-in can enter the test
 * workspace without typing an email or password.
 *
 * Guardrails:
 * - Off unless SUSI_DEMO_LOGIN=1 and SUSI_DEMO_PASSWORD is set.
 * - Only the owner of the demo organisation (default `100-cafe-moto`) is
 *   returned; nothing is read from a customer organisation.
 * - This is for the mock-data demo instance only. Never enable it on a
 *   deployment that holds real customer books.
 */
export async function GET() {
  if (process.env.SUSI_DEMO_LOGIN !== "1") {
    return NextResponse.json({ error: "Demo login is not enabled" }, { status: 404 });
  }
  const password = process.env.SUSI_DEMO_PASSWORD;
  const slug = process.env.SUSI_DEMO_ORG_SLUG ?? "100-cafe-moto";
  if (!password) {
    return NextResponse.json({ error: "Demo login is not configured" }, { status: 404 });
  }

  const org = await db.query.organization.findFirst({
    where: eq(organization.slug, slug),
  });
  if (!org) {
    return NextResponse.json({ error: "Demo organization not found" }, { status: 404 });
  }

  const ownerMembership = await db.query.member.findFirst({
    where: and(eq(member.organizationId, org.id), eq(member.role, "owner")),
  });
  if (!ownerMembership) {
    return NextResponse.json({ error: "Demo owner not found" }, { status: 404 });
  }

  const owner = await db.query.users.findFirst({
    where: eq(users.id, ownerMembership.userId),
  });
  if (!owner?.email) {
    return NextResponse.json({ error: "Demo owner has no email" }, { status: 404 });
  }

  return NextResponse.json({
    email: owner.email,
    password,
    organizationId: org.id,
    organizationName: org.name,
  });
}
