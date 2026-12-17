# 100% Cafe Moto — Demo Organization Guide

A complete, ready-to-test copy of **100% Cafe Moto Hostel Bar & Restaurant**
(Puerto Princesa, Palawan) inside Palawan Books: ten months of trading
(Jan–Oct 2026 shape, always the trailing 10 months from the day you seed),
every module populated, books balanced to the centavo.

> **Demo only.** The business identity (name, address, phones, menu, rooms)
> is the client's real data. Everything financial around it — TIN, bank
> accounts, staff, suppliers, guests, prices marked "mock", payroll
> percentages — is invented test data. **Never seed this into the customer
> production database**. A public demo is allowed only as the isolated stack
> below, with its own database/storage; replace the mock BIR details before
> any live use.

---

## 1. Load it (2 commands)

```bash
pnpm db:migrate           # once, on an empty/development database
pnpm db:seed:cafe-moto    # builds the whole demo (~10 seconds)
```

(Uses `DATABASE_URL` from `.env`, same as `pnpm db:seed`.)

- Safe to re-run: the seeder detects the existing demo organization and stops
  without duplicating anything. To start over, use a fresh database.
- Optional: `CAFE_MOTO_ANCHOR_DATE=2026-10-26` pins "today" (the 10-month
  window ends in that month); `CAFE_MOTO_PASSWORD=...` overrides the password.
- The script refuses to run against a database whose URL looks like
  production (the demo password is published below).

### Public demo website (works on any laptop)

`.github/workflows/cafe-moto-demo.yml` builds demo-only images, clones the
production Coolify application **without copying its volumes**, and deploys
that clone as **SUSIBooks Cafe Moto Demo** with its own Postgres/MinIO data.
The compose `demo-seed` one-shot migrates and seeds that isolated database
when `CAFE_MOTO_DEMO_ENABLED=1`; production keeps the flag unset and the
service exits immediately.

Open:

```text
https://cafe-moto.95.111.195.112.sslip.io/demo/cafe-moto
```

That top-level link sets the normal session cookie and redirects to the
dashboard — no email, password, Arena preview, or terminal. The typed
logins below remain available for role testing.

## 2. Sign in

| Purpose | Email (sign-in is by email) | Password | Access |
|---|---|---|---|
| **Owner (requested login)** | `cafemoto@demo.com` | `CafeMoto150XR!` | Everything |
| General manager | `manager@demo.com` | `CafeMoto150XR!` | Admin; approves bills/expenses/payroll |
| Bookkeeper | `bookkeeper@demo.com` | `CafeMoto150XR!` | Custom role: books & banking, no owner powers |
| Front desk | `frontdesk@demo.com` | `CafeMoto150XR!` | Custom role: folios/receipts/contacts only |
| Read-only partner | `viewer@demo.com` | `CafeMoto150XR!` | View-only (prove edits are refused) |
| External accountant | `accountant@demo.com` | `CafeMoto150XR!` | Advisor role + advisor-access grant |

**About the login:** the product signs in with an email address, so the
requested username `100%cafemoto` (kept as the display name) cannot be typed
into the sign-in form. The owner signs in as `cafemoto@demo.com`. The password
keeps the requested `150XR!` inside a longer word — `CafeMoto150XR!` — so it
also clears the 8-character minimum on the sign-up form.

## 3. What is inside (seeded counts)

| Area | Contents |
|---|---|
| Company profile | Real name/address (Brgy. Tiniguiban, across Robinsons, behind Petron), PH/PHP, VAT-registered, RDO 075, **mock** TIN `010100100` + mock 2303 (verified so BIR features unlock) |
| Catalog | 61 menu items (brief prices exact, e.g. Nachos ₱360; banh mi ₱185–220), 6 dorm types × 36 beds (₱650–₱1,200, inside the brief ranges), 19 services (tours, laundry, rentals, events), 49 stock items, 4 recipe BOMs, 4 price lists |
| People | 35 contacts (18 suppliers, OTAs, GrabFood, guests, NGO, riders club…), 22 employees, 6 contractors, 6 logins, teams & custom roles |
| Trading (10 months) | 861 journal entries, 292 daily POS sales receipts (one Z-read per trading day across restaurant, coffee, bar and walk-in beds), 72 invoices (60 paid; draft/sent/overdue/void/pending/rejected included), 141 supplier bills, 186 payments, quotes in all 6 statuses, credit note, debit note, customer credit, invoice signature |
| Philippine specifics | VAT-inclusive pricing throughout, quarterly 2550Q settlements paid via 2240 clearing, one EWT corporate invoice (2% of net → account 1260, Form 2307 attachment note), BIR register 69 ISSUED + 1 VOID with gapless numbers, ₱500 guest-deposit cycle, advance bookings, OTA commissions expensed gross |
| Payroll | 10 completed runs + termination final pay + 1 draft awaiting approval, 196 payslips, simplified **mock** SSS/PhilHealth/Pag-IBIG + TRAIN withholding, monthly remittances, leave, shifts, timesheets, comp bands + review |
| Operations | 3 warehouses, FIFO/average costing, variants, serials, lot batches, transfers, 2 stock takes (1 open to finish), assembly orders, requisition → PO → GRN → bill 3-way match + landed cost, 14 fixed assets (depreciation, 1 disposal, solar revaluation, rooftop-deck CWIP), 2 loans (short-term one pays off in-window) |
| Back office | Bank statements/reconciliations (1 in progress), bank rules, FY budget with seasonal periods, accrual & revenue schedules, 6 recurring templates, payment batch, approvals (bill/invoice/expense waiting), projects + time tracking (timer left running), CRM pipeline with 6 deals, documents/templates, notifications, saved reports + schedule, dashboard layout, portal links, webhook, API key, period lock (Jan–Feb) |

