# dubbl: Tech Stack and Code Tree

dubbl is an open-source, double-entry bookkeeping app (Next.js App Router, TypeScript, PostgreSQL). This page maps the technologies to the code tree.

## Stack at a glance

| Layer | Technology | Where it lives |
|---|---|---|
| Runtime | Node.js 22 (Docker), Node 20+ (local) | `Dockerfile`, `README.md` |
| Package manager | pnpm 10 (`pnpm-lock.yaml`; `package-lock.json` also present) | `package.json` |
| Framework | Next.js 16.1 (App Router, `output: "standalone"`) | `app/`, `next.config.ts` |
| UI | React 19, Tailwind CSS 4, shadcn/ui, Radix UI, lucide-react, motion | `components/`, `components.json`, `postcss.config.mjs` |
| Charts and data grids | Recharts 3, @dnd-kit, react-day-picker, cmdk, sonner | `components/dashboard/`, `components/ui/` |
| Database | PostgreSQL 16 (Docker) with Drizzle ORM 0.45 and drizzle-kit | `lib/db/`, `drizzle/`, `drizzle.config.ts` |
| Auth | Auth.js / NextAuth 5 beta (Google, Apple, credentials), `jose`, `bcryptjs`, TOTP 2FA | `lib/auth*.ts`, `lib/auth/`, `app/api/auth/` |
| Validation | Zod 4 | across `lib/api/`, `lib/mcp/tools/` |
| Public API | REST routes under `app/api/v1/` | `app/api/v1/` |
| AI integration | Model Context Protocol server (Streamable HTTP, OAuth 2.1) | `lib/mcp/`, `app/api/mcp/`, `app/.well-known/` |
| Background jobs | Trigger.dev 4.4 (SDK + CLI) | `trigger/`, `trigger.config.ts` |
| Payments | Stripe (billing, Connect, webhooks) | `lib/stripe.ts`, `app/api/stripe/`, `app/api/integrations/stripe/` |
| Email | Resend (primary), Nodemailer SMTP (fallback), React Email | `lib/email/`, `app/(admin)/admin/email-preview/` |
| File storage | S3-compatible (AWS SDK v3; MinIO in local Docker) | `lib/s3.ts`, `lib/api/backup-storage.ts` |
| PDFs and Office | @react-pdf/renderer 4, ExcelJS 4, JsBarcode | `lib/documents/`, `lib/import-export/`, `lib/bir/` |
| Docs site | Fumadocs (core, UI, MDX) | `content/docs/`, `source.config.ts`, `lib/source.ts` |
| Testing | Node test runner via `tsx` (`node --import tsx --test`) | `tests/` |
| Lint and types | ESLint 9 (`eslint-config-next`), TypeScript 5 (strict) | `eslint.config.mjs`, `tsconfig.json` |
| CI/CD | GitHub Actions (lint, typecheck, test, build, Docker, migration drift) | `.github/workflows/` |
| Hosting | Docker (multi-stage), Railway (`railway.json`, health check `/api/health`) | `Dockerfile`, `docker-compose*.yml`, `railway.json` |

## Code tree

