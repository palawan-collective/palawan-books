/**
 * BIR form preparation validation (ported from uriahg17/buwiz-forms, MIT:
 * `crates/bir-core/src/validation.rs` and `rules/forms/.../validations.json`).
 *
 * These are preparation checks for bookkeeping data. SUSIBooks does not file
 * BIR returns or issue official eBIRForms documents.
 */
import validationData from "@/rules/bir/form-validation.json";
import rdoList from "@/rules/bir/rdo.json";
import { canonicalFormCode } from "./bir-calendar";

export const OFFICIAL_MIN_FORM_YEAR = 2018;
export const OFFICIAL_OLD_VERSION_MESSAGE = "Please file using the old version of the form.";
export const OFFICIAL_INVALID_RDO_MESSAGE = "Please enter a valid RDO Code on Item 7.";
export const OFFICIAL_INVALID_TIN_MESSAGE = "You have entered an incorrect TIN";

export const BIR_VALIDATION_DATA = validationData as unknown as {
  schemaVersion: string;
  status: "confirmed" | "unconfirmed";
  statusNote: string;
  shared: Array<{
    id: string;
    phase: string;
    rule: string;
    exactMessage: string | null;
    sourceRef: string;
    confidence: string;
  }>;
  forms: Record<
    string,
    {
      formId: string | null;
      revision: string | null;
      ruleCount: number;
      firstErrorBehavior?: string;
      checks: Array<{
        id: string;
        phase: string;
        required?: string[];
        exactMessage?: string;
        [key: string]: unknown;
      }>;
      note?: string;
      status?: string;
      sourceRef?: string;
    }
  >;
};

const RDO_CODES = new Set((rdoList as Array<{ code: string }>).map((r) => r.code.trim()));

export function isOfficialRdo(code: string): boolean {
  return RDO_CODES.has(code.trim());
}

function digitalRoot(n: number): number {
  let v = n;
  while (v >= 10) {
    let sum = 0;
    while (v > 0) {
      sum += v % 10;
      v = Math.floor(v / 10);
    }
    v = sum;
  }
  return v;
}

/** chkt.exe's check digit over the first eight TIN digits. */
export function officialTinCheckDigit(firstEight: number[]): number {
  const total = firstEight.reduce((sum, digit, index) => {
    const offset = 8 - index;
    const weight = 256 >> index;
    return sum + digitalRoot(((digit + offset) % 10) * weight);
  }, 0);
  return (10 - (total % 10)) % 10;
}

/**
 * Port of the official `getTinChkCode` (buwiz validation.rs, verified against
 * chkt.exe on 3,000+ TINs): 0 = valid, 1 = bad check digit / dummy TIN,
 * 2 = not exactly 9 digits. Blank returns 0 like the official helper.
 */
export function officialTinCheckCode(firstNine: string): 0 | 1 | 2 {
  const tin = firstNine.trim();
  if (tin === "") return 0;
  if (tin.length !== 9 || !/^\d{9}$/.test(tin)) return 2;
  if (tin === "999999999" || tin === "222222222" || tin === "000000000") return 1;
  const digits = [...tin].map(Number);
  const expected = officialTinCheckDigit(digits.slice(0, 8));
  const actual = digits[8];
  if (expected === actual) return 0;
  const number = Number(tin);
  if (digits[0] === 9 && number >= 900000005 && number <= 905180008) {
    return (actual + 9) % 10 === expected ? 0 : 1;
  }
  return 1;
}

/** Strict 14-digit TIN (3-3-3-5) with official check digit on the first nine. */
export function validateTin14(tin: string): boolean {
  const digits = tin.trim();
  return (
    /^\d{14}$/.test(digits) && officialTinCheckCode(digits.slice(0, 9)) === 0
  );
}

export function validateZip(zip: string): boolean {
  return /^\d{4}$/.test(zip.trim());
}

export function validateEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
}

export function validatePhPhone(phone: string): boolean {
  const compact = phone.trim().replace(/[^\d+]/g, "");
  const mobile = /^(09\d{9}|\+639\d{9}|639\d{9})$/;
  const landline =
    /^((02|\+632|632)?\d{8}|0[3-8]\d{1,2}\d{7}|\+63[3-8]\d{1,2}\d{7}|63[3-8]\d{1,2}\d{7})$/;
  return mobile.test(compact) || landline.test(compact);
}

export interface ValidationError {
  field: string;
  message: string;
  sourceRef: string;
}

export interface BirPreparationInput {
  tin?: string;
  rdoCode?: string;
  taxpayerName?: string;
  address?: string;
  zip?: string;
  phone?: string;
  email?: string;
  returnYear?: number;
  returnMonth?: number;
  returnQuarter?: number;
  returnPeriodEnd?: string;
  amendedReturn?: boolean;
  withholdingAgentName?: string;
  scheduleRows?: Array<{ monthYear?: string; date?: string }>;
  [key: string]: unknown;
}

const FORMS_BY_CANONICAL = Object.fromEntries(
  Object.entries(BIR_VALIDATION_DATA.forms).map(([key, spec]) => [
    canonicalFormCode(key),
    spec,
  ])
);

export function getFormSpec(formCodeInput: string) {
  return FORMS_BY_CANONICAL[canonicalFormCode(formCodeInput)] ?? null;
}

/**
 * Validate preparation data for one of the seven forms. Checks run in the
 * official order and stop at the first failure, matching eBIRForms behavior.
 */
