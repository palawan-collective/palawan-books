# BIR + PH payroll gap report (branch `bir-ph-rules-port`)

Baseline: `bir-compliance` @ `d8e4424` (SUSIBooks / palawan-books).
Reference repos read-only: `Xyjor/Wagecraft`, `uriahg17/buwiz-forms`,
`Ledgers-sh/ledgers`. No UI changes; no core accounting tables or ledger logic
touched. Apache 2.0 `LICENSE` and all existing notices are untouched; third-party
MIT attributions are in `NOTICE` and `rules/README.md`.

## 1. Audit of `bir-compliance` against BIR + PH payroll requirements

**Already in the repo (verified by file inspection):**

| Area | Evidence | Assessment |
|---|---|---|
| PH chart of accounts & tax profile | `lib/db/chart-templates/ph.ts`, `lib/api/tax-profiles.ts`, `drizzle/0009_bir_ph_localization.sql` | 12% VAT, zero-rated/exempt, PH codes, control accounts `1260` creditable WHT receivable |
| BIR seller/buyer identity & 2303 gate | `lib/bir/format.ts`, `lib/bir/compliance.ts`, `lib/bir/compliance-guard.ts`, `drizzle/0011_bir_verification.sql` | 9-digit TIN + 5-digit branch, RDO, PSIC, uploaded 2303 + explicit verification; 403 before finalize/print/reports |
| Invoice numbering / void register | `drizzle/0006`, `0007`, `0008`, `lib/bir/numbering/*` | Trigger-issued sequential BIR numbers, append-only register, trigger-driven void with reason |
| Invoicing math | `lib/api/tax-calculator.ts`, `lib/bir/ewt.ts`, `drizzle/0012_simple_mode_ewt.sql` | VAT-inclusive split (`tax = round(gross * rate / (10000 + rate))`, net residual); 2% EWT on **net**, not VAT-inclusive gross, GL balanced |
| BIR reports | `lib/bir/reports/*`, `lib/bir/csv.ts`, `app/api/v1/bir/reports/[type]/route.ts` | Sales Book, Purchase Book, 2550Q (boxes from PH profile), Trial Balance; drafts excluded, voids listed not counted, unclassifiable boxes left empty |
| Audit trail | `drizzle/0005_bir.sql`, `tests/bir/audit-*.test.ts` | Append-only `bir_audit_log` with DB triggers, actor attribution via `set_config(..., true)`, no app-level writes |
| Roles & archive | `lib/bir/roles.ts`, `lib/bir/archive/*`, `trigger/bir-archive.ts` | Admin/Bookkeeper/Viewer mapping; yearly archive with sha256 manifest |
| Home reminders & SUSI | `lib/tax/deadlines.ts`, `lib/susi/dates.ts`, `lib/susi/outcomes.ts`, `components/susi/tax-deadlines.tsx` | Static BIR deadline list with weekend rollover; 2550Q due 25th; outcome cards read only from posted books |
| Payroll | `lib/payroll/calculations.ts`, `lib/payroll/overtime.ts`, `lib/payroll/payslip-generator.ts`, `app/api/v1/payroll/**` | Generic flat-rate tax and deduction helpers, timesheets/leave/runs/tax-forms UI and API; **no PH statutory contributions, TRAIN progressive tables, 13th month/de minimis cap, or dated rule packs** |

Key audit findings:
1. **Payroll engine is jurisdiction-neutral.** `calculateTaxBasisPoints()` and
   `calculateBracketTax()` take caller-supplied rates/brackets; nothing seeds SSS,
   PhilHealth, Pag-IBIG, EC, TRAIN compensation brackets, or MWE exemption.
2. **Rounding is `Math.round` on floats** in the legacy payroll helpers
   (`Math.round(gross * (d.percent / 100))`), which is not half-away-from-zero for
   negative lines and can drift on repeated operations.
3. **Deadline list has gaps:** no 2026 holiday adjustment (weekends only),
   no taxable-year vs calendar-year separation, no BIR deadline overrides, and
   2316 has two entries (Jan 31 issuance, Feb 28 BIR copy) without distinguishing
   who receives which.
