/**
 * Dated payroll rule packs (ADR-005 of Xyjor/Wagecraft, MIT).
 *
 * A payroll period records the pack code it was computed with. Rates are data,
 * never hardcoded in the engine; a new agency issuance ships a new dated pack.
 * Packs marked `unconfirmed` must not be used for live payroll until reviewed.
 */
import ph2026 from "@/rules/payroll/ph-2026.json";
import type { DayType, DayTypeCode, RulePack, TaxBracket } from "./types";

export const PACKS: Record<string, RulePack> = {
  "PH-2026": ph2026 as RulePack,
};

export const DEFAULT_PACK_CODE = "PH-2026";
export const DEFAULT_PACK: RulePack = PACKS[DEFAULT_PACK_CODE];

export function getRulePack(code: string): RulePack {
  const pack = PACKS[code];
  if (!pack) throw new Error(`Unknown payroll rule pack: ${code}`);
  return pack;
}

/** Pick the active pack whose effective window covers an ISO date. */
export function rulePackForDate(isoDate: string): RulePack | undefined {
  const candidates = Object.values(PACKS)
    .filter(
      (p) =>
        p.effectiveFrom <= isoDate && (p.effectiveTo === null || isoDate <= p.effectiveTo)
    )
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return candidates.at(-1);
}

/** Throw if an unconfirmed pack is used for a live posting. */
export function assertConfirmedPack(pack: RulePack): void {
  if (pack.status !== "confirmed") {
    throw new Error(
      `Rule pack ${pack.code} is unconfirmed: ${pack.statusNote} Confirm the rates in rules/unconfirmed-rates.md before live payroll.`
    );
  }
}

export function factorForDays(pack: RulePack, daysPerWeek: 5 | 6): number {
  return daysPerWeek >= 6 ? pack.settings.factorSixDay : pack.settings.factorFiveDay;
}

const UPPER_DAY_TYPES: Record<DayType, DayTypeCode> = {
  ordinary: "ORDINARY",
  restDay: "REST_DAY",
  special: "SPECIAL",
  specialRestDay: "SPECIAL_REST_DAY",
  regular: "REGULAR",
  regularRestDay: "REGULAR_REST_DAY",
  doubleRegular: "DOUBLE_REGULAR",
  doubleRegularRestDay: "DOUBLE_REGULAR_REST_DAY",
};

export function premiumFor(pack: RulePack, dayType: DayType) {
  const key = UPPER_DAY_TYPES[dayType];
  const found = pack.premiumRates.find((p) => p.dayType === key);
  if (!found) throw new Error(`Rule pack ${pack.code} has no premium for ${dayType}`);
  return found;
}

export function sssBracketFor(pack: RulePack, monthlyBaseCents: number) {
  const found = [...pack.sssBrackets]
    .reverse()
    .find(
      (b) =>
        monthlyBaseCents >= b.rangeFromCents &&
        (b.rangeToCents === null || monthlyBaseCents <= b.rangeToCents)
    );
  if (!found) throw new Error(`No SSS bracket for base ${monthlyBaseCents} cents`);
  return found;
}

/** Progressive withholding: base tax + rate on the excess over `overCents`. */
export function withholdingFromBrackets(
  taxableCents: number,
  brackets: TaxBracket[]
): number {
  if (taxableCents <= 0) return 0;
  const sorted = [...brackets].sort((a, b) => a.overCents - b.overCents);
  const bracket = [...sorted].reverse().find((b) => taxableCents > b.overCents);
  if (!bracket) return 0;
  const excess = taxableCents - bracket.overCents;
  // (excess * rateBp) rounded half away from zero, plus base tax (integer cents).
  const sign = excess < 0 ? BigInt(-1) : BigInt(1);
  const abs = excess < 0 ? -BigInt(excess) : BigInt(excess);
  const taxOnExcess = Number(
    sign *
      ((BigInt(2) * abs * BigInt(bracket.rateBp) + BigInt(10000)) /
        BigInt(20000))
  );
  return bracket.baseTaxCents + taxOnExcess;
}
