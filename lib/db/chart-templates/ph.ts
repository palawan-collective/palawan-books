import type { AccountTemplate } from "./types";

/**
 * Philippine chart of accounts for a hostel / guesthouse / small resort.
 *
 * Not a generic PH business chart: a lodging business has a different shape from
 * a trading company, and the difference is measurable in the reports. Rooms,
 * F&B, tours and transfers are four revenue streams with different VAT
 * treatment and different margins; OTA commissions are usually the second
 * largest cost after payroll and are constantly mis-booked as a revenue
 * deduction (which understates both VATable sales and expenses); guest deposits
 * are a liability held before the stay, not revenue on the day the money lands.
 *
 * ─── Codes that MUST NOT be changed ────────────────────────────────────────────
 * lib/api/journal-automation.ts addresses its control accounts by literal code
 * (CONTROL_ACCOUNTS in that file), and lib/api/tax-profiles.ts points the VAT
 * profile at the same ones. `ensureControlAccount()` looks up BY CODE ONLY, so
 * whatever sits on one of these codes receives those postings:
 *
 *   1500  Input VAT            (must be subType "input_vat")
 *   2200  Output VAT           (must be subType "output_vat")
 *   2240  VAT suspense / return clearing
 *   1260  Creditable withholding tax receivable (2% EWT / BIR 2307)
 *   1300  Inventory            |  5000  Cost of goods sold
 *   1250  Undeposited funds    |  2410  Customer deposits
 *   2150  Goods received not invoiced
 *
 * If this template used any other code for VAT, `ensureControlAccount()` would
 * create a SECOND 1500/2200 on demand, postings would split across the two, and
 * `GET /api/v1/reports/vat-return` — which reads 1500/2200 by code — would report
 * zero without raising an error.
 *
 * Everything else here is free to change, with one rule: do not occupy the codes
 * that dubbl's own modules create on demand with a different meaning, because
 * `ensureControlAccount()` / `ensureAccountByCode()` look up by code only and
 * would silently post their entries into whatever sits there:
 *
 *   1270  VAT receivable from authority      |  2230  US sales tax payable
 *   1510  VAT recoverable from supplier      |  5010  Inventory shrinkage
 *   5020  Inventory write-down               |  5050  Purchase price variance
 *   2160  Landed costs clearing              |  5130  Subcontractor expense
 *   5510  Impairment loss
 *
 * 4000 is where the Stripe integration posts card revenue, so it must stay a
 * revenue account. Here it is Room Revenue, which is what online card sales
 * overwhelmingly are for a hostel.
 */