4. **No form validation rules** for 1601-C, 2550Q/2551Q, 1701Q, 1701, 2316,
   1604-C, or 2307. `lib/bir/format.ts` checks TIN shape only (9 digits), not
   the official check digit or RDO membership.
5. **2550Q boxes 17–22 and 27 remain empty** (documented in `BIR_CHANGES.md`
   Phase 3.2) and the Purchase Book warns on missing supplier invoice numbers.

## 2. Ported from Wagecraft (MIT, Xyjor/Wagecraft)

Dated rule pack + exact integer-centavos engine under `rules/payroll/` and
`lib/ph-payroll/`:

- `rules/payroll/ph-2026.json` — effective-dated pack (`2026-01-01`), 61 SSS MSC
  brackets, SSS/EC shares, PhilHealth floor/ceiling, Pag-IBIG low/high rates and
  cap, TRAIN semi-monthly & monthly brackets (effective 2023), 8 DOLE premium
  day types + 10% night differential, 261/313 paid-days factors, 13th month /
  de minimis cap, plus per-group `confirmation` status and MIT provenance.
- `lib/ph-payroll/money.ts` — exact BigInt rational arithmetic over a common
  denominator, rounded once per line half away from zero; no float in money math.
- `lib/ph-payroll/rule-pack.ts` — pack lookup, effective-date selection,
  `assertConfirmedPack()` guard, bracket and premium selection, progressive
  withholding.
- `lib/ph-payroll/payslip.ts` — full 7-step pipeline: rates, basic/absences/
  late/undertime, unworked holiday pay, rest-day/holiday/OT/night premiums,
  taxable vs non-taxable allowances, SSS/PhilHealth/Pag-IBIG + employer shares
  and EC, semi-monthly cutoff split (first truncates, second takes remainder),
  MWE exemption, 13th month/de minimis exclusion, loans/other deductions in
  order with unpaid carryover and warnings.
- `lib/ph-payroll/register.ts` + `tests/ph-payroll/rules-and-register.test.ts` —
  register rows (gross, SSS, PhilHealth, Pag-IBIG, tax, other deductions, net),
  summed Total row, warnings (unconfirmed pack, non-balancing payslip, skipped
  employees, every payslip warning), CSV export.
- `rules/payroll/golden-cases/` + `tests/ph-payroll/golden-cases.test.ts` — all
  20 hand-worked semi-monthly cases from Wagecraft ported; **20/20 pass** with
  exact line, employer, subtotal, unpaid, and warning-count parity.
- `lib/mcp/tools/ph-payroll.ts` — read-only MCP tools
  `ph_payroll_prepare_payslip`, `ph_bir_upcoming_deadlines`,
  `ph_bir_validate_preparation`, registered in `lib/mcp/tools/index.ts`.

## 3. Ported from buwiz-forms (MIT, uriahg17/buwiz-forms)

- `rules/bir/deadlines.json` + `lib/ph-payroll/bir-calendar.ts` — statutory
  cadence for 1601-C (10th; Dec → Jan 15), 2550Q/2551Q (25th after quarter),
  1601-EQ/FQ (last day of month after quarter), 1701Q (May 15 / Aug 15 /
  Nov 15), 1702Q (60 days after quarter), 1604-C/F (Jan 31), 1604-E (Mar 1),
  1701/1700/1701A/1702* (Apr 15), 2316 BIR copy (Feb 28/29), plus 2307 issuance
  and eFPS entries flagged `unconfirmed`. Weekend + 2026 holiday rollover,
  override support, and taxable-year vs calendar-year resolution.
- `rules/bir/form-validation.json` + `lib/ph-payroll/bir-validation.ts` —
  curated per-form validation rules with exact eBIRForms messages, first-error
  ordering, official 14-digit TIN + `getTinChkCode` check digit (verified against
  buwiz test vectors), official RDO code list (`rules/bir/rdo.json`), ZIP, email,
  PH phone, min form year 2018, no future periods, and 1601-C Schedule I date
  formats. Covers 1601-C, 2550Q, 2551Q, 1701Q, 1701, 1604-C; 2307 documented as
  a payee certificate validated by `lib/bir/ewt.ts` (2% of net).