export function validateBirPreparation(
  formCodeInput: string,
  input: BirPreparationInput,
  todayIso: string = new Date().toISOString().slice(0, 10)
): { valid: boolean; errors: ValidationError[]; formSpec: ReturnType<typeof getFormSpec> } {
  const code = canonicalFormCode(formCodeInput);
  const spec = getFormSpec(code);
  const errors: ValidationError[] = [];
  const fail = (field: string, message: string, sourceRef: string) => {
    errors.push({ field, message, sourceRef });
    return { valid: false, errors, formSpec: spec };
  };

  if (!spec) {
    return fail("formCode", `No validation rules on file for form ${code}.`, "rules/bir/form-validation.json");
  }
  if (code === "2307") {
    // Certificate issued to payees, not an eBIRForms return.
    return { valid: errors.length === 0, errors, formSpec: spec };
  }

  // Shared rules (in eBIRForms order).
  if (input.returnYear !== undefined) {
    if (input.returnYear < OFFICIAL_MIN_FORM_YEAR) {
      return fail("returnYear", OFFICIAL_OLD_VERSION_MESSAGE, "crates/bir-core/src/validation.rs::OFFICIAL_MIN_FORM_YEAR");
    }
    if (input.returnYear > Number(todayIso.slice(0, 4))) {
      return fail("returnYear", "Invalid year. Year should not be later than the current year.", "rules/forms/1601c-v2018/validations.json");
    }
  }
  if (input.returnMonth !== undefined) {
    if (input.returnMonth < 1 || input.returnMonth > 12) {
      return fail("returnMonth", "Please enter a valid month on Item 1.", "rules/forms/1601c-v2018/validations.json");
    }
    if (
      input.returnYear === Number(todayIso.slice(0, 4)) &&
      input.returnMonth > Number(todayIso.slice(5, 7))
    ) {
      return fail("returnMonth", "Invalid month. Month should not be later than the current month.", "rules/forms/1601c-v2018/validations.json");
    }
  }
  if (input.returnPeriodEnd && input.returnPeriodEnd > todayIso) {
    return fail("returnPeriodEnd", "Should not accept advance filing.", "rules/forms/2550q-v2024/validations.json");
  }

  if (!input.tin || !/^\d{14}$/.test(input.tin.trim())) {
    return fail("tin", "TIN must be 14 digits (3-3-3-5) including branch code.", "crates/bir-core/src/validation.rs::validate_tin_14");
  }
  if (officialTinCheckCode(input.tin.trim().slice(0, 9)) !== 0) {
    return fail("tin", OFFICIAL_INVALID_TIN_MESSAGE, "crates/bir-core/src/validation.rs::official_tin_check_code");
  }
  if (!input.rdoCode || !isOfficialRdo(input.rdoCode)) {
    return fail("rdoCode", OFFICIAL_INVALID_RDO_MESSAGE, "crates/bir-core/src/validation.rs::rdo_code_is_official_option");
  }
  if (input.zip !== undefined && !validateZip(input.zip)) {
    return fail("zip", "Please enter a valid Taxpayer's ZIP Code.", "crates/bir-core/src/validation.rs::validate_zip");
  }
  if (input.email !== undefined && !validateEmail(input.email)) {
    return fail("email", "Please enter a valid Taxpayer's Email Address.", "crates/bir-core/src/validation.rs::validate_email");
  }
  if (input.phone !== undefined && !validatePhPhone(input.phone)) {
    return fail("phone", "Please enter a valid Taxpayer's Contact Number.", "crates/bir-core/src/validation.rs::validate_ph_phone");
  }

  // Form-specific required fields from the ported rule set.
  const fields: Record<string, unknown> = {
    ...input,
    year: input.returnYear ?? input.year,
    month: input.returnMonth ?? input.month,
    quarter: input.returnQuarter ?? input.quarter,
  };
  for (const check of spec.checks) {
    if (!check.required) continue;
    for (const field of check.required) {
      const value = fields[field];
      if (value === undefined || value === null || String(value).trim() === "") {
        return fail(
          field,
          check.exactMessage ?? `${field} is required`,
          spec.sourceRef ?? "rules/bir/form-validation.json"
        );
      }
    }
  }

  // 1601-C Schedule I date formats and no-future rule.
  if (code === "1601C" && input.scheduleRows) {
    for (const [i, row] of input.scheduleRows.entries()) {
      if (row.monthYear !== undefined) {
        if (!/^(0[1-9]|1[0-2])\/\d{4}$/.test(row.monthYear)) {
          return fail(
            `scheduleRows[${i}].monthYear`,
            `Invalid date entry on Section A, column 1 Record ${i + 1}.Format is mm/yyyy`,
            "rules/forms/1601c-v2018/validations.json"
          );
        }
        const [m, y] = row.monthYear.split("/").map(Number);
        if (y > Number(todayIso.slice(0, 4)) || (y === Number(todayIso.slice(0, 4)) && m > Number(todayIso.slice(5, 7)))) {
          return fail(
            `scheduleRows[${i}].monthYear`,
            "This date cannot be a future date.",
            "rules/forms/1601c-v2018/validations.json"
          );
        }
      }
      if (row.date !== undefined && !/^(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])\/\d{4}$/.test(row.date)) {
        return fail(
          `scheduleRows[${i}].date`,
          `Invalid date entry on Section A, column 2 Record ${i + 1}.Format is mm/dd/yyyy.`,
          "rules/forms/1601c-v2018/validations.json"
        );
      }
    }
  }

  return { valid: true, errors, formSpec: spec };
}
