/**
 * PH payroll rule-pack types.
 *
 * Money is integer centavos. Rates are basis points (10000 = 100%).
 * Ported from Xyjor/Wagecraft (MIT, Copyright (c) 2026 Plue Truslow).
 */
export type PayBasis = "monthly" | "daily";
export type Cutoff = 1 | 2 | "full";
export type TaxFrequency = "SEMI_MONTHLY" | "MONTHLY";
export type DayType =
  | "ordinary"
  | "restDay"
  | "special"
  | "specialRestDay"
  | "regular"
  | "regularRestDay"
  | "doubleRegular"
  | "doubleRegularRestDay";
export type DayStatus = "worked" | "absent" | "paidLeave" | "unpaidLeave" | "off";
export type DeductionKind = "loan" | "other";
export type DayTypeCode =
  | "ORDINARY"
  | "REST_DAY"
  | "SPECIAL"
  | "SPECIAL_REST_DAY"
  | "REGULAR"
  | "REGULAR_REST_DAY"
  | "DOUBLE_REGULAR"
  | "DOUBLE_REGULAR_REST_DAY";

export interface RulePack {
  schemaVersion: string;
  code: string;
  name: string;
  effectiveFrom: string; // ISO yyyy-mm-dd
  effectiveTo: string | null;
  currency: "PHP";
  moneyUnit: "integer centavos";
  status: "confirmed" | "unconfirmed";
  statusNote: string;
  provenance: Array<{
    repo: string;
    license: string;
    copyright: string;
    paths: string[];
  }>;
  confirmation: Record<string, "confirmed-by-source" | "unconfirmed">;
  sources?: Array<{
    agency: string;
    reference: string;
    url?: string;
    confirms: string;
  }>;
  settings: {
    factorFiveDay: number;
    factorSixDay: number;
    nightDiffBp: number;
    sssEmployeeBp: number;
    sssEmployerBp: number;
    philhealth: { rateBp: number; floorCents: number; ceilingCents: number };
    pagibig: {
      lowPayLimitCents: number;
      lowRateBp: number;
      employeeBp: number;
      employerBp: number;
      maxBaseCents: number;
    };
    thirteenthMonthAndDeMinimisExemptCapCents: number;
  };
  sssBrackets: Array<{
    rangeFromCents: number;
    rangeToCents: number | null;
    baseCents: number; // Monthly Salary Credit
    eeCents: number;
    erCents: number;
    ecCents: number;
  }>;
  taxBrackets: {
    SEMI_MONTHLY: TaxBracket[];
    MONTHLY: TaxBracket[];
  };
  premiumRates: Array<{
    dayType: DayTypeCode;
    workBp: number;
    otBp: number;
    nightDiffBp: number;
  }>;
}

export interface TaxBracket {
  overCents: number;
  notOverCents: number | null;
  baseTaxCents: number;
  rateBp: number;
}

export interface DayRecord {
  date: string; // ISO yyyy-mm-dd
  dayType: DayType;
  scheduled: boolean;
  status: DayStatus;
  lateMinutes: number;
  undertimeMinutes: number;
  workedMinutes: number;
  nightMinutes: number;
}

export interface OvertimeBlock {
  dayType: DayType;
  minutes: number;
  nightMinutes: number;
}

export interface Allowance {
  label: string;
  amountCents: number;
  taxable: boolean;
}

export interface Deduction {
  kind: DeductionKind;
  label: string;
  amountCents: number;
}

export interface PayslipInput {
  basis: PayBasis;
  rateCents: number;
  daysPerWeek: 5 | 6;
  days: DayRecord[];
  statusBeforePeriod?: DayStatus | null;
  overtime: OvertimeBlock[];
  allowances: Allowance[];
  cutoff: Cutoff;
  /** Withholding table frequency; defaults to SEMI_MONTHLY for historical golden cases. */
  frequency?: TaxFrequency;
  minimumWageEarner: boolean;
  /** Taken in order after contributions and tax; unpaid amounts carry over. */
  deductions: Deduction[];
  minimumNetCents: number;
  /** Non-taxable 13th month / de minimis benefit in centavos (see rules/unconfirmed-rates.md). */
  thirteenthMonthAndDeMinimisCents?: number;
  /** Attendance-gathering warnings (e.g. missing time-out) to show on the payslip and register. */
  warnings?: string[];
}

export interface PayslipLine {
  code: string;
  label: string;
  quantity: number;
  amountCents: number; // negative for deductions
  taxable: boolean;
}

export interface UnpaidDeduction {
  index: number;
  amountCents: number;
}

export interface PayslipResult {
  packCode: string;
  packStatus: "confirmed" | "unconfirmed";
  lines: PayslipLine[];
  employer: PayslipLine[];
  grossCents: number;
  statutoryEeCents: number;
  employerStatutoryCents: number;
  taxableCents: number;
  withholdingTaxCents: number;
  deductionsCents: number;
  netCents: number;
  unpaid: UnpaidDeduction[];
  warnings: string[];
}

export interface RegisterRow {
  employeeNo: string;
  employeeName: string;
  grossCents: number;
  sssCents: number;
  philhealthCents: number;
  pagibigCents: number;
  taxCents: number;
  otherDeductionsCents: number;
  netCents: number;
  warnings: string[];
}

export interface RegisterReport {
  periodStart: string;
  periodEnd: string;
  rows: RegisterRow[];
  totals: RegisterRow;
  registerWarnings: string[];
}
