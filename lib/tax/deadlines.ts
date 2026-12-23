/**
 * Recurring Philippine BIR tax deadlines used by the home-page reminder list.
 *
 * Dates are statutory due dates for calendar-year taxpayers. If a date falls
 * on a Saturday or Sunday it rolls forward to the next Monday; declared
 * holidays are not applied here, so the UI tells users to cross-check the BIR
 * Tax Reminder portal before filing.
 *
 * Source: Bureau of Internal Revenue — Tax Reminder (https://www.bir.gov.ph/tax-reminder)
 * and the published annual / quarterly / monthly filing tables.
 */

export type TaxCadence = "monthly" | "quarterly" | "annual";

export interface TaxDeadlineDef {
  id: string;
  cadence: TaxCadence;
  /** Fixed month (1-12) for annual/quarterly deadlines. Omitted for monthly. */
  month?: number;
  day: number;
  form: string;
  title: string;
  description: string;
  who: string;
  quarter?: string;
  note?: string;
}

export interface TaxDeadlineOccurrence extends TaxDeadlineDef {
  /** Due date in Asia/Manila (ISO yyyy-mm-dd) after weekend rollover. */
  dueDate: string;
  /** Statutory date before weekend rollover (ISO yyyy-mm-dd). */
  statutoryDate: string;
  /** True when the statutory date fell on a weekend and moved to Monday. */
  adjusted: boolean;
  /** Calendar days from today (Manila) to dueDate. 0 = due today. */
  daysUntil: number;
}

export const TAX_PORTAL_URL = "https://www.bir.gov.ph/tax-reminder";