export const PH_ACCOUNTS: AccountTemplate[] = [
  // ─── Assets (1xxx) ─────────────────────────────────────────────────────────
  { code: "1000", name: "Cash on Hand – Front Desk", type: "asset", subType: "current" },
  { code: "1010", name: "Petty Cash", type: "asset", subType: "current" },
  { code: "1100", name: "Bank – Current Account", type: "asset", subType: "bank" },
  { code: "1110", name: "Bank – Savings Account", type: "asset", subType: "bank" },
  // Wallets are subType "bank" on purpose: the cash-flow report only counts
  // "bank" accounts, and in El Nido a GCash balance is working cash, not a
  // receivable. They still are not reconcilable — that needs a bank_account row.
  { code: "1120", name: "GCash Wallet", type: "asset", subType: "bank" },
  { code: "1130", name: "Maya Wallet", type: "asset", subType: "bank" },
  // Money the OTA or gateway has collected but not yet paid out: it exists, but
  // it is not in the bank. Without this, revenue looks uncollected every month.
  { code: "1140", name: "OTA & Payment Gateway Clearing", type: "asset", subType: "current" },
  { code: "1200", name: "Accounts Receivable – Guests", type: "asset", subType: "current" },
  { code: "1250", name: "Undeposited Funds", type: "asset", subType: "current" },
  // 2% EWT a VAT-registered client withholds (BIR 2307) and remits to the BIR on
  // our behalf. An asset, never an expense: the withheld pesos are credited
  // against income tax due. journal-automation posts here BY CODE, so this code
  // must not be reused for anything else.
  { code: "1260", name: "Creditable Withholding Tax Receivable", type: "asset", subType: "current" },
  { code: "1300", name: "F&B Inventory", type: "asset", subType: "current" },
  { code: "1400", name: "Prepaid Expenses", type: "asset", subType: "current" },
  { code: "1420", name: "Prepaid Rent", type: "asset", subType: "current" },
  { code: "1500", name: "Input VAT (12%)", type: "asset", subType: "input_vat" },
  // Kept separate so 2550Q's capital-goods input-tax line is a direct read
  // rather than an inference from the account the bill was coded to.
  { code: "1520", name: "Input VAT – Capital Goods", type: "asset", subType: "current" },
  { code: "1600", name: "Land", type: "asset", subType: "fixed" },
  { code: "1610", name: "Building", type: "asset", subType: "fixed" },
  { code: "1620", name: "Leasehold Improvements", type: "asset", subType: "fixed" },
  { code: "1630", name: "Furniture, Fixtures & Equipment", type: "asset", subType: "fixed" },
  { code: "1640", name: "Kitchen & Bar Equipment", type: "asset", subType: "fixed" },
  { code: "1650", name: "Vehicles (Van / Boat)", type: "asset", subType: "fixed" },
  { code: "1660", name: "Solar & Power Equipment", type: "asset", subType: "fixed" },
  { code: "1670", name: "Office Equipment", type: "asset", subType: "fixed" },
  { code: "1700", name: "Accumulated Depreciation – Building & Improvements", type: "asset", subType: "fixed" },
  { code: "1710", name: "Accumulated Depreciation – Furniture & Equipment", type: "asset", subType: "fixed" },
  { code: "1720", name: "Accumulated Depreciation – Kitchen & Bar", type: "asset", subType: "fixed" },
  { code: "1730", name: "Accumulated Depreciation – Vehicles", type: "asset", subType: "fixed" },
  { code: "1740", name: "Accumulated Depreciation – Solar & Power", type: "asset", subType: "fixed" },
  { code: "1750", name: "Accumulated Depreciation – Office Equipment", type: "asset", subType: "fixed" },

  // ─── Liabilities (2xxx) ────────────────────────────────────────────────────
  { code: "2000", name: "Accounts Payable – Trade", type: "liability", subType: "current" },
  { code: "2100", name: "Accounts Payable – Suppliers", type: "liability", subType: "current" },
  { code: "2150", name: "Goods Received Not Invoiced", type: "liability", subType: "current" },
  { code: "2170", name: "Accrued Expenses", type: "liability", subType: "current" },
  { code: "2200", name: "Output VAT (12%) Payable", type: "liability", subType: "output_vat" },
  // BIR 2307 withholding — money kept back from a supplier payment and remitted
  // to the BIR, so it is a liability, never an expense reduction.
  { code: "2210", name: "Withholding Tax Payable – Expanded", type: "liability", subType: "current" },
  { code: "2215", name: "Withholding Tax Payable – Compensation", type: "liability", subType: "current" },
  { code: "2220", name: "Income Tax Payable", type: "liability", subType: "current" },
  // For a non-VAT (percentage tax) taxpayer. Not 2230: that code belongs to the
  // US sales-tax control account used by journal-automation.
  { code: "2232", name: "Percentage Tax Payable", type: "liability", subType: "current" },
  { code: "2235", name: "SSS / PhilHealth / Pag-IBIG Payable", type: "liability", subType: "current" },
  { code: "2240", name: "VAT Suspense / 2550Q Clearing", type: "liability", subType: "current" },
  { code: "2310", name: "Salaries & Wages Payable", type: "liability", subType: "current" },
  // Deposits taken for future stays. Recognised on arrival, not on receipt —
  // booking them as revenue would also bring forward the 12% output VAT.
  { code: "2400", name: "Unearned Revenue – Advance Bookings", type: "liability", subType: "current" },
  { code: "2410", name: "Guest Deposits Held", type: "liability", subType: "current" },
  { code: "2500", name: "Loans Payable – Short Term", type: "liability", subType: "current" },
  { code: "2700", name: "Loans Payable – Long Term", type: "liability", subType: "non_current" },

  // ─── Equity (3xxx) ─────────────────────────────────────────────────────────
  { code: "3000", name: "Owner's Equity", type: "equity", subType: "equity" },
  { code: "3100", name: "Retained Earnings", type: "equity", subType: "retained" },
  // Owner's drawings / capital contributions / dividends are added by the
  // UNIVERSAL_ACCOUNTS overlay in ./universal.ts, not duplicated here.

  // ─── Revenue (4xxx) ────────────────────────────────────────────────────────
  // Split by stream, not by source: an owner needs to see whether tours carry
  // the property or just fill beds, and BIR's Sales Book needs the gross per
  // document regardless of which account the revenue landed in.
  { code: "4000", name: "Room Revenue", type: "revenue", subType: "operating" },
  { code: "4010", name: "Room Revenue – Extra Bed, Late Checkout & Fees", type: "revenue", subType: "operating" },
  { code: "4020", name: "F&B Revenue – Restaurant", type: "revenue", subType: "operating" },
  { code: "4030", name: "F&B Revenue – Bar", type: "revenue", subType: "operating" },
  { code: "4040", name: "Tour & Activity Revenue", type: "revenue", subType: "operating" },
  { code: "4050", name: "Transport & Transfer Revenue", type: "revenue", subType: "operating" },
  { code: "4060", name: "Laundry Service Revenue", type: "revenue", subType: "operating" },
  { code: "4070", name: "Merchandise & Retail Revenue", type: "revenue", subType: "operating" },
  { code: "4080", name: "Events & Function Revenue", type: "revenue", subType: "operating" },
  { code: "4090", name: "Cancellation & No-Show Fees", type: "revenue", subType: "operating" },
  { code: "4100", name: "Interest Income", type: "revenue", subType: "non_operating" },
  { code: "4200", name: "Rental Income (Non-Room)", type: "revenue", subType: "non_operating" },
  { code: "4300", name: "Gain on Asset Disposal", type: "revenue", subType: "non_operating" },
  { code: "4900", name: "Other Income", type: "revenue", subType: "non_operating" },

  // ─── Expenses (5xxx / 8xxx) ────────────────────────────────────────────────
  { code: "5000", name: "F&B Cost of Sales", type: "expense", subType: "cogs" },
  // 5010, 5020 and 5050 are RESERVED: they are the inventory-shrinkage,
  // inventory-write-down and purchase-price-variance control codes that
  // journal-automation resolves by code alone. A different account sitting on
  // one of them would silently receive those postings.
  { code: "5030", name: "Guest Amenities & Consumables", type: "expense", subType: "operating" },
  { code: "5040", name: "Laundry & Linen", type: "expense", subType: "operating" },
  { code: "5060", name: "Cleaning & Housekeeping Supplies", type: "expense", subType: "operating" },
  { code: "5070", name: "Tour & Activity Direct Costs", type: "expense", subType: "operating" },
  { code: "5100", name: "Salaries & Wages", type: "expense", subType: "operating" },
  { code: "5110", name: "13th Month Pay & Bonuses", type: "expense", subType: "operating" },
  { code: "5120", name: "SSS / PhilHealth / Pag-IBIG – Employer Share", type: "expense", subType: "operating" },
  { code: "5145", name: "Staff Meals & Uniforms", type: "expense", subType: "operating" },
  { code: "5140", name: "Staff Training & Recruitment", type: "expense", subType: "operating" },
  { code: "5200", name: "Rent / Property Lease", type: "expense", subType: "operating" },
  { code: "5210", name: "Utilities – Electricity", type: "expense", subType: "operating" },
  { code: "5220", name: "Utilities – Water", type: "expense", subType: "operating" },
  { code: "5230", name: "Internet & Cable", type: "expense", subType: "operating" },
  { code: "5240", name: "Fuel & Generator", type: "expense", subType: "operating" },
  { code: "5250", name: "Repairs & Maintenance", type: "expense", subType: "operating" },
  { code: "5260", name: "Landscaping & Grounds", type: "expense", subType: "operating" },
  { code: "5300", name: "Office & Admin Supplies", type: "expense", subType: "operating" },
  { code: "5310", name: "Postage & Shipping", type: "expense", subType: "operating" },
  { code: "5400", name: "Insurance", type: "expense", subType: "operating" },
  // Mayor's permit, barangay clearances, business tax, real property tax: fixed
  // annual costs in the Philippines and a different line from income tax.
  { code: "5410", name: "Business Permits, Licenses & Property Tax", type: "expense", subType: "operating" },
  { code: "5500", name: "Depreciation – Building & Improvements", type: "expense", subType: "operating" },
  // Not 5510: that is the impairment-loss code the fixed-asset and inventory
  // modules create on demand.
  { code: "5530", name: "Depreciation – Furniture & Equipment", type: "expense", subType: "operating" },
  { code: "5540", name: "Depreciation – Vehicles", type: "expense", subType: "operating" },
  // Booking.com / Agoda / Hostelworld commission. Booked as an expense so gross
  // revenue stays gross — netting it off understates the VAT base.
  { code: "5600", name: "OTA / Channel Commissions", type: "expense", subType: "operating" },
  { code: "5610", name: "Marketing & Advertising", type: "expense", subType: "operating" },
  { code: "5700", name: "Professional Fees", type: "expense", subType: "operating" },
  { code: "5720", name: "Accounting & Bookkeeping Fees", type: "expense", subType: "operating" },
  { code: "5730", name: "Legal Fees", type: "expense", subType: "operating" },
  { code: "5800", name: "Travel & Transport", type: "expense", subType: "operating" },
  { code: "5810", name: "Meals & Entertainment", type: "expense", subType: "operating" },
  { code: "5900", name: "Payment Gateway & Bank Charges", type: "expense", subType: "operating" },
  { code: "5910", name: "Interest Expense", type: "expense", subType: "non_operating" },
  { code: "5920", name: "Loss on Asset Disposal", type: "expense", subType: "non_operating" },
  { code: "5930", name: "Realised Currency Losses", type: "expense", subType: "non_operating" },
  { code: "5940", name: "Unrealised Currency Losses", type: "expense", subType: "non_operating" },
  { code: "5990", name: "Miscellaneous Expense", type: "expense", subType: "operating" },
  { code: "6500", name: "Bad Debt Expense", type: "expense", subType: "operating" },
  { code: "8200", name: "Income Tax Expense – Current", type: "expense", subType: "non_operating" },
];
