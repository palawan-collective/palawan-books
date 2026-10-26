# 100% Cafe Moto — Testing Checklist

Work top to bottom; each line names a real record in the demo. On the public
demo site, open `https://cafe-moto.95.111.195.112.sslip.io/demo/cafe-moto`
to enter as the **owner** automatically. For role-specific steps, sign in
with the named `@demo.com` login; all six use `CafeMoto150XR!`.

## Dashboard & navigation
- [ ] Dashboard loads with the demo layout (cash flow, P&L, aging, low-stock widgets)
- [ ] Notifications bell shows 8 items (overdue folio, low stock, payroll due…)
- [ ] Switch organization profile → company details show Tiniguiban address, RDO 075, VAT type

## Sales
- [ ] Invoices list filters: draft (1), sent, paid (60), overdue (Liam O'Connor), void, pending approval, rejected
- [ ] Open any paid OTA invoice → lines are beds × nights, prices VAT-inclusive, PDF downloads
- [ ] Open `INV-00048` (riders anniversary event) → EWT 2% of net, amount due = total − ₱723.21; attachment note about Form 2307
- [ ] Open the USD invoice `INV-00013` → exchange rate applied, paid
- [ ] Open the voided invoice → status void, journal reversed, number still in the BIR register as VOID
- [ ] Record a payment on a **sent** invoice → posts to bank, status flips to paid/partial
- [ ] Sales receipts → weekly POS summaries with tender mix across bank/GCash/cash/Maya
- [ ] Quotes: one in every status; convert the **accepted** one; open the sent NGO quote
- [ ] Credit note (Booking.com rate correction) + open customer credit → apply it to a new channel invoice
- [ ] Invoice signature (riders event) shows signed with timestamp/IP

## Purchases & expenses
- [ ] Bills: 124 paid, plus received/partial/overdue/draft/pending-approval examples
- [ ] Approve the pending bill as **manager** (approval request + workflow under Approvals)
- [ ] Supplier invoices show `supplierInvoiceNumber` distinct from the internal bill number
- [ ] Purchase cycle: requisition (converted) → PO → GRN → bill → paid; quantities match (3-way)
- [ ] Landed cost on the beverages cycle (₱1,500 delivery spread by value)
- [ ] Debit note (Pilsen price correction ₱2,240) against the beverages bill
- [ ] Expense claims: paid / approved / submitted / rejected / draft; mileage claim shows miles × rate
- [ ] Requisitions also include submitted (urgent tequila), approved, rejected examples

## Inventory
- [ ] Items: 86 sellables (menu/beds/services) + 49 stock; categories and warehouses (Kitchen/Bar/Hostel)
- [ ] Open `STK-MERCH-TEE` → size variants; `BED-10MIX` → upper/lower bunk variants
- [ ] FIFO item layers (coffee beans) and a lot/batch + serial-numbered item
- [ ] Finish the **open kitchen stock take**; review the completed bar count (1 case short, journal posted)
- [ ] Recipes (BOMs) for 4 dishes; one completed + one draft assembly order each
- [ ] Price lists: Rack, OTA Net (−15%), Long-Stay, archived 2025
- [ ] Month-end consumption moved COGS 5000; stock never negative

## Accounting & banking
- [ ] Chart of accounts = Philippine hostel/café chart + coffee revenue sub-account 4021
- [ ] Trial balance balances; drill into 1100/1120/1200/2100/2200
- [ ] Journal list: 607 posted + 1 draft (13th-month accrual) — post or delete the draft
- [ ] Banking: 7 accounts; statement imports; reconciliations done except the current one — complete it
- [ ] Bank rules (5) categorise imported lines; transfer pair GCash→bank matched
- [ ] Budget vs actual for the anchor year (seasonal months visible)
- [ ] Accrual schedules (insurance, 13th month) and the revenue schedule on the deposit invoice
- [ ] Recurring templates (6) in various states; payment batch draft built from open bills

## BIR & tax (Philippines)
- [ ] BIR document register: 69 ISSUED + 1 VOID, numbers gapless (`INV-2026-…`)
- [ ] Sales Book / Purchase Book for a month tie to invoices/bills
- [ ] 2550Q for a filed quarter: boxes 12A/12B/25/26 populated; VAT clearing 2240 returns to zero after payment
- [ ] Current quarter stays **open** with residual input/output VAT — run the settlement
- [ ] Tax periods list shows filed vs open quarters with mock filing references
- [ ] Period lock through February: try posting into January as **bookkeeper** (refused), then move the lock as owner

## Payroll & people
- [ ] Employees (22): open the GM → linked system user, cost centre, comp band
- [ ] Payroll runs: 10 completed with payslips (196) + YTD; termination final-pay run
- [ ] Approve the **draft run awaiting approval** as manager
- [ ] Payslip maths: SSS/PhilHealth/Pag-IBIG (**mock simplified tables**) + TRAIN withholding; ₱15k earner pays ₱0 tax
- [ ] Statutory remittances + payroll tax payments each month (16 rows)
- [ ] Leave balances/requests, shifts & schedules, casual timesheets
- [ ] Contractors (6): paid / pending / void payments
- [ ] Employee import drawer with `employees-import.csv` — **known product gap:** it simulates success but saves nothing (employees are pre-seeded)

## Projects, CRM, approvals
- [ ] Projects: rooftop deck (CWIP-linked), menu costing (timer running — stop it), OTA refresh, riders event (billable item on-billed +10%)
- [ ] Tasks/milestones/checklists/comments/time entries on each project
- [ ] CRM pipeline with 6 deals across stages + activities
- [ ] Approvals inbox: pending bill, invoice, expense with action history

## Documents, portal, integrations
- [ ] Documents & folders; 4 branded templates (invoice shows the ₱500 deposit note)
- [ ] Customer portal links (printed by the seeder) open statements for riders club / dive shop
- [ ] Webhook + delivery log (one success, one failed/retrying)
- [ ] API key from the seed output authenticates an API call
- [ ] Advisor access: sign in as **accountant** → advisor screens + audit log entries
- [ ] Saved reports + a scheduled report; reminder rules + logs; failed email log explains SMTP is off (by design)

## Roles & safety
- [ ] **viewer@** (read-only): every create/edit/post action refused
- [ ] **frontdesk@**: can invoice/receipt but cannot see payroll or post journals
- [ ] **bookkeeper@**: full bookkeeping, no Settings/members
- [ ] Login history + audit log show seeded activity
- [ ] Re-run `pnpm db:seed:cafe-moto` → "Already seeded", counts unchanged

## Known non-bugs (see guide §5)
- ₱1,000 AR and ₱2,240 AP credits on account (credit/debit notes vs paid docs) — apply them in the UI
- Invoice payments always post to bank 1100 (product helper); POS tender mix carries the cash/GCash story
- US W-2 tax forms intentionally empty (PH BIR 2316 instead)
