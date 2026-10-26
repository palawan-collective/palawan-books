import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { organization, member, users, subscription, journalEntry } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";
import { isValidCurrencyCode } from "@/lib/currency/iso4217";
import { auth } from "@/lib/auth";
import { getAuthContext, AuthError } from "@/lib/api/auth-context";
import { requireRole } from "@/lib/api/require-role";
import { z } from "zod";
import { randomUUID } from "crypto";
import { isValidBusinessType } from "@/lib/data/business-types";
import { checkOrganizationLimit, LimitExceededError } from "@/lib/api/check-limit";
import { logAudit, diffChanges } from "@/lib/api/audit";
import { getSiteSetting, isSelfHostedUnlimited } from "@/lib/site-settings";
import { render } from "@react-email/render";
import { createElement } from "react";
import { OrgCreatedEmail } from "@/lib/email/templates/org-created";
import { sendPlatformEmail } from "@/lib/email/resend-client";
import { seedDefaultAccounts } from "@/lib/db/default-accounts";
import { tinSchema, branchCodeSchema, rdoCodeSchema } from "@/lib/bir/format";
import { BIR_TAX_TYPES, isBirTaxType } from "@/lib/bir/compliance";
import { ensureTaxRatesSeeded } from "@/lib/api/tax-profiles";
import { toAppUrl } from "@/lib/public-url";

const updateSchema = z
  .object({
    name: z.string().min(1).optional(),
    slug: z.string().min(1).optional(),
    country: z.string().min(1).optional().nullable(),
    businessType: z.string().min(1).optional().nullable(),
    defaultCurrency: z.string().min(1).optional(),
    fiscalYearStartMonth: z.number().min(1).max(12).optional(),
    countryCode: z.string().max(2).nullable().optional(),
    taxId: z.string().nullable().optional(),
    // BIR seller identity. `registeredName` is the name on the Certificate of
    // Registration, which is NOT necessarily the trading name in `name`.
    registeredName: z.string().nullable().optional(),
    tin: tinSchema,
    branchCode: branchCodeSchema,
    rdoCode: rdoCodeSchema,
    // BIR taxpayer classification. Authoritative over `vatRegistered`, which is
    // derived from it; see the derivation in PATCH.
    taxType: z
      .union([z.string(), z.null()])
      .optional()
      .refine((value) => value === undefined || value === null || isBirTaxType(value), {
        message: `Tax type must be one of: ${BIR_TAX_TYPES.join(", ")}`,
      }),
    psicCode: z.string().trim().max(20).nullable().optional(),
    vatRegistered: z.boolean().optional(),
    businessRegistrationNumber: z.string().nullable().optional(),
    legalEntityType: z.string().nullable().optional(),
    addressStreet: z.string().nullable().optional(),
    addressBarangay: z.string().trim().max(120).nullable().optional(),
    addressCity: z.string().nullable().optional(),
    addressState: z.string().nullable().optional(),
    addressPostalCode: z.string().nullable().optional(),
    addressCountry: z.string().nullable().optional(),
    contactPhone: z.string().nullable().optional(),
    contactEmail: z.string().nullable().optional(),
    contactWebsite: z.string().nullable().optional(),
    defaultPaymentTerms: z.string().nullable().optional(),
    industrySector: z.string().nullable().optional(),
    referralSource: z.string().nullable().optional(),
    // Simple / Pro dashboard mode. A visual filter only: the journals posted are
    // identical, so switching never rewrites the books.
    uiMode: z.enum(["Pro", "Simple"]).optional(),
    // Getting-started checklist: client sends true to mark onboarding done
    // (stored as now()), or null to re-open it. Coerced to a Date below.
    onboardingCompleted: z.boolean().optional(),
  })
  .refine(
    (data) => {
      if (data.businessType && (data.countryCode || data.country)) {
        const code = data.countryCode || data.country!;
        return isValidBusinessType(code, data.businessType);
      }
      return true;
    },
    { message: "Invalid business type for the selected country", path: ["businessType"] }
  );

const createSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/),
  // Optional at creation. When present, the org gets its country's chart of
  // accounts and standard tax rates immediately instead of waiting for the
  // onboarding PATCH — otherwise a new org can post transactions against an
  // empty chart and end up with the four accounts that journal-automation
  // happens to create on demand.
  countryCode: z
    .string()
    .trim()
    .length(2)
    .transform((code) => code.toUpperCase())
    .optional(),
  defaultCurrency: z
    .string()
    .min(1)
    .refine(isValidCurrencyCode, { message: "Unrecognized currency code" })
    .optional(),
});