Coverage check: 103 of 109 organization-scoped tables hold demo rows. The 6
deliberately empty ones hold secrets or foreign tax forms — SMTP `email_config`,
MCP tokens, Stripe integration/maps, and US `tax_form_generation` (W-2s; the
Philippines uses BIR 2316, produced outside this demo).

## 4. Where to test what

Use **[docs/cafe-moto/TESTING_CHECKLIST.md](cafe-moto/TESTING_CHECKLIST.md)** —
module-by-module tick boxes naming the exact record to open.

Quick smoke path (15 minutes): sign in as owner → Dashboard → open the
overdue guest invoice → record a payment on a sent invoice → Sales → BIR
register shows the VOID → run the 2550Q for a filed quarter → approve the
waiting bill (manager) → finish the open kitchen stock take → approve the
draft payroll run → move the period lock forward in Settings → try to edit
something in January as the bookkeeper (refused).

## 5. Honest edges (read before filing bugs)

1. **Invoice payments post to bank 1100** in the product helper, whatever
   account is picked. Cash/GCash sales therefore enter as POS receipts with a
   tender mix, and a month-end sweep banks the floats. GCash *bill* payments
   do hit 1120 correctly.
2. **₱1,000 / ₱2,240 subledger differences are intentional.** The credit note
   (Booking.com rate error) and debit note (supplier overcharge) were issued
   against already-paid documents, so AR/AP carry a credit on account. Apply
   the customer credit to the next channel invoice in the UI to clear it.
3. **Employee CSV import is simulated in the product** (the drawer shows
   success without persisting). `docs/cafe-moto/employees-import.csv` matches
   the 22 seeded employees — use it to demonstrate the gap; employees
   themselves are seeded directly.
4. **Payroll percentages are simplified mock tables** (SSS 5%/10% capped at
   ₱35k credit, PhilHealth 5% split, Pag-IBIG 2%/2% capped at ₱10k, TRAIN
   annualised ÷ 12). Good enough to test flows and payslips; not for filing.
   The US FICA engine is switched OFF in the demo settings.
5. **The period lock (through Feb) will bite on purpose.** Backdated posting
   into Jan–Feb is refused. Move it under Settings → Accounting (owner /
   advisor) — that is part of the test.
6. Email/log rows are samples (no SMTP configured); the webhook endpoint is
   `example.com`; portal/API credentials from the seed output are one-time —
   copy them from the terminal when you seed.

## 6. Verify it yourself

```bash
pnpm test -- tests/demo          # dataset + full end-to-end seed checks
```

The integration test (`tests/demo/cafe-moto.test.ts`, needs the usual
`*_test` database) seeds at anchor 2026-10-26 and asserts: balanced trial
balance & every entry, document status spread, BIR register/sequence, EWT =
2% of net in 1260, VAT-inclusive line maths, inventory GL tie-out, no
negative stock/cash, payroll runs/payslips/TRAIN figures, owner login
bcrypt-verifies, second seed run duplicates nothing.

## 7. File map

| Path | What |
|---|---|
| `lib/db/demo/cafe-moto-data.ts` | The dataset (brief vs mock rows labelled) + validator |
| `lib/db/demo/cafe-moto-lib.ts` | Seeder plumbing: dates, balanced journals, production posting helpers |
| `lib/db/demo/cafe-moto.ts` | Orchestrator: org, users/roles, PH chart, banks, contacts, items, assets, loans, lock, API key |
| `lib/db/demo/cafe-moto-operations.ts` | Ten months of trading, procurement, inventory, VAT, assets |
| `lib/db/demo/cafe-moto-people.ts` | Employees/payroll, projects, CRM, approvals, banking data, documents, settings |
| `scripts/seed-cafe-moto.ts` | Guarded CLI (`pnpm db:seed:cafe-moto`) |
| `lib/cafe-moto-demo-login.ts` + `app/demo/cafe-moto/route.ts` | Gated no-password demo session + bookmarkable entry link |
| `.github/workflows/cafe-moto-demo.yml` | Builds and deploys the isolated public Coolify demo stack |
| `tests/demo/*.test.ts` | Dataset + integration tests |
| `docs/cafe-moto/` | This demo's checklist + employee-import CSV fixture |
