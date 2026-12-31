/**
 * Payslip register totals and warnings (ported from Xyjor/Wagecraft, MIT:
 * `src-tauri/src/services/reports.rs::register_report` and
 * `src-tauri/src/domain/payroll_period.rs::RegisterReport`).
 *
 * Deductions are positive amounts; each column is summed into a Total row and
 * every payslip warning is surfaced on the register before posting.
 */
import type { PayslipLine, PayslipResult, RegisterReport, RegisterRow } from "./types";

export interface RegisterPayslip {
  employeeNo: string;
  employeeName: string;
  result: PayslipResult;
}

function sumLine(result: PayslipResult, code: string): number {
  return -result.lines
    .filter((l) => l.code === code)
    .reduce((sum, l) => sum + l.amountCents, 0);
}

export function buildRegisterReport(
  periodStart: string,
  periodEnd: string,
  payslips: RegisterPayslip[],
  skipped: Array<{ employeeNo: string; employeeName: string; reason: string }> = []
): RegisterReport {
  const rows: RegisterRow[] = payslips.map(({ employeeNo, employeeName, result }) => {
    const sssCents = sumLine(result, "SSS");
    const philhealthCents = sumLine(result, "PHILHEALTH");
    const pagibigCents = sumLine(result, "PAGIBIG");
    const taxCents = sumLine(result, "TAX");
    const otherDeductionsCents = ["LOAN", "DEDUCTION"].reduce(
      (sum, code) => sum + sumLine(result, code),
      0
    );
    return {
      employeeNo,
      employeeName,
      grossCents: result.grossCents,
      sssCents,
      philhealthCents,
      pagibigCents,
      taxCents,
      otherDeductionsCents,
      netCents: result.netCents,
      warnings: [...result.warnings],
    };
  });

  const totals: RegisterRow = {
    employeeNo: "",
    employeeName: "Total",
    grossCents: 0,
    sssCents: 0,
    philhealthCents: 0,
    pagibigCents: 0,
    taxCents: 0,
    otherDeductionsCents: 0,
    netCents: 0,
    warnings: [],
  };
  for (const r of rows) {
    totals.grossCents += r.grossCents;
    totals.sssCents += r.sssCents;
    totals.philhealthCents += r.philhealthCents;
    totals.pagibigCents += r.pagibigCents;
    totals.taxCents += r.taxCents;
    totals.otherDeductionsCents += r.otherDeductionsCents;
    totals.netCents += r.netCents;
  }

  const registerWarnings: string[] = [];
  if (rows.length === 0) {
    registerWarnings.push("This period has no payslips yet. Compute the payroll first.");
  }
  for (const p of payslips) {
    if (p.result.packStatus !== "confirmed") {
      registerWarnings.push(
        `${p.employeeName}: computed with unconfirmed rule pack ${p.result.packCode}; verify rates before posting.`
      );
    }
    const balance =
      p.result.grossCents -
      p.result.statutoryEeCents -
      p.result.withholdingTaxCents -
      p.result.deductionsCents;
    if (balance !== p.result.netCents) {
      registerWarnings.push(
        `${p.employeeName}: payslip does not add up (expected net ${balance}, got ${p.result.netCents}).`
      );
    }
    for (const warning of p.result.warnings) {
      registerWarnings.push(`${p.employeeName} (${p.employeeNo}): ${warning}`);
    }
  }
  for (const s of skipped) {
    registerWarnings.push(`Skipped ${s.employeeName} (${s.employeeNo}): ${s.reason}`);
  }

  return { periodStart, periodEnd, rows, totals, registerWarnings };
}

/**
 * Reconstruct the register-relevant fields of a PayslipResult from persisted
 * payslip + breakdown rows, so the register can be rebuilt for any posted run.
 */
export function payslipResultFromBreakdown(params: {
  grossCents: number;
  taxCents: number;
  netCents: number;
  breakdown: Array<{
    name?: string;
    taxKind?: string;
    amount: number;
    category?: string;
    code?: string;
  }>;
  packCode?: string;
  status?: "confirmed" | "unconfirmed";
  warnings?: string[];
}): PayslipResult {
  const NAME_CODES: Record<string, string> = {
    SSS: "SSS",
    PhilHealth: "PHILHEALTH",
    "Pag-IBIG": "PAGIBIG",
  };
  const TAX_KIND_CODES: Record<string, string> = {
    ph_sss: "SSS",
    ph_philhealth: "PHILHEALTH",
    ph_pagibig: "PAGIBIG",
    ph_compensation_tax: "TAX",
    employer_sss: "SSS",
    employer_philhealth: "PHILHEALTH",
    employer_pagibig: "PAGIBIG",
    income_tax: "TAX",
  };
  const codeFor = (b: {
    name?: string;
    taxKind?: string;
    category?: string;
    code?: string;
  }): string =>
    b.code ??
    TAX_KIND_CODES[b.taxKind ?? ""] ??
    (b.category === "tax"
      ? "TAX"
      : b.category === "post_tax"
        ? "DEDUCTION"
        : (NAME_CODES[b.name ?? ""] ?? b.name ?? b.taxKind ?? "OTHER"));
  const lines: PayslipLine[] = params.breakdown.map((b) => ({
    code: codeFor(b),
    label: b.name ?? b.taxKind ?? codeFor(b),
    quantity: 1,
    amountCents: -Math.abs(b.amount),
    taxable: false,
  }));
  const statutoryEeCents = lines
    .filter((l) => ["SSS", "PHILHEALTH", "PAGIBIG"].includes(l.code))
    .reduce((s, l) => s - l.amountCents, 0);
  const deductionsCents = params.grossCents - statutoryEeCents - params.taxCents - params.netCents;
  return {
    packCode: params.packCode ?? "PH-2026",
    packStatus: params.status ?? "confirmed",
    lines,
    employer: [],
    grossCents: params.grossCents,
    statutoryEeCents,
    employerStatutoryCents: 0,
    taxableCents: params.grossCents - statutoryEeCents,
    withholdingTaxCents: params.taxCents,
    deductionsCents,
    netCents: params.netCents,
    unpaid: [],
    warnings: params.warnings ?? [],
  };
}

/** CSV export for the register (same column order as Wagecraft's register CSV). */
export const REGISTER_CSV_HEADERS = [
  "Employee No",
  "Employee Name",
  "Gross",
  "SSS",
  "PhilHealth",
  "Pag-IBIG",
  "Withholding Tax",
  "Other Deductions",
  "Net Pay",
];

function peso(cents: number): string {
  return (cents / 100).toFixed(2);
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function registerToCsv(report: RegisterReport): string {
  const row = (r: RegisterRow) =>
    [
      r.employeeNo,
      r.employeeName,
      peso(r.grossCents),
      peso(r.sssCents),
      peso(r.philhealthCents),
      peso(r.pagibigCents),
      peso(r.taxCents),
      peso(r.otherDeductionsCents),
      peso(r.netCents),
    ]
      .map(csvCell)
      .join(",");
  return [REGISTER_CSV_HEADERS.join(","), ...report.rows.map(row), row(report.totals)].join(
    "\r\n"
  );
}
