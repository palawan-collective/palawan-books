/**
 * EWT (Expanded Withholding Tax) arithmetic — the 2% a BIR-registered client
 * withholds on a service invoice and certificates with Form 2307.
 *
 * The rule under test, and the one that is easy to get wrong: the 2% comes off
 * the NET amount (subtotal, before VAT), NOT off the VAT-inclusive gross.
 *
 * Worked example used throughout (all values in centavos):
 *   net         100000  (PHP 1,000.00)
 *   VAT 12%      12000  (PHP   120.00)
 *   gross       112000  (PHP 1,120.00)
 *   EWT 2%       2000   (PHP    20.00)  <- 2% of 100000, not of 112000
 *   amount due 110000   (PHP 1,100.00)  <- what the client actually remits
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeEwt,
  invoiceTotalsWithEwt,
  EWT_RATE_BASIS_POINTS,
} from "../../lib/bir/ewt";

const NET = 100_000; // PHP 1,000.00
const VAT = 12_000; // PHP   120.00
const GROSS = NET + VAT; // PHP 1,120.00

test("EWT is 2% of the NET subtotal, not of the VAT-inclusive gross", () => {
  const totals = invoiceTotalsWithEwt({
    subtotal: NET,
    taxTotal: VAT,
    isEwtWithheld: true,
  });

  assert.equal(totals.total, GROSS, "invoice face value stays net + VAT");
  assert.equal(
    totals.ewtAmount,
    2_000,
    "2% of PHP 1,000.00 net is PHP 20.00"
  );
  assert.notEqual(
    totals.ewtAmount,
    2_240,
    "PHP 22.40 would be 2% of the VAT-inclusive PHP 1,120.00 - the wrong base"
  );
  assert.equal(
    totals.amountDue,
    110_000,
    "client pays the gross less the withheld 2% (PHP 1,100.00)"
  );

  // Same assertion spelled out arithmetically, so a future refactor of the
  // helper cannot quietly switch the base to `total`.
  assert.equal(totals.ewtAmount, Math.round((NET * 2) / 100));
  assert.equal(totals.ewtAmount, Math.round((GROSS * 2) / 100) - 240);
});

test("no withholding leaves the document untouched", () => {
  const totals = invoiceTotalsWithEwt({
    subtotal: NET,
    taxTotal: VAT,
    isEwtWithheld: false,
  });

  assert.equal(totals.ewtAmount, 0);
  assert.equal(totals.amountDue, GROSS);
  assert.equal(totals.total, GROSS);
});

test("EWT still uses the net when the invoice prices were tax-inclusive", () => {
  // "PHP 1,120.00, VAT included": the net is back-computed from the gross the
  // same way the invoice route does it, and withholding lands on that net.
  const gross = 112_000;
  const rate = 1_200; // 12% in basis points
  const vat = Math.round((gross * rate) / (10_000 + rate)); // 12,000
  const net = gross - vat; // 100,000

  const totals = invoiceTotalsWithEwt({
    subtotal: net,
    taxTotal: vat,
    isEwtWithheld: true,
  });

  assert.equal(totals.subtotal, NET);
  assert.equal(totals.taxTotal, VAT);
  assert.equal(totals.total, gross, "total is the price the customer was quoted");
  assert.equal(totals.ewtAmount, 2_000, "2% of the back-computed net");
  assert.equal(totals.amountDue, 110_000);
});

test("rounds to the nearest centavo on awkward amounts", () => {
  // 2% of PHP 123.45 = PHP 2.469 -> PHP 2.47
  assert.equal(computeEwt(12_345), 247);
  // 2% of PHP 0.25 = PHP 0.005 -> PHP 0.01 (half-up)
  assert.equal(computeEwt(25), 1);
  // 2% of PHP 0.24 = PHP 0.0048 -> PHP 0.00
  assert.equal(computeEwt(24), 0);
});

test("never withholds from a zero, negative or non-numeric base", () => {
  assert.equal(computeEwt(0), 0);
  assert.equal(computeEwt(-500), 0);
  assert.equal(computeEwt(Number.NaN), 0);
  assert.equal(computeEwt(NET, 0), 0);
});

test("rate is parameterised but defaults to the 2% service rate", () => {
  assert.equal(EWT_RATE_BASIS_POINTS, 200);
  // A 1% rate (goods) on the same net is PHP 10.00 — proof the base, not the
  // rate, is what the first test pins down.
  assert.equal(computeEwt(NET, 100), 1_000);
  assert.equal(
    invoiceTotalsWithEwt({
      subtotal: NET,
      taxTotal: VAT,
      isEwtWithheld: true,
      rateBasisPoints: 100,
    }).amountDue,
    111_000
  );
});