- **Unconfirmed rates explicitly marked** in `rules/unconfirmed-rates.md`,
  `rules/README.md`, and `rules/payroll/ph-2026.json`: SSS 5%/10% and MSC
  5,000–35,000 (likely outdated for 2026), PhilHealth 5% / floor 10,000 /
  ceiling 100,000, Pag-IBIG 1%/2% & 10,000 cap, paid-days factors, 13th month /
  de minimis ₱90,000 cap, 2026 holiday list (no proclamation/Eid/special days),
  2307 and eFPS cadence. `assertConfirmedPack()` refuses to treat the pack as
  confirmed for live payroll.

## 4. Ledgers approval/guardrail model vs `SUSI.md`

Ledgers (`docs/adr/0004-guard-statements.md`, `docs/permissions.md`,
`crates/ledgers-policy/src/decide.rs`, `crates/ledgers-approvals/src/rules.rs`,
`crates/ledgers-policy/src/screen.rs`) enforces:

- Six fixed roles with a single server-side permission matrix; unclassified
  commands refused for everyone; denials audit-logged (`403 policy-denied`).
- Agent keys bound to one company, with tier, expiry, revocation, allowed
  journals/accounts, per-entry and rolling-day per-currency limits, protected
  accounts, and document screening risk flags (bank details changed, new vendor,
  duplicate bill/document, volume spike, round amount under limit, instruction
  text). Agents can never approve, pay out, close periods or change policy.
- Segregation of duties: a person may not approve requests raised by an agent
  key they created. High-risk approvals require passkey step-up bound to the
  request hash.
- Write-time guard statements inside one atomic batch: gapless numbering,
  balanced entries, open-period checks, append-only audit chain, agent limits.
  Policy refusals never retry (fail closed); only fair unique-violation races
  retry with jitter.

**SUSI.md guardrails present in palawan-books:**
- Numbers only from posted, non-deleted ledger and operational tables; never
  estimate or round away centavos (`lib/susi/outcomes.ts`, `lib/susi/queries.ts`).
- No email, payment, BIR filing or book changes from an outcome card; offer the
  link, customer approves (`SUSI.md` §Guardrails, read-only `lib/mcp/tools/susi.ts`).
- Memory file `memory/<org-slug>.md` owned by the customer (`lib/susi/memory.ts`).
- BIR 2303 compliance gate and role guards on REST and MCP (`lib/bir/compliance-guard.ts`,
  `lib/bir/roles.ts`, `lib/mcp/tools/bir-archive.ts`), append-only DB audit triggers.

**Missing guardrails relative to Ledgers:**

| # | Missing guardrail | Concrete risk for SUSI |
|---|---|---|
| G1 | **No agent-key policy engine** (tier, expiry, revocation, allowed accounts/journals, per-entry & rolling-day limits, protected accounts) — MCP tools rely only on `AuthContext` + a few route-level `requireBirRole` calls | An MCP/API credential with Bookkeeper role can post arbitrary entries or export every document without amount limits |
| G2 | **No server-side command classification / deny-by-default** | New MCP tools or REST routes are usable unless their author remembers a role check; Ledgers refuses unclassified commands |
| G3 | **No approval workflow or segregation of duties** for agent-raised postings, voids, payroll runs, payments, or BIR exports | No human checkpoint or "approver ≠ requester" rule; SUSI's "customer approves the action" is UI guidance only for write surfaces |
| G4 | **No step-up authentication** (passkey or equivalent) for money movement, voids, BIR archive, or payroll posting | Session or API key alone authorizes high-risk actions |
| G5 | **No document/text screening** before money moves (changed bank details, new vendor, duplicate bill/document, round amount near limit, embedded instruction text) | OCR/imported bills or agent-supplied text can drive payments unchecked; CSV formula escaping is also absent from palawan-books' party import/export |
| G6 | **No write-time guard statements for period lock, balance, and audit chain** on all posting paths | Ledger invariants are checked in application code; a script bypassing routes can post to a closed period or unbalance an entry. BIR numbering/void triggers exist, but the general ledger does not use guard-statement enforcement |
| G7 | **No fail-closed retry policy** distinguishing guard refusals from contention | Risk of retrying a policy denial into a timing attack on a limit |
| G8 | **No append-only hash-chained audit verification** | `bir_audit_log` is immutable via triggers, but there is no per-company sequence/hash chain verification tool like `ledgers-audit::verify` |
| G9 | **No explicit human-only boundary for BIR/payroll actions** | Ported payroll rules are read-only computation, so no new write path was added, but posting a computed payslip to the ledger still needs G1–G4 before agent execution |