```
palawan-books/                  Repository root
├── app/                        Next.js App Router (≈818 files)
│   ├── (landing)/              Public marketing site: home, pricing, privacy, terms
│   ├── (auth)/                 sign-in, sign-up, MCP authorization
│   ├── (onboarding)/           Organization onboarding wizard
│   ├── (dashboard)/            Main app: accounting, sales, purchases, banking,
│   │                           payroll, inventory, CRM, projects, tax, reports,
│   │                           contacts, documents, settings, teams
│   ├── (admin)/                Site admin: organizations, users, settings, stats
│   ├── api/                    Route handlers (server side)
│   │   ├── v1/                 Public REST API (accounts, invoices, journals,
│   │   │                       payroll, banking, admin, advisors, API keys ...)
│   │   ├── auth/               NextAuth handlers, demo and dev login, registration
│   │   ├── mcp/                MCP endpoint + OAuth (authorize, consent, token)
│   │   ├── stripe/ integrations/stripe/   Stripe webhooks
│   │   ├── pay/ portal/ sign/  Customer payment links, portal, e-signature
│   │   └── health/             Health check (used by Railway)
│   └── .well-known/            OAuth authorization/protected-resource metadata
├── components/                 React components (≈128 files)
│   ├── ui/                     shadcn/ui primitives and animated icons
│   ├── dashboard/              App-shell widgets: sidebar, topbar, data tables,
│   │                           entry forms, pickers, PDF/email send dialogs
│   ├── landing/ legal/         Marketing and legal page sections
│   ├── onboarding/ susi/       Onboarding wizard, SUSI assistant home
│   └── shared/                 Logo, theme provider/toggle, layout helpers
├── lib/                        Domain logic and infrastructure (≈296 files)
│   ├── db/                     Drizzle client, seeds, demo data, chart templates
│   │   └── schema/             Drizzle table definitions (one file per domain)
│   ├── api/                    Route helpers: auth/role guards, pagination,
│   │                           response shape, numbering, posting, tax calc
│   ├── auth/ auth.ts           Auth.js config, TOTP two-factor, login tracking
│   ├── mcp/                    MCP server; tools/ registers one tool per operation
│   ├── bir/                    Philippine BIR compliance: 2550Q VAT, EWT,
│   │                           sales/purchase books, CAS numbering
│   ├── tax/ currency/          Tax profiles and rates; FX rates, conversion
│   ├── banking/                Bank statement parsers (CSV, OFX, QIF, MT940, BAI2,
│   │                           camt.053), reconciliation matcher
│   ├── payroll/ fixed-assets/  Payroll tax and posting; depreciation schedules
│   ├── approvals/              Approval-workflow engine
│   ├── reports/                Financial report builders (P&L, balance sheet...)
│   ├── documents/ ubl/         PDF generation (react-pdf); UBL e-invoice XML
│   ├── email/                  Resend and SMTP clients, document sender, reminders
│   ├── integrations/ webhooks/ notifications/   Outbound integrations and events
│   ├── import-export/ susi/    Spreadsheet import/export; SUSI assistant logic
│   └── hooks/                  Shared React hooks
├── trigger/                    Trigger.dev tasks: recurring journals, auto-reverse,
│                               BIR archive, scheduled maintenance, webhook retries
├── drizzle/                    SQL migrations (generated by drizzle-kit)
├── tests/                      Node test runner suites (BIR, PH, currency, demo)
├── scripts/                    db-migrate, demo seeds (Azarraga, Café Moto), OG image
├── content/docs/               Fumadocs MDX documentation source
├── docs/                       Internal project docs and demo notes
├── memory/                     Per-business markdown memory read by SUSI at runtime
├── public/                     Logos, manifest icons, OG images
├── assets/bank-statements/     Sample bank files for import testing
├── hooks/                      use-mobile hook (top-level shadcn helper)
├── config/brand.ts             Brand and product constants
├── proxy.ts                    Next.js 16 proxy: runs NextAuth on each request
├── next.config.ts              Next.js + Fumadocs MDX config
├── drizzle.config.ts           drizzle-kit config (schema path, migrations out)
├── trigger.config.ts           Trigger.dev project config
├── source.config.ts            Fumadocs source definition
├── Dockerfile                  Multi-stage build (node:22-alpine, pnpm)
├── docker-compose*.yml         Local (Postgres 16, MinIO) and prod/registry stacks
├── railway.json                Railway deployment config
├── .github/workflows/          ci.yml (lint, typecheck, test, build, migrations),
│                               deploy.yml
└── SUSI.md · BIR_CHANGES.md · DEPLOYMENT.md · AGENTS.md   Project docs and agent rules
```

## Key data flows

1. **Request** → `proxy.ts` (session check) → Next.js route in `app/` → auth check (`lib/auth.ts`, `lib/api/require-role.ts`) → domain logic in `lib/` → Drizzle query against PostgreSQL (`lib/db/`).
2. **Public API / AI agents** → `app/api/v1/*` or `app/api/mcp` → same `lib/` services. MCP tools call Drizzle directly, scoped to the caller's organization.
3. **Background work** → Trigger.dev tasks in `trigger/` call into `lib/` (recurring journals, BIR archive, webhook retries).
4. **Money and tax** → amounts are stored as integer cents; BIR forms are produced in `lib/bir/` and checked by `lib/bir/compliance.ts`.
5. **Outbound** → email via `lib/email/` (Resend or SMTP), files via `lib/s3.ts`, payments and subscriptions via `lib/stripe.ts`.

## Common commands

```bash
pnpm install            # install dependencies
pnpm dev                # Next.js dev server
pnpm lint               # ESLint
pnpm tsc --noEmit       # typecheck (per AGENTS.md; avoid full builds locally)
pnpm test               # Node test runner over tests/**/*.test.ts
pnpm db:generate        # create a Drizzle migration after editing lib/db/schema
pnpm db:migrate         # apply migrations (scripts/db-migrate.ts)
pnpm trigger:dev        # Trigger.dev local worker
```
