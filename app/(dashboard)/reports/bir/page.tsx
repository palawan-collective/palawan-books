"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { DataTable, type Column } from "@/components/dashboard/data-table";
import { BrandLoader } from "@/components/dashboard/brand-loader";
import { ContentReveal } from "@/components/ui/content-reveal";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * BIR reports, one page.
 *
 * Deliberately plain: four tabs, a period picker, a table, and a button that
 * downloads exactly what the API produced. The CSV is fetched from the server
 * rather than rebuilt in the browser — an accountant files the file the server
 * made, not a browser's approximation of it.
 */

type ReportType = "sales-book" | "purchase-book" | "2550q" | "trial-balance";

const TABS: { value: ReportType; label: string }[] = [
  { value: "sales-book", label: "Sales Book" },
  { value: "purchase-book", label: "Purchase Book" },
  { value: "2550q", label: "2550Q" },
  { value: "trial-balance", label: "Trial Balance" },
];

interface SalesBookRow {
  date: string;
  invoiceNumber: string;
  birInvoiceNumber: string | null;
  customerTin: string | null;
  customerName: string;
  gross: string;
  vat: string;
  net: string;
  currency: string;
  status: string;
}

interface SalesBook {
  currency: string;
  rows: SalesBookRow[];
  totals: { gross: string; vat: string; net: string; invoices: number; voidInvoices: number };
}

interface PurchaseBookRow {
  date: string;
  supplierInvoiceNumber: string | null;
  billNumber: string;
  supplierTin: string | null;
  supplierName: string;
  gross: string;
  inputVat: string;
  net: string;
}

interface PurchaseBook {
  currency: string;
  rows: PurchaseBookRow[];
  totals: { gross: string; inputVat: string; net: string; bills: number; voidBills: number };
  warnings: string[];
}

interface Vat2550Q {
  currency: string;
  boxes: { box: string; label: string; amount: string | null }[];
  outputVat: { fromLedger: string; fromSalesLines: string; difference: string };
  netVatPayable: string;
  warnings: string[];
}

interface TrialBalanceRow {
  code: string;
  name: string;
  type: string;
  debit: string;
  credit: string;
  movement: string;
  closing: string;
}

interface TrialBalance {
  currency: string;
  rows: TrialBalanceRow[];
  totals: { debit: string; credit: string; difference: string };
  balanced: boolean;
}

interface ReportEnvelope {
  type: ReportType;
  title: string;
  period: { startDate: string; endDate: string };
  data: SalesBook | PurchaseBook | Vat2550Q | TrialBalance;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function yearStart(): string {
  return `${new Date().getFullYear()}-01-01`;
}

function currentQuarter(): number {
  return Math.floor(new Date().getMonth() / 3) + 1;
}

function Warnings({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="list-disc space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/5 py-3 pl-8 pr-3 text-[13px] text-muted-foreground">
      {items.map((w) => (
        <li key={w}>{w}</li>
      ))}
    </ul>
  );
}

const salesColumns: Column<SalesBookRow>[] = [
  { key: "date", header: "Date", className: "w-28", render: (r) => <span className="text-sm">{r.date}</span> },
  {
    key: "invoice",
    header: "Invoice No.",
    className: "w-32",
    render: (r) => <span className="font-mono text-sm">{r.invoiceNumber}</span>,
  },
  {
    key: "bir",
    header: "BIR Invoice No.",
    className: "w-36",
    render: (r) => <span className="font-mono text-sm">{r.birInvoiceNumber ?? "—"}</span>,
  },
  { key: "customer", header: "Customer", render: (r) => <span className="text-sm font-medium">{r.customerName}</span> },
  {
    key: "tin",
    header: "TIN",
    className: "w-44",
    render: (r) => <span className="font-mono text-xs">{r.customerTin ?? "—"}</span>,
  },
  {
    key: "gross",
    header: "Gross",
    className: "w-28 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.gross}</span>,
  },
  {
    key: "vat",
    header: "VAT",
    className: "w-24 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.vat}</span>,
  },
  {
    key: "net",
    header: "Net",
    className: "w-28 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.net}</span>,
  },
  { key: "status", header: "Status", className: "w-24", render: (r) => <span className="text-xs uppercase">{r.status}</span> },
];

const purchaseColumns: Column<PurchaseBookRow>[] = [
  { key: "date", header: "Date", className: "w-28", render: (r) => <span className="text-sm">{r.date}</span> },
  {
    key: "supplierInv",
    header: "Supplier Invoice No.",
    className: "w-40",
    // Blank when the supplier's number was never captured — our own bill number
    // must not sit in this column and read as theirs.
    render: (r) => <span className="font-mono text-sm">{r.supplierInvoiceNumber ?? "—"}</span>,
  },
  {
    key: "bill",
    header: "Bill No.",
    className: "w-28",
    render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.billNumber}</span>,
  },
  { key: "supplier", header: "Supplier", render: (r) => <span className="text-sm font-medium">{r.supplierName}</span> },
  {
    key: "tin",
    header: "TIN",
    className: "w-44",
    render: (r) => <span className="font-mono text-xs">{r.supplierTin ?? "—"}</span>,
  },
  {
    key: "gross",
    header: "Gross",
    className: "w-28 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.gross}</span>,
  },
  {
    key: "inputVat",
    header: "Input VAT",
    className: "w-28 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.inputVat}</span>,
  },
  {
    key: "net",
    header: "Net",
    className: "w-28 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.net}</span>,
  },
];

