"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Receipt, Wallet } from "lucide-react";
import { useCreateDrawer } from "@/components/dashboard/create-drawer";
import { formatMoney } from "@/lib/money";

/**
 * Simple Mode dashboard.
 *
 * The whole point is that a sari-sari store owner or a tour operator does not
 * want to see a general ledger, and does not know what a debit is. This screen
 * shows two numbers and three buttons.
 *
 * It is purely a visual filter over the same books: "Log a Sale" opens the
 * exact same InvoiceDrawer Pro mode uses, "Log an Expense" opens the same
 * BillDrawer. Nothing here posts anything a Pro user could not post, and
 * switching modes never changes an entry.
 */
export function SimpleDashboard({
  firstName,
  currencyCode = "PHP",
}: {
  firstName?: string;
  currencyCode?: string;
}) {
  const { open } = useCreateDrawer();
  const [totals, setTotals] = useState<{ sales: number; expenses: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const orgId = localStorage.getItem("activeOrgId");
    const headers: Record<string, string> = {};
    if (orgId) headers["x-organization-id"] = orgId;

    // Month-to-date, in the user's own local calendar (not UTC — a sale logged
    // on the evening of the 31st must not land in the next month's figures).
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const startDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const endDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(lastDay)}`;

    fetch(
      `/api/v1/reports/profit-and-loss?startDate=${startDate}&endDate=${endDate}`,
      { headers }
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) =>
        setTotals({
          sales: Number(data.totalRevenue ?? 0),
          expenses: Number(data.totalExpenses ?? 0),
        })
      )
      .catch(() => setFailed(true));
  }, []);

  const salesText = totals ? formatMoney(totals.sales, currencyCode) : "—";
  const expensesText = totals ? formatMoney(totals.expenses, currencyCode) : "—";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 py-2">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Kumusta{firstName ? `, ${firstName}` : ""}!
        </h1>
        <p className="text-muted-foreground">Here is your business today.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5">
          <p className="text-sm text-muted-foreground">Total Sales this month</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {salesText}
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-5">
          <p className="text-sm text-muted-foreground">Total Expenses this month</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {expensesText}
          </p>
        </div>
      </div>

      {failed && (
        <p className="text-sm text-muted-foreground">
          We couldn&apos;t load this month&apos;s totals just now. The buttons below still work.
        </p>
      )}

      <div className="grid gap-3">
        <button
          type="button"
          onClick={() => open("invoice")}
          className="flex items-center gap-4 rounded-2xl border bg-card p-5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <Receipt className="size-6" />
          </span>
          <span>
            <span className="block text-lg font-semibold">Log a Sale</span>
            <span className="block text-sm text-muted-foreground">
              Someone bought from you. Record what they paid.
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => open("bill")}
          className="flex items-center gap-4 rounded-2xl border bg-card p-5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <Wallet className="size-6" />
          </span>
          <span>
            <span className="block text-lg font-semibold">Log an Expense</span>
            <span className="block text-sm text-muted-foreground">
              You paid for something for the business.
            </span>
          </span>
        </button>

        <Link
          href="/reports/bir"
          className="flex items-center gap-4 rounded-2xl border bg-card p-5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
            <FileText className="size-6" />
          </span>
          <span>
            <span className="block text-lg font-semibold">View BIR Taxes</span>
            <span className="block text-sm text-muted-foreground">
              Sales Book, Purchase Book and 2550Q, ready for your accountant.
            </span>
          </span>
        </Link>
      </div>

      <p className="text-xs text-muted-foreground">
        Want the full ledgers and reports? Switch to Pro mode in{" "}
        <Link href="/settings" className="underline underline-offset-2">
          Settings
        </Link>
        .
      </p>
    </div>
  );
}
