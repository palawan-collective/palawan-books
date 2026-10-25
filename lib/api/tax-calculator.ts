import { db } from "@/lib/db";
import { taxRate } from "@/lib/db/schema";
import { inArray } from "drizzle-orm";

/**
 * Preload tax rates by their IDs.
 * Returns a map of taxRateId -> rate in basis points (1000 = 10%).
 */
export async function preloadTaxRates(
  taxRateIds: string[]
): Promise<Map<string, number>> {
  const uniqueIds = [...new Set(taxRateIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();

  const rates = await db
    .select({ id: taxRate.id, rate: taxRate.rate })
    .from(taxRate)
    .where(inArray(taxRate.id, uniqueIds));

  return new Map(rates.map((r) => [r.id, r.rate]));
}

/**
 * Calculate tax amount from a pre-tax amount and a rate in basis points.
 * E.g. calcTax(10000, 1000) = 1000 (10% of $100.00 = $10.00)
 */
export function calcTax(amount: number, rate: number): number {
  return Math.round((amount * rate) / 10000);
}

/**
 * Split a tax-INCLUSIVE gross amount into its net and tax parts, in integer
 * minor units.
 *
 * `tax = round(gross * rate / (10000 + rate))`, then `net = gross - tax`. Net is
 * the residual, not an independently rounded figure: that is what guarantees
 * `net + tax === gross` to the cent, so a tax-inclusive invoice can never be a
 * centavo out and the journal entry always balances. ₱2,500.00 at 12% gives
 * tax 26,786 and net 223,214 (₱267.86 and ₱2,232.14).
 *
 * This is the same arithmetic as `splitGrossTax()` in
 * lib/api/journal-automation.ts, which additionally allocates a recoverable
 * share for purchases. Kept separate on purpose: that module is ledger posting
 * code and this one is document pricing, and a test asserts the two agree.
 */
export function calcTaxInclusive(
  gross: number,
  rate: number
): { net: number; tax: number } {
  if (rate <= 0) return { net: gross, tax: 0 };
  const tax = Math.round((gross * rate) / (10000 + rate));
  return { net: gross - tax, tax };
}

/**
 * Turn the amount a user typed on a document line into the stored net amount
 * and tax, honouring the document's tax-inclusive setting.
 *
 * `entered` is net of any line discount, in minor units, and is the figure the
 * user sees: the gross price when inclusive, the pre-tax price when not.
 */
export function computeLineAmounts(
  entered: number,
  rate: number,
  isTaxInclusive: boolean
): { amount: number; taxAmount: number } {
  if (isTaxInclusive) {
    const { net, tax } = calcTaxInclusive(entered, rate);
    return { amount: net, taxAmount: tax };
  }
  return { amount: entered, taxAmount: calcTax(entered, rate) };
}
