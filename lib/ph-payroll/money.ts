/**
 * Exact integer-centavos math for PH payroll (ADR-004 of Xyjor/Wagecraft, MIT).
 *
 * Rates stay at full precision as a rational over a common denominator and each
 * payslip line is rounded once, half away from zero, to the centavo. No float
 * enters a payroll calculation.
 */

/** Round n/d to the nearest integer centavo, half away from zero. */
export function roundRationalHalfAway(n: bigint, d: bigint): number {
  const ZERO = BigInt(0);
  const TWO = BigInt(2);
  if (d <= ZERO) throw new Error("Denominator must be positive");
  const negative = n < ZERO;
  const abs = negative ? -n : n;
  const rounded = (TWO * abs + d) / (TWO * d);
  const result = negative ? -rounded : rounded;
  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error("Centavo amount exceeds safe integer range");
  }
  return Number(result);
}

/** Apply basis points to an integer centavo amount, half away from zero. */
export function roundBp(cents: number, bp: number): number {
  if (!Number.isSafeInteger(cents) || !Number.isSafeInteger(bp)) {
    throw new Error("Amounts and basis points must be safe integers");
  }
  return roundRationalHalfAway(BigInt(cents) * BigInt(bp), BigInt(10000));
}

/** Parse a peso string ("1,149.43" or "-71.84") to integer centavos without float drift. */
export function parsePesoCents(input: string): number {
  const cleaned = input.trim().replace(/[₱,\s]/g, "");
  const match = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) throw new Error(`Invalid peso amount: ${input}`);
  const sign = match[1] === "-" ? BigInt(-1) : BigInt(1);
  const whole = BigInt(match[2]);
  const fraction = (match[3] ?? "").padEnd(2, "0");
  const result = sign * (whole * BigInt(100) + BigInt(fraction));
  return Number(result);
}

/** Format integer centavos as pesos with two decimals ("-1,149.43"). */
export function formatPeso(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const body = `${whole.toLocaleString("en-PH")}.${String(frac).padStart(2, "0")}`;
  return negative ? `-${body}` : body;
}

/**
 * First cutoff takes half rounded toward zero; second takes the remainder.
 * `full` takes the whole monthly amount (for monthly-paid payroll runs).
 */
export function splitCutoff(amountCents: number, cutoff: 1 | 2 | "full"): number {
  if (cutoff === "full") return amountCents;
  const first = Math.trunc(amountCents / 2);
  return cutoff === 1 ? first : amountCents - first;
}

/**
 * Common denominator for exact rational payroll lines.
 *
 * Monthly basis: daily = rateCents * 12 / factor, hourly = daily / 8,
 *                perMin = rateCents * 12 / (factor * 8 * 60)
 * Daily basis:   daily = rateCents,          hourly = daily / 8,
 *                perMin = rateCents / (8 * 60)
 *
 * A time-based line is perMin * minutes * bp / 10000. Every such line shares
 * D = factor * 8 * 60 * 10000 as its denominator, so amounts can be
 * accumulated as exact BigInt numerators and rounded once per line.
 * `multiplier` is 12 for monthly-paid employees and `factor` for daily-paid.
 */
export function commonDenominator(factor: number): bigint {
  return BigInt(factor) * BigInt(8) * BigInt(60) * BigInt(10000);
}

/** Unrounded time-based line numerator over commonDenominator(factor). */
export function timeLineNumerator(
  rateCents: number,
  minutes: number,
  bp: number,
  multiplier: number
): bigint {
  return BigInt(rateCents) * BigInt(multiplier) * BigInt(minutes) * BigInt(bp);
}

/** Convert an exact numerator over D into a rounded centavo line. */
export function roundLineNumerator(numerator: bigint, denominator: bigint): number {
  return roundRationalHalfAway(numerator, denominator);
}