export async function GET(request: Request) {
  try {
    // If x-organization-id header present, return single org
    const orgId = request.headers.get("x-organization-id");
    if (orgId) {
      const ctx = await getAuthContext(request);
      const org = await db.query.organization.findFirst({
        where: eq(organization.id, ctx.organizationId),
      });
      return NextResponse.json({ organization: org });
    }

    // Otherwise list all orgs for the session user
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const memberships = await db.query.member.findMany({
      where: eq(member.userId, session.user.id),
      with: { organization: true },
    });

    // Enrich with role and member count
    const orgIds = memberships.map((m) => m.organizationId);
    let memberCounts: Record<string, number> = {};

    if (orgIds.length > 0) {
      const counts = await db
        .select({
          organizationId: member.organizationId,
          count: sql<number>`count(*)::int`,
        })
        .from(member)
        .where(
          sql`${member.organizationId} IN ${orgIds}`
        )
        .groupBy(member.organizationId);
      memberCounts = Object.fromEntries(
        counts.map((c) => [c.organizationId, c.count])
      );
    }

    return NextResponse.json({
      organizations: memberships.map((m) => ({
        ...m.organization,
        role: m.role,
        memberCount: memberCounts[m.organizationId] || 1,
      })),
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createSchema.parse(body);

    // Check if user is allowed to create organizations
    const allowUserOrgCreation = await getSiteSetting("allow_user_org_creation");
    if (allowUserOrgCreation !== "true") {
      const [user, existingMembership] = await Promise.all([
        db.query.users.findFirst({
          where: eq(users.id, session.user.id),
          columns: { isSiteAdmin: true },
        }),
        db.query.member.findFirst({
          where: eq(member.userId, session.user.id),
          columns: { id: true },
        }),
      ]);

      if (!user?.isSiteAdmin && existingMembership) {
        return NextResponse.json(
          { error: "Only administrators can create organizations" },
          { status: 403 }
        );
      }
    }

    // Check org limit
    await checkOrganizationLimit(session.user.id);

    // Check slug uniqueness
    const existing = await db.query.organization.findFirst({
      where: eq(organization.slug, parsed.slug),
    });
    if (existing) {
      return NextResponse.json({ error: "Slug already taken" }, { status: 409 });
    }

    // Create org + owner membership + subscription in a transaction
    const orgId = randomUUID();
    // A Philippine tenant that books in USD ends up with peso BIR books in the
    // wrong currency, so default the peso. Only PH is mapped: guessing a
    // currency for any other country would be inventing business data, and the
    // caller can always pass defaultCurrency explicitly.
    const defaultCurrency =
      parsed.defaultCurrency ?? (parsed.countryCode === "PH" ? "PHP" : undefined);
    await db.transaction(async (tx) => {
      await tx.insert(organization).values({
        id: orgId,
        name: parsed.name,
        slug: parsed.slug,
        // `country` is the older free-text twin of `countryCode`; set both so the
        // two never disagree (chart seeding reads countryCode, tax seeding reads
        // `countryCode || country`).
        ...(parsed.countryCode
          ? { countryCode: parsed.countryCode, country: parsed.countryCode }
          : {}),
        ...(defaultCurrency ? { defaultCurrency } : {}),
      });
      await tx.insert(member).values({
        organizationId: orgId,
        userId: session.user!.id!,
        role: "owner",
      });
      const selfHosted = isSelfHostedUnlimited();
      await tx.insert(subscription).values({
        organizationId: orgId,
        plan: selfHosted ? "pro" : "free",
        status: "active",
        ...(selfHosted ? { managedBy: "manual" } : {}),
      });
    });

    // Seed the country's chart of accounts and standard tax rates NOW, not on the
    // onboarding PATCH: an org that can post a transaction can already need both,
    // and a PH org silently starting from another country's rates is exactly the
    // failure this closes.
    //
    // Best-effort on purpose. The org row is already committed, so throwing here
    // would report failure for something that succeeded; and both syncs are
    // idempotent and self-heal on their read paths (syncSystemAccounts runs on
    // every GET /api/v1/accounts, ensureTaxRatesSeeded on GET /api/v1/tax-rates).
    if (parsed.countryCode) {
      const currency = defaultCurrency ?? "USD";
      try {
        await seedDefaultAccounts(orgId, currency, parsed.countryCode);
      } catch (err) {
        console.error(`Chart seeding failed for org ${orgId} (${parsed.countryCode}):`, err);
      }
      try {
        await ensureTaxRatesSeeded(orgId, parsed.countryCode);
      } catch (err) {
        console.error(`Tax seeding failed for org ${orgId} (${parsed.countryCode}):`, err);
      }
    }

    const created = await db.query.organization.findFirst({
      where: eq(organization.id, orgId),
    });

    // Send org-created email (fire and forget)
    const user = await db.query.users.findFirst({
      where: eq(users.id, session.user!.id!),
    });
    if (user) {
      render(createElement(OrgCreatedEmail, { userName: user.name || "there", orgName: parsed.name, dashboardUrl: toAppUrl("/dashboard") }))
        .then((html) => sendPlatformEmail({ to: user.email, subject: `${parsed.name} is ready`, html }))
        .catch(() => {});
    }

    logAudit({ ctx: { organizationId: orgId, userId: session.user!.id!, role: "owner", permissions: [] }, action: "create", entityType: "organization", entityId: orgId, request });

    return NextResponse.json({ organization: created }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof LimitExceededError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0].message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Internal error";
    console.error("POST /organization error:", message, err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await getAuthContext(request);

    const body = await request.json();
    const parsed = updateSchema.parse(body);

    // The getting-started checklist can be dismissed by any member, so a
    // non-owner isn't dead-ended on it. Only when the PATCH touches another
    // org-settings field do we require the owner-level manage:billing role.
    const onlyTogglesOnboarding =
      Object.keys(parsed).length === 1 && parsed.onboardingCompleted !== undefined;
    requireRole(ctx, onlyTogglesOnboarding ? "view:data" : "manage:billing");

    const existing = await db.query.organization.findFirst({
      where: eq(organization.id, ctx.organizationId),
    });

    // Base (functional) currency is the pivot every report is measured in.
    // Validate it, and treat it as immutable once the books have activity —
    // changing it would corrupt all historical functional-currency values.
    if (parsed.defaultCurrency && parsed.defaultCurrency !== existing?.defaultCurrency) {
      if (!isValidCurrencyCode(parsed.defaultCurrency)) {
        return NextResponse.json(
          { error: `${parsed.defaultCurrency} is not a recognized currency code` },
          { status: 400 }
        );
      }
      const [activity] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(journalEntry)
        .where(eq(journalEntry.organizationId, ctx.organizationId));
      if ((activity?.count ?? 0) > 0) {
        return NextResponse.json(
          {
            error:
              "Base currency can't be changed once transactions exist — it's the functional currency all reports are measured in.",
          },
          { status: 409 }
        );
      }
    }

    // Map the client-friendly `onboardingCompleted` flag onto the real
    // `onboardingCompletedAt` timestamp column (now() to complete, null to re-open).
    const { onboardingCompleted, taxType, vatRegistered, ...rest } = parsed;
    const onboardingPatch =
      onboardingCompleted === undefined
        ? {}
        : { onboardingCompletedAt: onboardingCompleted ? new Date() : null };

    // `taxType` is the BIR source of truth and `vatRegistered` is derived from
    // it, so the two can never disagree. A caller that only knows the old
    // boolean still works: turning VAT on means 'VAT', and turning it off
    // clears a stale 'VAT' rather than inventing an 'Exempt' classification
    // the taxpayer never declared.
    const taxPatch: Record<string, unknown> = {};
    if (taxType !== undefined) {
      taxPatch.taxType = taxType;
      taxPatch.vatRegistered = taxType === "VAT";
    } else if (vatRegistered !== undefined) {
      taxPatch.vatRegistered = vatRegistered;
      if (!vatRegistered && existing?.taxType === "VAT") {
        taxPatch.taxType = null;
      }
    }

    const [updated] = await db
      .update(organization)
      .set({ ...rest, ...taxPatch, ...onboardingPatch, updatedAt: new Date() })
      .where(eq(organization.id, ctx.organizationId))
      .returning();

    // Seed the default chart of accounts AND the country's standard tax rates on
    // first-time country set (onboarding completion), so a new org can pick a
    // real VAT/GST rate immediately instead of only "No tax". Both are
    // idempotent; tax seeding is best-effort so it never blocks onboarding.
    if (existing?.country === null && updated.country !== null) {
      await seedDefaultAccounts(ctx.organizationId, updated.defaultCurrency || "USD", updated.countryCode || undefined);
      try {
        await ensureTaxRatesSeeded(ctx.organizationId, updated.countryCode || updated.country || undefined);
      } catch {
        // non-fatal: rates also self-heal lazily on the tax-rates endpoint
      }
    }

    logAudit({ ctx, action: "update", entityType: "organization", entityId: ctx.organizationId, changes: diffChanges(existing as Record<string, unknown>, updated as Record<string, unknown>), request });

    return NextResponse.json({ organization: updated });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0].message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Internal error";
    console.error("PATCH /organization error:", message, err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