export const TAX_DEADLINES: TaxDeadlineDef[] = [
  // -------------------------------------------------------------------------
  // Monthly
  // -------------------------------------------------------------------------
  {
    id: "monthly-manual",
    cadence: "monthly",
    day: 10,
    form: "1601-C · 0619-E/F · 1600-VT/PT",
    title: "Monthly remittance — manual / eBIRForms filers",
    description:
      "Form 1601-C (withholding on compensation), Forms 0619-E & 0619-F (first two months of each quarter) and Forms 1600-VT/PT with the Monthly Alphalist of Payees.",
    who: "Employers & withholding agents filing manually or via eBIRForms",
    note: "December 1601-C is due January 15 instead of the 10th.",
  },
  {
    id: "monthly-efps",
    cadence: "monthly",
    day: 15,
    form: "eFPS Groups A–E",
    title: "eFPS staggered filing",
    description:
      "Staggered filing from the 11th to the 15th of the following month based on industry group; e-payment is generally due on the 15th.",
    who: "Taxpayers enrolled in BIR eFPS",
  },

  // -------------------------------------------------------------------------
  // Quarterly — VAT & percentage tax (2550Q / 2551Q + SLSP)
  // -------------------------------------------------------------------------
  {
    id: "q1-vat",
    cadence: "quarterly",
    month: 4,
    day: 25,
    quarter: "Q1 · Jan–Mar",
    form: "2550Q & 2551Q + SLSP",
    title: "Quarterly VAT & percentage tax",
    description: "Quarterly VAT return (2550Q), percentage tax return (2551Q) and Summary List of Sales and Purchases.",
    who: "VAT & percentage taxpayers",
  },
  {
    id: "q2-vat",
    cadence: "quarterly",
    month: 7,
    day: 25,
    quarter: "Q2 · Apr–Jun",
    form: "2550Q & 2551Q + SLSP",
    title: "Quarterly VAT & percentage tax",
    description: "Quarterly VAT return (2550Q), percentage tax return (2551Q) and Summary List of Sales and Purchases.",
    who: "VAT & percentage taxpayers",
  },
  {
    id: "q3-vat",
    cadence: "quarterly",
    month: 10,
    day: 25,
    quarter: "Q3 · Jul–Sep",
    form: "2550Q & 2551Q + SLSP",
    title: "Quarterly VAT & percentage tax",
    description: "Quarterly VAT return (2550Q), percentage tax return (2551Q) and Summary List of Sales and Purchases.",
    who: "VAT & percentage taxpayers",
  },
  {
    id: "q4-vat",
    cadence: "quarterly",
    month: 1,
    day: 25,
    quarter: "Q4 · Oct–Dec",
    form: "2550Q & 2551Q + SLSP",
    title: "Quarterly VAT & percentage tax",
    description: "Quarterly VAT return (2550Q), percentage tax return (2551Q) and Summary List of Sales and Purchases.",
    who: "VAT & percentage taxpayers",
    note: "Due January 25 of the following year.",
  },

  // -------------------------------------------------------------------------
  // Quarterly — withholding (1601-EQ & 1601-FQ)
  // -------------------------------------------------------------------------
  {
    id: "q1-wh",
    cadence: "quarterly",
    month: 4,
    day: 30,
    quarter: "Q1 · Jan–Mar",
    form: "1601-EQ & 1601-FQ",
    title: "Quarterly withholding tax",
    description: "Quarterly Remittance Return of Creditable Income Taxes Withheld (Expanded) and Final Income Taxes Withheld.",
    who: "Withholding agents",
  },
  {
    id: "q2-wh",
    cadence: "quarterly",
    month: 7,
    day: 31,
    quarter: "Q2 · Apr–Jun",
    form: "1601-EQ & 1601-FQ",
    title: "Quarterly withholding tax",
    description: "Quarterly Remittance Return of Creditable Income Taxes Withheld (Expanded) and Final Income Taxes Withheld.",
    who: "Withholding agents",
  },
  {
    id: "q3-wh",
    cadence: "quarterly",
    month: 10,
    day: 31,
    quarter: "Q3 · Jul–Sep",
    form: "1601-EQ & 1601-FQ",
    title: "Quarterly withholding tax",
    description: "Quarterly Remittance Return of Creditable Income Taxes Withheld (Expanded) and Final Income Taxes Withheld.",
    who: "Withholding agents",
  },
  {
    id: "q4-wh",
    cadence: "quarterly",
    month: 1,
    day: 31,
    quarter: "Q4 · Oct–Dec",
    form: "1601-EQ & 1601-FQ",
    title: "Quarterly withholding tax",
    description: "Quarterly Remittance Return of Creditable Income Taxes Withheld (Expanded) and Final Income Taxes Withheld.",
    who: "Withholding agents",
    note: "Due January 31 of the following year.",
  },

  // -------------------------------------------------------------------------
  // Quarterly — individual income tax (1701Q)
  // -------------------------------------------------------------------------
  {
    id: "q1-1701q",
    cadence: "quarterly",
    month: 5,
    day: 15,
    quarter: "Q1 · Jan–Mar",
    form: "1701Q",
    title: "Individual quarterly income tax return",
    description: "Quarterly Income Tax Return for self-employed individuals and professionals.",
    who: "Self-employed individuals & professionals",
  },
  {
    id: "q2-1701q",
    cadence: "quarterly",
    month: 8,
    day: 15,
    quarter: "Q2 · Apr–Jun",
    form: "1701Q",
    title: "Individual quarterly income tax return",
    description: "Quarterly Income Tax Return for self-employed individuals and professionals.",
    who: "Self-employed individuals & professionals",
  },
  {
    id: "q3-1701q",
    cadence: "quarterly",
    month: 11,
    day: 15,
    quarter: "Q3 · Jul–Sep",
    form: "1701Q",
    title: "Individual quarterly income tax return",
    description: "Quarterly Income Tax Return for self-employed individuals and professionals.",
    who: "Self-employed individuals & professionals",
  },

  // -------------------------------------------------------------------------
  // Quarterly — corporate income tax (1702Q)
  // -------------------------------------------------------------------------
  {
    id: "q1-1702q",
    cadence: "quarterly",
    month: 5,
    day: 30,
    quarter: "Q1 · Jan–Mar",
    form: "1702Q",
    title: "Corporate quarterly income tax return",
    description: "Quarterly Income Tax Return for corporations and partnerships — due on the 60th day after the quarter closes.",
    who: "Corporations & partnerships",
  },
  {
    id: "q2-1702q",
    cadence: "quarterly",
    month: 8,
    day: 29,
    quarter: "Q2 · Apr–Jun",
    form: "1702Q",
    title: "Corporate quarterly income tax return",
    description: "Quarterly Income Tax Return for corporations and partnerships — due on the 60th day after the quarter closes.",
    who: "Corporations & partnerships",
  },
  {
    id: "q3-1702q",
    cadence: "quarterly",
    month: 11,
    day: 29,
    quarter: "Q3 · Jul–Sep",
    form: "1702Q",
    title: "Corporate quarterly income tax return",
    description: "Quarterly Income Tax Return for corporations and partnerships — due on the 60th day after the quarter closes.",
    who: "Corporations & partnerships",
  },

  // -------------------------------------------------------------------------
  // Quarterly — Form 2307 distribution to payees
  // -------------------------------------------------------------------------
  {
    id: "q1-2307",
    cadence: "quarterly",
    month: 4,
    day: 20,
    quarter: "Q1 · Jan–Mar",
    form: "Form 2307",
    title: "Issue certificates of creditable tax withheld",
    description: "Creditable withholding tax certificates (Form 2307) must be issued to payees on or before the 20th day of the month following the close of the taxable quarter.",
    who: "Withholding agents",
  },
  {
    id: "q2-2307",
    cadence: "quarterly",
    month: 7,
    day: 20,
    quarter: "Q2 · Apr–Jun",
    form: "Form 2307",
    title: "Issue certificates of creditable tax withheld",
    description: "Creditable withholding tax certificates (Form 2307) must be issued to payees on or before the 20th day of the month following the close of the taxable quarter.",
    who: "Withholding agents",
  },
  {
    id: "q3-2307",
    cadence: "quarterly",
    month: 10,
    day: 20,
    quarter: "Q3 · Jul–Sep",
    form: "Form 2307",
    title: "Issue certificates of creditable tax withheld",
    description: "Creditable withholding tax certificates (Form 2307) must be issued to payees on or before the 20th day of the month following the close of the taxable quarter.",
    who: "Withholding agents",
  },
  {
    id: "q4-2307",
    cadence: "quarterly",
    month: 1,
    day: 20,
    quarter: "Q4 · Oct–Dec",
    form: "Form 2307",
    title: "Issue certificates of creditable tax withheld",
    description: "Creditable withholding tax certificates (Form 2307) must be issued to payees on or before the 20th day of the month following the close of the taxable quarter.",
    who: "Withholding agents",
    note: "Due January 20 of the following year.",
  },

  // -------------------------------------------------------------------------
  // Annual
  // -------------------------------------------------------------------------
  {
    id: "annual-1601c-dec",
    cadence: "annual",
    month: 1,
    day: 15,
    form: "1601-C",
    title: "December withholding on compensation",
    description: "Monthly Withholding Tax on Compensation covering December.",
    who: "Employers (individuals & corporations)",
  },
  {
    id: "annual-inventory",
    cadence: "annual",
    month: 1,
    day: 30,
    form: "Inventory List",
    title: "Annual inventory list & schedules",
    description: "Submission of the Annual Inventory List & Schedules — 30 days after year-end.",
    who: "Businesses with inventory",
  },
  {
    id: "annual-2316",
    cadence: "annual",
    month: 1,
    day: 31,
    form: "2316",
    title: "Certificate of compensation tax withheld",
    description: "Issuance of Certificate of Compensation Payment / Tax Withheld to employees.",
    who: "Employers",
  },
  {
    id: "annual-1604cf",
    cadence: "annual",
    month: 1,
    day: 31,
    form: "1604-C & 1604-F",
    title: "Annual withholding information returns",
    description: "Annual Information Return of Income Taxes Withheld on Compensation & Final Taxes (with Alphalist).",
    who: "Employers & final-tax payors",
  },
  {
    id: "annual-2316-bir",
    cadence: "annual",
    month: 2,
    day: 28,
    form: "2316 (BIR Copy)",
    title: "Signed 2316 copies for substituted filing",
    description: "Submission of signed copies of Form 2316 for employees qualified under substituted filing.",
    who: "Employers",
  },
  {
    id: "annual-1604e",
    cadence: "annual",
    month: 3,
    day: 1,
    form: "1604-E",
    title: "Annual expanded withholding return",
    description: "Annual Information Return of Creditable Income Taxes Withheld – Expanded (with Alphalist).",
    who: "Withholding agents (businesses)",
  },
  {
    id: "annual-1701",
    cadence: "annual",
    month: 4,
    day: 15,
    form: "1700 · 1701 · 1701A",
    title: "Annual income tax return — individuals",
    description: "Annual Income Tax Return (AITR) for individuals.",
    who: "Compensation earners (1700); self-employed & professionals (1701 / 1701A)",
  },
  {
    id: "annual-1702",
    cadence: "annual",
    month: 4,
    day: 15,
    form: "1702-RT / EX / MX",
    title: "Annual income tax return — corporations & partnerships",
    description: "Annual Income Tax Return (AITR) for corporations and partnerships.",
    who: "Corporations & non-individual taxpayers",
  },
  {
    id: "annual-eafs",
    cadence: "annual",
    month: 4,
    day: 30,
    form: "eAFS",
    title: "Audited financial statements attachments",
    description: "Submission of Audited Financial Statements (AFS) and ITR attachments via BIR eAFS — within 15 days from April 15 or the electronic filing date.",
    who: "Taxpayers required to submit AFS/attachments",
  },
  {
    id: "annual-itr-installment",
    cadence: "annual",
    month: 10,
    day: 15,
    form: "2nd Installment ITR",
    title: "Second installment of individual income tax",
    description: "Second and final installment of Individual Income Tax.",
    who: "Individuals with tax due over ₱2,000 who opted for installment",
  },
];