## 5. Short gap list

**Already in palawan-books:** PH chart/tax profile, TIN+branch formatting, 2303
upload/verification gate, trigger-issued BIR invoice numbers + void register,
VAT-inclusive pricing, 2%-of-net EWT/2307 note, four BIR reports, append-only
BIR audit log, Admin/Bookkeeper/Viewer roles, static deadline reminders, SUSI
outcome cards with centavo-only guardrails.

**Ported in this branch:** dated PH-2026 payroll rule pack + exact centavos
engine (SSS/PhilHealth/Pag-IBIG/EC, TRAIN withholding, MWE, 13th month/de
minimis, DOLE premiums, overtime/leave, loans/carryover, warnings), 20/20
Wagecraft golden cases, payslip register totals/warnings/CSV, buwiz BIR deadline
calendar with holiday/override adjustment, buwiz form validation + TIN check
digit + RDO list, unconfirmed-rate register, 3 read-only MCP tools, MIT/NOTICE
attributions.

**Still missing:**
1. **Confirm or replace unconfirmed rates** in `rules/unconfirmed-rates.md`
   against current SSS/PhilHealth/Pag-IBIG circulars before any live payroll.
   Currently the pack is explicitly `unconfirmed`.
2. **Wire `lib/ph-payroll/*` into the existing payroll run/API and DB** —
   persist the rule-pack code per period, store computed payslip lines and
   carryover balances, post employer/employee statutory shares to the PH chart,
   and generate 1601-C / 2316 / 1604-C preparation figures from the register.
3. **Complete 2026 PH holiday calendar** (proclamation number, Eid'l Fitr/Adha,
   special non-working days) and BIR deadline overrides; reconcile the duplicate
   2316 dates already in `lib/tax/deadlines.ts` with `rules/bir/deadlines.json`.
4. **2550Q boxes 17–22 / 27** (input VAT split and carry-over) and Purchase Book
   supplier invoice capture / duplicate detection (`BIR_CHANGES.md` Phase 3.2).
5. **Form 2307 generation** (currently only stated on the invoice; no separate
   certificate document).
6. **Ledgers guardrails G1–G9** above — especially agent-key policy, approval +
   SoD, step-up, document screening, and write-time guard statements.

## Verification

| Gate | Result |
|---|---|
| `node --import tsx --test tests/ph-payroll/*.test.ts` | **10/10 pass** (includes all 20 Wagecraft golden payslip cases) |
| `pnpm exec eslint lib/ph-payroll lib/mcp/tools/ph-payroll.ts lib/mcp/tools/index.ts tests/ph-payroll` | 0 errors, 0 warnings |
| `pnpm exec tsc --noEmit` | Only the 4 pre-existing fumadocs errors (`app/docs/[[...slug]]/page.tsx`, `lib/source.ts`), per `BIR_CHANGES.md` baseline |
| `npm test` (Postgres on 127.0.0.1:5433 + S3 on 127.0.0.1:9000 running) | **189 pass, 0 fail, 0 skipped** — includes all 10 new PH payroll/BIR tests, all database-backed BIR suites, and the MinIO archive upload test. The two demo identity assertions were reconciled with the anonymized seed from commit `406d318`. |
