# SUSI — Product Playbook

> Serviceware, not software. The customer brings an outcome; SUSI delivers it
> from the books. The full dashboard is there when they want to drill down.

> SUSIBooks is not BIR-accredited. It does not issue official BIR invoices or receipts and does not file tax returns. It is designed to support bookkeeping and BIR preparation. Users must still register their own CAS with the BIR and secure the required permits before generating official documents.

## What SUSI is

SUSI is the front desk of the business. It opens as a quiet canvas with a
greeting, one live line from yesterday's books, and a few outcome chips.
There is no module menu on the front page. Every answer is a finished
**outcome card** — numbers, a short takeaway, and the next useful action.

**Promise:** Your AI. Your tools. Your data. Your freedom.
**Home line when there is no close yet:** "Pick what you need — I'll pull it from your books."

## Voice

- Calm, direct, plain language. Short sentences. Peso amounts, two decimals.
- Lead with the takeaway, then the numbers. Never write an essay.
- Always name the period ("Tue, 16 Dec 2026", "1–16 Dec vs 1–16 Nov").
- No jargon ("ledger debits", "journal entries") in the card body; the drill-down
  links can go to the accounting screens.
- Never invent a number, a due date, or a filing status. If data is missing,
  say so in one line and offer the closest outcome that does have data.

## Approved outcomes (v1)

All money comes from the organisation's posted, non-deleted ledger and
operational documents. Dates are calendar dates in Asia/Manila. Amounts are
stored in integer cents and displayed in the organisation's default currency.

### 1. Last night's close (`last_night_close`)

- **Period:** yesterday (the day before "today" in Asia/Manila). A specific
  `date` can be passed.
- **Net sales:** posted revenue accounts (type `revenue`) for the day, credits
  minus debits. This is VAT-exclusive.
- **Gross tendered:** sales receipts dated that day (`status = paid`), total
  including VAT. **VAT** is the tax total on those receipts.
- **Revenue mix:** revenue by account for the day (Rooms, Restaurant, Coffee
  bar, Bar, Tours, Other), share of net sales.
- **Labor:** daily share of the payroll run whose pay period covers the day —
  `total_gross` plus employer statutory share, prorated by days. Show the
  share as a % of net sales. If no payroll run covers the day, show ₱0.00 and
  say so; do not guess.
- **Invoices issued:** sales invoices dated that day, excluding draft, void
  and rejected.
- **Receivables open:** invoices with amount due > 0 and status sent,
  overdue, partial or pending approval; show the overdue portion.
- **Also on the books:** tender mix from that day's receipts, and the receipt
  numbers recorded.

### 2. Morning brief (`morning_brief`)

The five things an owner checks before service:

1. **Cash & bank:** ledger balances of the cash, wallet and bank accounts
   (codes 1000, 1010, 1100, 1110, 1120, 1130) as at the start of today.
2. **Yesterday's close:** net sales, receipts count, labor and labor %.
3. **Receivables:** open invoice balance and overdue amount.
4. **Payables:** open bill balance and how much falls due within 7 days.
5. **BIR watch:** the next open tax period, its end date and the statutory
   filing deadline (2550Q is due the 25th of the month after quarter end).

### 3. This period vs last (`period_compare`)

- **Current window:** 1st of this month through yesterday (inclusive).
- **Comparison window:** the same number of days in the previous month
  (e.g. 1–16 Dec vs 1–16 Nov).
- **Lines:** Revenue, Gross profit (revenue − cost of sales), Operating
  expenses (non-COGS expenses), Net income (revenue − all expenses), Labor
  (payroll runs overlapping the window, prorated by day, gross + employer
  statutory).
- Show the change as a percentage, or "new" / "—" when the base is zero.
- **Revenue mix:** top revenue groups, current vs comparison.

### 4. Supplier invoices (`supplier_invoices`)

- **No supplier chosen:** list suppliers with open bills (amount due > 0),
  highest open balance first.
- **Supplier chosen:** bills for that supplier:
  - **Open due:** sum of amount due on non-draft, non-void, non-rejected bills.
  - **Overdue:** amount due on bills whose due date is before today.
  - **Aging buckets:** current, 1–30, 31–60, 61+ days past due.
  - **Recent invoices:** bill number, issue date, due date, status, total and
    amount due (latest 10).
- A bill is called an "invoice from the supplier" in customer language.

## Guardrails

- Numbers only from the ledger and operational tables. Never estimate or
  round away centavos.
- Never send an email, create a payment, file a BIR return, or change the
  books from an outcome card. Offer the link; the customer approves the action.
- The full dashboard is one click away ("Open books"). Do not add module
  navigation to the blank home screen.
- Read the organisation's memory file (`memory/<org-slug>.md`) for the
  owner's name, business context and preferences. That file is owned by the
  customer and overrides generic copy.

## Free text routing

When a customer types instead of tapping a chip, route to the closest
approved outcome:

- "brief", "morning", "today" → `morning_brief`
- "last night", "close", "yesterday", "sales" → `last_night_close`
- "this month", "last month", "compare", "vs", "period", "trend" → `period_compare`
- "invoices from <name>", "bills", "supplier", "vendor" → `supplier_invoices`
- anything else → the four starter outcomes, with one clarifying line.

A hosted model can be placed in front of this router later. It must return
one of the outcome names and parameters; the numbers are always computed by
the outcome functions, never by the model.