const MS_DAY = 86_400_000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Today's calendar date in Asia/Manila as yyyy-mm-dd. */
export function manilaTodayIso(now: Date = new Date()): string {
  // en-CA formats as yyyy-mm-dd.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function parts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

function utcMs(iso: string): number {
  const { y, m, d } = parts(iso);
  return Date.UTC(y, m - 1, d);
}

function addDaysIso(iso: string, days: number): string {
  const dt = new Date(utcMs(iso) + days * MS_DAY);
  return isoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function weekday(iso: string): number {
  return new Date(utcMs(iso)).getUTCDay();
}

/** Saturday/Sunday → following Monday. */
export function rollForwardToWeekday(iso: string): string {
  let out = iso;
  while (weekday(out) === 6 || weekday(out) === 0) out = addDaysIso(out, 1);
  return out;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function formatDeadlineDate(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${MONTHS_SHORT[m - 1]} ${d}, ${y}`;
}

export function formatDeadlineDateLong(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${WEEKDAYS_LONG[weekday(iso)]}, ${MONTHS_LONG[m - 1]} ${d}, ${y}`;
}

export function deadlineDateParts(iso: string): { month: string; day: number; weekday: string; weekdayLong: string } {
  const { m, d } = parts(iso);
  return {
    month: MONTHS_SHORT[m - 1],
    day: d,
    weekday: WEEKDAYS_SHORT[weekday(iso)],
    weekdayLong: WEEKDAYS_LONG[weekday(iso)],
  };
}

/** Next due date for a deadline definition on or after `todayIso` (Manila). */
export function nextOccurrence(def: TaxDeadlineDef, todayIso: string): TaxDeadlineOccurrence {
  const { y, m } = parts(todayIso);

  let year = y;
  let month = def.month ?? m;

  if (!def.month) {
    // Monthly: this month's date if still ahead, otherwise next month.
    const thisMonth = isoDate(year, month, def.day);
    if (rollForwardToWeekday(thisMonth) < todayIso) {
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }

  let statutoryDate = isoDate(year, month, def.day);
  let dueDate = rollForwardToWeekday(statutoryDate);

  if (def.month && dueDate < todayIso) {
    year += 1;
    statutoryDate = isoDate(year, month, def.day);
    dueDate = rollForwardToWeekday(statutoryDate);
  }

  const daysUntil = Math.round((utcMs(dueDate) - utcMs(todayIso)) / MS_DAY);

  return {
    ...def,
    statutoryDate,
    dueDate,
    adjusted: dueDate !== statutoryDate,
    daysUntil,
  };
}

/** Next occurrence of every deadline, sorted by due date (soonest first). */
export function upcomingDeadlines(todayIso: string): TaxDeadlineOccurrence[] {
  return TAX_DEADLINES.map((def) => nextOccurrence(def, todayIso)).sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    return a.form.localeCompare(b.form);
  });
}

/** Human label for the countdown. */
export function countdownLabel(daysUntil: number): string {
  if (daysUntil <= 0) return "Due today";
  if (daysUntil === 1) return "Due tomorrow";
  return `In ${daysUntil} days`;
}
