import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { member, organization, users } from "@/lib/db/schema";

/**
 * Passwordless entry for the mock-data demo instance.
 *
 * Enabled only when SUSI_DEMO_LOGIN=1. Never enable it on a deployment that
 * holds real customer books: anyone who reaches /sign-in gets the demo owner's
 * session.
 *
 * The demo organisation is SUSI_DEMO_ORG_SLUG when set, otherwise the first of
 * the known demo slugs that exists in the database.
 */
const DEFAULT_DEMO_SLUGS = ["azarraga-glass", "100-cafe-moto"];

export function isDemoLoginEnabled(): boolean {
  return process.env.SUSI_DEMO_LOGIN === "1";
}

export async function resolveDemoOwner() {
  if (!isDemoLoginEnabled()) return null;

  const configured = process.env.SUSI_DEMO_ORG_SLUG;
  const slugs = configured ? [configured] : DEFAULT_DEMO_SLUGS;

  for (const slug of slugs) {
    const org = await db.query.organization.findFirst({
      where: eq(organization.slug, slug),
    });
    if (!org) continue;

    const ownerMembership = await db.query.member.findFirst({
      where: and(eq(member.organizationId, org.id), eq(member.role, "owner")),
    });
    if (!ownerMembership) continue;

    const owner = await db.query.users.findFirst({
      where: eq(users.id, ownerMembership.userId),
    });
    if (!owner?.email) continue;

    return { owner, org };
  }
  return null;
}
