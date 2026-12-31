# Unconfirmed and outdated rates

Ported values that were **not verified against current agency issuances** as of
2026-12-31. They are kept for historical reproduction and Golden-case tests,
not for live payroll or filing. To confirm a rate, cite the agency circular /
BIR issuance in this file, add a new dated pack under `rules/payroll/`, and
flip the corresponding `confirmation` key from `unconfirmed` to
`confirmed-by-source`.

| Rule group | Ported value | Status | Why unconfirmed |
|---|---|---|---|
| SSS employee / employer rate | 5% / 10% (`sssEmployeeBp: 500`, `sssEmployerBp: 1000`) | **unconfirmed** | Likely outdated for 2026; SSS circulars raised contribution rates after the Wagecraft PH-2026 pack was authored. Verify against the current SSS contribution table. |
| SSS MSC bracket table | ₱5,000–₱35,000 in ₱500 steps; EC ₱10 / ₱30 | **unconfirmed** | SSS expanded MSC ceiling and revised the EC schedule in recent circulars. Verify the current bracket table. |
| PhilHealth rate, floor, ceiling | 5%, floor ₱10,000, ceiling ₱100,000 | **unconfirmed** | PhilHealth contribution rate and income brackets changed in 2024–2026; verify against the latest PhilHealth circular. |
| Pag-IBIG rates and cap | 1% (≤₱1,500) / 2%, 2% employer, ₱10,000 max base | **unconfirmed** | Widely stable, but not independently verified against a 2026 Pag-IBIG issuance. |
| Paid-days factors | 261 (5-day), 313 (6-day) | **unconfirmed** | Depends on the calendar year's holidays and the employee's schedule. |
| 13th month / de minimis tax-exempt cap | ₱90,000 (`9000000` cents) | **unconfirmed** | Based on TRAIN (RA 10963) §32(B)(7)(e) as carried in bin/UI references; verify current BIR guidance and the definition of qualifying de minimis benefits before applying to live payroll. |
| 2026 BIR holiday calendar | 10 regular holidays, no proclamation number | **unconfirmed** | buwiz-forms records no proclamation number, Eid'l Fitr/Adha, or special non-working days for 2026. Cross-check the BIR Tax Reminder portal. |
| 2307 issuance deadline | 20th of month after quarter close | **unconfirmed** | From palawan-books' existing `lib/tax/deadlines.ts`; no buwiz calendar rule backs it. |
| eFPS staggered filing | 11th–15th, e-payment on 15th | **unconfirmed** | From palawan-books' existing `lib/tax/deadlines.ts`; no buwiz calendar rule backs it. |

## Confirmed by source (still subject to official verification before filing)

- **BIR withholding on compensation (TRAIN, effective 2023-01-01):** semi-monthly
  and monthly brackets from Wagecraft `0009_rule_packs.sql` and buwiz-forms
  `html-frozen/1701-2018/guide.html` TABLE 2.
- **DOLE premium pay multipliers:** ordinary/rest/special/regular/double-holiday
  work and overtime premiums, plus 10% night differential, from Wagecraft
  `0009_rule_packs.sql` and `rules.rs`.
- **eBIRForms field validation messages and RDO list:** from buwiz-forms
  `rules/forms/*/validations.json` and `crates/bir-core/data/rdo.json`.

`rules/payroll/ph-2026.json` sets top-level `status: "unconfirmed"` for this
reason. `computePayslip()` still runs so Golden cases and local preparation
work; `assertConfirmedPack()` blocks treating it as a confirmed live pack.
