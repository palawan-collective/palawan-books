/**
 * BIR Trial Balance for a period.
 *
 * Two figures per account, because a "trial balance for January" can mean
 * either of two different things and an examiner will ask for both:
 *
 *   - the MOVEMENT inside the period (what the account did between the two
 *     dates), and
 *   - the CLOSING balance as at the end date (what the account holds).
 *
 * Total debits must equal total credits. They do by construction — every posted
 * journal entry balances — so a non-zero difference means a line was posted
 * against a deleted or cross-org account, and the report refuses to hide it.
 */
import { minorUnitsToDecimal } from "@/lib/money";
import {
  aggregateAsAt,
  aggregateByDateRange,
  type AccountAggregate,
} from "@/lib/reports/gl-query";
import { toCsv } from "@/lib/bir/csv";
import { db } from "@/lib/db";

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: AccountAggregate["type"];
  /** Debits posted inside the period. */
  debit: string;
  /** Credits posted inside the period. */
  credit: string;
  /** Movement inside the period, natural sign (debit-normal positive). */
  movement: string;
  /** Balance as at the end date, natural sign. */
  closing: string;
}

export interface TrialBalanceReport {
  startDate: string;
  endDate: string;
  currency: string;
  rows: TrialBalanceRow[];
  totals: {
    debit: string;
    credit: string;
    /** debit − credit. Non-zero is a data-integrity problem, not rounding. */
    difference: string;
  };
  balanced: boolean;
}

export async function buildTrialBalance(
  organizationId: string,
  startDate: string,
  endDate: string
): Promise<TrialBalanceReport> {
  const [period, closing] = await Promise.all([
    aggregateByDateRange(organizationId, { startDate, endDate }),
    aggregateAsAt(organizationId, endDate),
  ]);

  const closingByAccount = new Map(closing.map((a) => [a.accountId, a]));

  // Accounts with no movement in the period are noise in a period trial
  // balance, but an account that moved and netted to zero still counts — it was
  // used, and hiding it would make the row count disagree with the journal.
  const active = period.filter((a) => a.debit !== 0 || a.credit !== 0);
  active.sort((a, b) => a.code.localeCompare(b.code));

  const org = await db.query.organization.findFirst({
    where: (o, { eq }) => eq(o.id, organizationId),
    columns: { defaultCurrency: true },
  });
  const currency = org?.defaultCurrency ?? "PHP";
  const fmt = (cents: number) => minorUnitsToDecimal(cents, currency);

  let totalDebit = 0;
  let totalCredit = 0;

  const rows: TrialBalanceRow[] = active.map((a) => {
    totalDebit += a.debit;
    totalCredit += a.credit;
    return {
      code: a.code,
      name: a.name,
      type: a.type,
      debit: fmt(a.debit),
      credit: fmt(a.credit),
      movement: fmt(a.debit - a.credit),
      closing: fmt(closingByAccount.get(a.accountId)?.balance ?? a.balance),
    };
  });

  return {
    startDate,
    endDate,
    currency,
    rows,
    totals: {
      debit: fmt(totalDebit),
      credit: fmt(totalCredit),
      difference: fmt(totalDebit - totalCredit),
    },
    balanced: totalDebit === totalCredit,
  };
}

export function trialBalanceCsv(report: TrialBalanceReport): string {
  return toCsv(
    [
      "Code",
      "Account",
      "Type",
      `Debit (${report.currency})`,
      `Credit (${report.currency})`,
      "Movement",
      `Closing balance to ${report.endDate}`,
    ],
    [
      ...report.rows.map((r) => [
        r.code,
        r.name,
        r.type,
        r.debit,
        r.credit,
        r.movement,
        r.closing,
      ]),
      // The proof is the point of a trial balance, so the totals travel with
      // the file. Every other BIR CSV stays row-per-document so it can be
      // re-imported; this one is a statement.
      [
        "TOTAL",
        "",
        "",
        report.totals.debit,
        report.totals.credit,
        report.totals.difference,
        "",
      ],
    ]
  );
}