const trialBalanceColumns: Column<TrialBalanceRow>[] = [
  { key: "code", header: "Code", className: "w-20", render: (r) => <span className="font-mono text-sm">{r.code}</span> },
  { key: "name", header: "Account", render: (r) => <span className="text-sm">{r.name}</span> },
  { key: "type", header: "Type", className: "w-24", render: (r) => <span className="text-xs capitalize">{r.type}</span> },
  {
    key: "debit",
    header: "Debit",
    className: "w-28 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.debit}</span>,
  },
  {
    key: "credit",
    header: "Credit",
    className: "w-28 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.credit}</span>,
  },
  {
    key: "closing",
    header: "Closing balance",
    className: "w-32 text-right",
    render: (r) => <span className="font-mono text-sm tabular-nums">{r.closing}</span>,
  },
];

export default function BirReportsPage() {
  const [type, setType] = useState<ReportType>("sales-book");
  const [startDate, setStartDate] = useState(yearStart);
  const [endDate, setEndDate] = useState(today);
  const [year, setYear] = useState(() => String(new Date().getFullYear()));
  const [quarter, setQuarter] = useState(() => String(currentQuarter()));

  const [envelope, setEnvelope] = useState<ReportEnvelope | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const queryString = useCallback(
    (format: "json" | "csv") => {
      const params = new URLSearchParams({ format });
      if (type === "2550q") {
        params.set("year", year);
        params.set("quarter", quarter);
      } else {
        params.set("startDate", startDate);
        params.set("endDate", endDate);
      }
      return params.toString();
    },
    [type, year, quarter, startDate, endDate]
  );

  useEffect(() => {
    const orgId = localStorage.getItem("activeOrgId");
    if (!orgId) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/v1/bir/reports/${type}?${queryString("json")}`, {
      headers: { "x-organization-id": orgId },
    })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
        return body as ReportEnvelope;
      })
      .then((body) => {
        if (!cancelled) setEnvelope(body);
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setEnvelope(null);
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [type, queryString]);

  async function downloadCsv() {
    const orgId = localStorage.getItem("activeOrgId");
    if (!orgId) return;
    setDownloading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/bir/reports/${type}?${queryString("csv")}`, {
        headers: { "x-organization-id": orgId },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Download failed (${res.status})`);
      }

      const disposition = res.headers.get("content-disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? `bir-${type}.csv`;

      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDownloading(false);
    }
  }

  const data = envelope?.data;

  return (
    <ContentReveal className="space-y-6">
      <Link
        href="/reports"
        className="flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="size-3.5" /> Back to reports
      </Link>

      <PageHeader
        title="BIR reports"
        description="Sales Book, Purchase Book, 2550Q and Trial Balance for Philippine filing."
      >
        <Button variant="outline" size="sm" onClick={downloadCsv} disabled={downloading || loading}>
          <Download className="size-4" />
          {downloading ? "Preparing…" : "Download CSV"}
        </Button>
      </PageHeader>

      <Tabs value={type} onValueChange={(v) => setType(v as ReportType)}>
        <TabsList>
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
        {type === "2550q" ? (
          <>
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-muted-foreground">Year:</span>
              <Select value={year} onValueChange={setYear}>
                <SelectTrigger className="h-8 w-28 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[0, 1, 2, 3].map((offset) => {
                    const y = String(new Date().getFullYear() - offset);
                    return (
                      <SelectItem key={y} value={y}>
                        {y}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-muted-foreground">Quarter:</span>
              <Select value={quarter} onValueChange={setQuarter}>
                <SelectTrigger className="h-8 w-28 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["1", "2", "3", "4"].map((q) => (
                    <SelectItem key={q} value={q}>
                      Q{q}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-muted-foreground">From:</span>
              <DatePicker value={startDate} onChange={setStartDate} className="w-40 h-8 text-sm" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-muted-foreground">To:</span>
              <DatePicker value={endDate} onChange={setEndDate} className="w-40 h-8 text-sm" />
            </div>
          </>
        )}
        {envelope && (
          <span className="text-[13px] text-muted-foreground">
            {envelope.period.startDate} → {envelope.period.endDate}
          </span>
        )}
      </div>

      {error && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      )}

      {loading ? (
        <BrandLoader className="h-48" />
      ) : (
        data && (
          <ContentReveal className="space-y-4">
            {type === "sales-book" && (
              <SalesBookView data={data as SalesBook} />
            )}
            {type === "purchase-book" && (
              <PurchaseBookView data={data as PurchaseBook} />
            )}
            {type === "2550q" && <Vat2550QView data={data as Vat2550Q} />}
            {type === "trial-balance" && (
              <TrialBalanceView data={data as TrialBalance} />
            )}
          </ContentReveal>
        )
      )}
    </ContentReveal>
  );
}

function SalesBookView({ data }: { data: SalesBook }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Summary label="Gross sales" value={`${data.currency} ${data.totals.gross}`} />
        <Summary label="VAT" value={`${data.currency} ${data.totals.vat}`} />
        <Summary label="Net of VAT" value={`${data.currency} ${data.totals.net}`} />
      </div>
      <p className="text-[13px] text-muted-foreground">
        {data.totals.invoices} invoice(s) counted
        {data.totals.voidInvoices > 0
          ? `, ${data.totals.voidInvoices} voided invoice(s) listed but not counted`
          : ""}
        . Drafts are excluded.
      </p>
      <DataTable columns={salesColumns} data={data.rows} emptyMessage="No sales in this period." />
    </>
  );
}

function PurchaseBookView({ data }: { data: PurchaseBook }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Summary label="Gross purchases" value={`${data.currency} ${data.totals.gross}`} />
        <Summary label="Input VAT" value={`${data.currency} ${data.totals.inputVat}`} />
        <Summary label="Net of VAT" value={`${data.currency} ${data.totals.net}`} />
      </div>
      <Warnings items={data.warnings} />
      <DataTable columns={purchaseColumns} data={data.rows} emptyMessage="No purchases in this period." />
    </>
  );
}

function Vat2550QView({ data }: { data: Vat2550Q }) {
  const boxColumns: Column<Vat2550Q["boxes"][number]>[] = [
    { key: "box", header: "Box", className: "w-16", render: (r) => <span className="font-mono text-sm">{r.box}</span> },
    { key: "label", header: "Description", render: (r) => <span className="text-sm">{r.label}</span> },
    {
      key: "amount",
      header: "Amount",
      className: "w-40 text-right",
      render: (r) => (
        <span className="font-mono text-sm tabular-nums">
          {/* An empty box is a known gap, not a zero. */}
          {r.amount === null ? "—" : r.amount}
        </span>
      ),
    },
  ];

  return (
    <>
      <p className="text-[13px] text-muted-foreground">
        Net VAT payable for the quarter:{" "}
        <span className="font-mono font-semibold text-foreground">
          {data.currency} {data.netVatPayable}
        </span>
        . Output VAT is taken from the ledger; a box shown “—” cannot be derived from the current data.
      </p>
      <Warnings items={data.warnings} />
      <DataTable columns={boxColumns} data={data.boxes} emptyMessage="No 2550Q boxes available." />
    </>
  );
}

function TrialBalanceView({ data }: { data: TrialBalance }) {
  return (
    <>
      <p className="text-[13px] text-muted-foreground">
        Debits{" "}
        <span className="font-mono text-foreground">
          {data.currency} {data.totals.debit}
        </span>{" "}
        / Credits{" "}
        <span className="font-mono text-foreground">
          {data.currency} {data.totals.credit}
        </span>{" "}
        —{" "}
        {data.balanced ? (
          <span className="text-emerald-600 dark:text-emerald-400">balanced</span>
        ) : (
          <span className="text-destructive">out by {data.totals.difference}</span>
        )}
      </p>
      <DataTable columns={trialBalanceColumns} data={data.rows} emptyMessage="No postings in this period." />
    </>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-card p-3 sm:p-4">
      <p className="text-sm font-medium text-muted-foreground mb-1">{label}</p>
      <p className="text-lg sm:text-xl font-bold font-mono tabular-nums truncate">{value}</p>
    </div>
  );
}
