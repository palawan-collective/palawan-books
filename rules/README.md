# Rules — PH payroll and BIR preparation data

This directory holds **dated, data-driven rules** for SUSIBooks (palawan-books).
Rates, brackets, deadlines and validation rules are data, not code, so a new
government issuance ships a new dated rule pack rather than a code change.

- `payroll/ph-2026.json` — dated PH payroll rule pack (SSS, PhilHealth,
  Pag-IBIG, BIR TRAIN withholding, 13th month/de minimis cap, DOLE premiums,
  paid-days factors). All money is **integer centavos**; all rates are **basis
  points** (`10000 = 100%`). Ported from `Xyjor/Wagecraft` (MIT).
- `payroll/golden-cases/` — 20 hand-worked semi-monthly payslip cases ported
  from Wagecraft's `tests/payroll_cases/`, used as regression fixtures.
- `bir/deadlines.json` — statutory filing cadence and 2026 official holiday
  list, ported from `uriahg17/buwiz-forms` (MIT).
- `bir/rdo.json` — official BIR RDO code list from buwiz-forms (MIT).
- `bir/form-validation.json` — curated eBIRForms-observed validation rules for
  1601-C, 2550Q, 2551Q, 1701Q, 1701, 1604-C (plus 2307 notes), ported from
  buwiz-forms (MIT).

## Status and confirmation policy

`status: "unconfirmed"` on a pack or rule means **do not use for live payroll
or filing until a person has checked the rate against the current agency
issuance and flipped the status**. `assertConfirmedPack()` in
`lib/ph-payroll/rule-pack.ts` enforces this at the code boundary. Read
[`unconfirmed-rates.md`](./unconfirmed-rates.md) for the exact list.

SUSIBooks is not BIR-accredited. It does not issue official BIR invoices or
receipts and does not file tax returns. These rules support bookkeeping and BIR
preparation only.

## Licenses and attributions

palawan-books (dubbl-derived) is licensed under **Apache License 2.0** — the
root `LICENSE` and all Apache 2.0 notices are left intact. The ported rule
data is from MIT-licensed projects; their copyright and license notices are
preserved in `NOTICE`, in each JSON file's `provenance` field, and in the
headers of `lib/ph-payroll/*.ts`. MIT-licensed material may be redistributed
inside an Apache 2.0 work provided the MIT copyright and permission notice
retain their original terms.
