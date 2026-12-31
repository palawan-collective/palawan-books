# Rate confirmation status

Verified on **2026-12-31** using official agency issuances found via BrowserOS
Neo. The core PH-2026 payroll pack is now `status: "confirmed"` with sources
recorded in `rules/payroll/ph-2026.json`.

## Confirmed core rates

| Rule group | Value | Source |
|---|---|---|
| SSS regular contribution | 5% employee / 10% employer; 61 MSC brackets ₱5,000–₱35,000 in ₱500 steps; EC ₱10 below MSC ₱15,000 else ₱30 | SSS Circular No. 2024-006 (19 Dec 2024, effective Jan 2025) — `https://www.sss.gov.ph/sss-contribution-table/` |
| PhilHealth | 5% of Monthly Basic Salary, floor ₱10,000, ceiling ₱100,000; MBS excludes overtime, allowances, 13th month, bonuses, and absences/deductions | PhilHealth Advisory No. 2025-0002 (`https://www.philhealth.gov.ph/advisories/2025/PA2025-0002.pdf`) and Advisory 2026-0042 |
| Pag-IBIG | 1% employee at monthly pay ≤₱1,500, 2% above; 2% employer; Maximum Fund Salary ₱10,000 (max ₱200 each) | HDMF Circular No. 460 (effective Feb 2024), unchanged 2025–2026 |
| 13th month / other benefits exclusion | Combined annual cap ₱90,000 | RA 10963 (TRAIN Law), amendment to NIRC §32(B)(7)(e) — `https://www.dof.gov.ph/ra-10963-train-law-and-veto-message-of-the-president/` |
| BIR withholding on compensation (TRAIN, 2023+) | Semi-monthly and monthly graduated brackets 0/15/20/25/30/35% | BIR TRAIN withholding tables effective 2023-01-01 |
| DOLE premium pay | 8 day-type multipliers + 10% night differential | Wagecraft PH-2026 pack (`src-tauri/migrations/0009_rule_packs.sql`) |

## Still unconfirmed / not modelled

| Item | Status | Why |
|---|---|---|
| SSS WISP tier (additional 5% EE / 10% ER on MSC above ₱20,000) | **unconfirmed / not implemented** | Separate tier under Circular 2024-006 for salaries above ₱20,000 MSC; not in the Wagecraft pack. Add a new dated pack before applying to higher-paid staff. |
| Per-item BIR *de minimis* ceilings (rice, uniform, laundry, Christmas gift, etc.) | **unconfirmed / not implemented** | RR 2-98 as amended by RR 11-2018 and RR 4-2025; qualifying *de minimis* within BIR limits is separate from the ₱90,000 "other benefits" pool. The engine currently applies the ₱90,000 cap to `thirteenthMonthAndDeMinimisCents` and lets callers mark individual allowances `taxable: false`. |
| Paid-days factors (261 / 313) | **unconfirmed** | Derived from the employee's 5-day vs 6-day schedule and the specific year's holiday calendar. |
| 2026 BIR holiday calendar | **unconfirmed** | buwiz-forms tracks 10 regular holidays with no proclamation number, no Eid'l Fitr/Adha or special non-working days. Cross-check the BIR Tax Reminder portal before relying on a final due date. |
| 2307 issuance deadline (20th after quarter close) | **unconfirmed** | From palawan-books' existing `lib/tax/deadlines.ts`; no buwiz calendar rule backs it. |
| eFPS staggered filing (11th–15th) | **unconfirmed** | From palawan-books' existing `lib/tax/deadlines.ts`; no buwiz calendar rule backs it. |

When a new agency issuance arrives, ship a new dated pack under `rules/payroll/`
and register it in `lib/ph-payroll/rule-pack.ts`; never edit a pack a posted
payroll period used.
