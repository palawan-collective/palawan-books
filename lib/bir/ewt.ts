/**
 * Expanded Withholding Tax (EWT) — the 2% a VAT-registered corporate client
 * deducts from a service invoice and remits to the BIR on the seller's behalf
 * (BIR Form 2307, "Certificate of Creditable Tax Withheld at Source").
 *
 * ─── The one rule that gets this wrong ────────────────────────────────────────
 * EWT is computed on the NET amount of the sale — the subtotal before VAT — not
 * on the VAT-inclusive gross the client sees. On a ₱1,000 service with ₱120 of
 * VAT the client withholds ₱20.00 (2% × ₱1,000), NOT ₱22.40 (2% × ₱1,120).
 * Withholding on the gross over-withholds: the seller could never credit the
 * difference because the 2307 only covers tax on the net.
 *
 * The withheld amount is not a discount and not an expense. It is money the
 * government already holds on the seller's account, so it becomes an asset
 * (1260 – Creditable Withholding Tax Receivable) that is later credited against
 * income tax due.
 *
 * All amounts are integer cents (centavos), like every other money column.
 */

/** 2% expressed in basis points (200 = 2.00%). */
export const EWT_RATE_BASIS_POINTS = 200;

/**
 * EWT on a NET (pre-VAT) amount, rounded to the nearest centavo.
 *
 * Callers must pass the net/subtotal — never the VAT-inclusive total. See the
 * file header for why.
 */
export function computeEwt(
  netAmount: number,
  rateBasisPoints: number = EWT_RATE_BASIS_POINTS
): number {
  if (!Number.isFinite(netAmount) || netAmount <= 0) return 0;
  if (!Number.isFinite(rateBasisPoints) || rateBasisPoints <= 0) return 0;
  return Math.round((netAmount * rateBasisPoints) / 10000);
}

export interface EwtTotals {
  /** Net of VAT. Also the EWT base. */
  subtotal: number;
  /** VAT (output tax) charged on the sale. */
  taxTotal: number;
  /** subtotal + taxTotal — the face value of the invoice. */
  total: number;
  /** 2% of `subtotal`, or 0 when EWT was not requested. */
  ewtAmount: number;
  /** What the client actually remits: total − ewtAmount. */
  amountDue: number;
}

/**
 * Full invoice totals with optional EWT withholding.
 *
 * `amountDue` (the receivable) is reduced by the withheld amount because that
 * money never arrives from the client — it arrives from the BIR as a tax
 * credit.
 */
export function invoiceTotalsWithEwt(input: {
  subtotal: number;
  taxTotal: number;
  isEwtWithheld?: boolean;
  rateBasisPoints?: number;
}): EwtTotals {
  const { subtotal, taxTotal } = input;
  const total = subtotal + taxTotal;
  const ewtAmount = input.isEwtWithheld
    ? computeEwt(subtotal, input.rateBasisPoints ?? EWT_RATE_BASIS_POINTS)
    : 0;
  return {
    subtotal,
    taxTotal,
    total,
    ewtAmount,
    amountDue: total - ewtAmount,
  };
}
