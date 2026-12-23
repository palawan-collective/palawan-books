import { formatMoney } from "@/lib/money";
import {
  addDays,
  birDueDate,
  comparisonWindows,
  dayDiff,
  formatDateShort,
  formatDayLabel,
  formatRangeLabel,
  isIsoDate,
  manilaToday,
} from "./dates";
import { loadSusiMemory, type SusiMemory } from "./memory";
import { resolveSusiAiRuntime } from "./ai/config";
import {
  findSupplierByName,
  getCashBalances,
  getInvoicesIssuedOn,
  getLedgerTotals,
  getOpenTaxPeriods,
  getOrg,
  getPayablesOpen,
  getPayrollCostForRange,
  getReceivablesOpen,
  getRevenueByAccount,
  getSalesReceiptsForDay,
  getSupplierBills,
  getSupplierBillsDueSoon,
  getSupplierInfo,
  getSuppliersWithOpenBills,
  getTenderMixForDay,
  getUserName,
  type AccountAmount,
  type OrgInfo,
} from "./queries";
import {
  OUTCOME_KINDS,
  STARTER_CHIPS,
  type OutcomeBreakdownItem,
  type OutcomeCard,
  type OutcomeKind,
  type OutcomeMetric,
  type OutcomeRow,
  type SusiAskRequest,
  type SusiHome,
  type Tone,
} from "./types";

const TENDER_LABELS: Record<string, string> = {
  "1000": "Cash",
  "1100": "Bank / card",
  "1120": "GCash",
  "1130": "Maya",
};

const REVENUE_GROUPS: Record<string, string> = {
  "4000": "Rooms",
  "4010": "Rooms",
  "4020": "Restaurant",
  "4021": "Coffee bar",
  "4030": "Bar",
  "4040": "Tours & activities",
  "4050": "Transport",
  "4060": "Laundry",
  "4070": "Merchandise",
  "4080": "Events & fees",
  "4090": "Events & fees",
};

function money(currency: string) {
  return (cents: number) => formatMoney(Math.round(cents), currency);
}

function pctLabel(value: number): string {
  return `${(value * 100).toLocaleString("en-PH", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

interface Delta {
  label: string;
  tone: Tone;
  direction: "up" | "down" | "flat";
}

function delta(current: number, previous: number, invertTone = false): Delta {
  if (previous === 0) {
    if (current === 0) return { label: "flat", tone: "neutral", direction: "flat" };
    const dir = current > 0 ? "up" : "down";
    const good = invertTone ? current < 0 : current > 0;
    return { label: "new", tone: good ? "positive" : "negative", direction: dir };
  }
  const change = (current - previous) / Math.abs(previous);
  const direction = change > 0.0005 ? "up" : change < -0.0005 ? "down" : "flat";
  if (direction === "flat") return { label: "0.0%", tone: "neutral", direction };
  const good = invertTone ? change < 0 : change > 0;
  return {
    label: `${change > 0 ? "+" : ""}${(change * 100).toFixed(1)}%`,
    tone: good ? "positive" : "negative",
    direction,
  };
}

function groupRevenue(items: AccountAmount[]): { label: string; amount: number }[] {
  const map = new Map<string, number>();
  for (const item of items) {
    if (item.amount === 0) continue;
    const label = REVENUE_GROUPS[item.code] ?? "Other income";
    map.set(label, (map.get(label) ?? 0) + item.amount);
  }
  return [...map.entries()]
    .map(([label, amount]) => ({ label, amount }))
    .sort((a, b) => b.amount - a.amount);
}

function revMixBreakdown(groups: { label: string; amount: number }[], total: number, fmt: (c: number) => string): OutcomeBreakdownItem[] {
  return groups.map((g) => ({
    label: g.label,
    value: fmt(g.amount),
    share: total > 0 ? Math.max(0, Math.min(1, g.amount / total)) : 0,
  }));
}

function briefSupplierName(name: string): string {
  return name.replace(/\s*\((?:MOCK|demo|demo account)[^)]*\)\s*$/i, "").replace(/\s*—\s*demo\)?$/i, "").trim();
}

// ---------------------------------------------------------------------------
// Last night's close
// ---------------------------------------------------------------------------

interface LastNightData {
  date: string;
  today: string;
  netSales: number;
  revenueMix: { label: string; amount: number }[];
  receipts: Awaited<ReturnType<typeof getSalesReceiptsForDay>>;
  tenders: AccountAmount[];
  invoices: Awaited<ReturnType<typeof getInvoicesIssuedOn>>;
  receivables: Awaited<ReturnType<typeof getReceivablesOpen>>;
  payroll: Awaited<ReturnType<typeof getPayrollCostForRange>>;
}

async function lastNightData(org: OrgInfo, date: string, today: string): Promise<LastNightData> {
  const [revenueByAccount, receipts, tenders, invoices, receivables, payroll] = await Promise.all([
    getRevenueByAccount(org.id, date, date),
    getSalesReceiptsForDay(org.id, date),
    getTenderMixForDay(org.id, date),
    getInvoicesIssuedOn(org.id, date),
    getReceivablesOpen(org.id, today),
    getPayrollCostForRange(org.id, date, date),
  ]);
  return {
    date,
    today,
    netSales: revenueByAccount.reduce((s, r) => s + r.amount, 0),
    revenueMix: groupRevenue(revenueByAccount),
    receipts,
    tenders,
    invoices,
    receivables,
    payroll,
  };
}

function buildLastNightCard(org: OrgInfo, memory: SusiMemory, data: LastNightData): OutcomeCard {
  const fmt = money(org.currency);
  const labor = data.payroll.cost;
  const laborPct = data.netSales > 0 ? labor / data.netSales : null;
  const draftRun = data.payroll.runs.find((r) => r.run.status === "draft");

  const metrics: OutcomeMetric[] = [
    {
      label: "Net sales",
      value: fmt(data.netSales),
      hint: `excl. VAT · ${plural(data.receipts.count, "POS receipt")}`,
      tone: data.netSales > 0 ? "positive" : "neutral",
    },
    {
      label: "Gross tendered",
      value: fmt(data.receipts.total),
      hint: data.receipts.count > 0 ? `incl. ${fmt(data.receipts.taxTotal)} VAT` : "no POS receipts recorded",
    },
    {
      label: "Labor",
      value: fmt(labor),
      hint:
        laborPct !== null
          ? `${pctLabel(laborPct)} of net sales · ${draftRun ? "draft payroll share" : "daily payroll share"}`
          : "no payroll run covers this day",
    },
    {
      label: "Invoices issued",
      value: fmt(data.invoices.total),
      hint: data.invoices.count > 0 ? `${plural(data.invoices.count, "invoice")} dated this day` : "none dated this day",
    },
    {
      label: "Receivables open",
      value: fmt(data.receivables.due),
      hint: data.receivables.overdue > 0 ? `${fmt(data.receivables.overdue)} overdue` : "nothing overdue",
      tone: data.receivables.overdue > 0 ? "negative" : "neutral",
    },
  ];

  const rows: OutcomeRow[] = [];
  for (const r of data.receipts.receipts.slice(0, 4)) {
    rows.push({
      primary: `POS ${r.number}`,
      secondary: "Walk-in POS Z-read · paid",
      value: fmt(r.total),
      tag: "Receipt",
    });
  }
  for (const inv of data.invoices.invoices.slice(0, 4)) {
    rows.push({
      primary: `${inv.number} · ${inv.contactName}`,
      secondary: "Sales invoice issued",
      value: fmt(inv.total),
      tag: inv.status === "overdue" ? "Overdue" : inv.status === "paid" ? "Paid" : "Open",
      tone: inv.status === "overdue" ? "negative" : "neutral",
    });
  }

  const notes: string[] = [];
  if (data.tenders.length > 0) {
    const mix = data.tenders
      .filter((t) => t.amount !== 0)
      .map((t) => `${TENDER_LABELS[t.code] ?? t.name} ${fmt(t.amount)}`)
      .join(" · ");
    if (mix) notes.push(`Tendered to: ${mix}.`);
  }
  if (draftRun) {
    notes.push(
      `Payroll share is prorated from the ${formatDateShort(draftRun.run.start)} – ${formatDateShort(draftRun.run.end)} run, which is still in draft.`
    );
  }
  notes.push(
    "Net sales are posted revenue excluding VAT. Labor is the daily share of the payroll run covering this day (gross wages + employer statutory)."
  );

  const summary =
    data.receipts.count > 0
      ? `${formatDayLabel(data.date)} closed at ${fmt(data.netSales)} net across ${plural(data.receipts.count, "POS receipt")}. Labor ran ${fmt(labor)}${
          laborPct !== null ? ` (${pctLabel(laborPct)} of net)` : ""
        }.`
      : data.netSales !== 0
        ? `${formatDayLabel(data.date)} posted ${fmt(data.netSales)} of revenue, with no POS receipt recorded for the day.`
        : `No sales or POS close was recorded for ${formatDayLabel(data.date)}.`;

  return {
    kind: "last_night_close",
    kicker: "Last night's close",
    title: formatDayLabel(data.date),
    period: `${formatDayLabel(data.date)} · daily close`,
    summary,
    metrics,
    breakdown:
      data.revenueMix.length > 0
        ? { title: "Where the revenue came from", items: revMixBreakdown(data.revenueMix, data.netSales, fmt) }
        : undefined,
    rows: rows.length > 0 ? { title: "Also on the books", items: rows } : undefined,
    prompts: [
      { label: "Morning brief", outcome: "morning_brief" },
      { label: "This month vs last", outcome: "period_compare" },
      { label: "Invoices from a supplier", outcome: "supplier_invoices" },
    ],
    links: [
      { label: "Sales receipts", href: "/sales/receipts" },
      { label: "Profit & loss", href: "/reports/profit-and-loss" },
    ],
    notes,
    sources: ["ledger", "sales_receipt", "invoice", "payroll_run", ...memory.sources],
    currency: org.currency,
  };
}

// ---------------------------------------------------------------------------
// Morning brief
// ---------------------------------------------------------------------------

function buildMorningBriefCard(args: {
  org: OrgInfo;
  memory: SusiMemory;
  today: string;
  name: string | null;
  last: LastNightData;
  cash: AccountAmount[];
  payables: Awaited<ReturnType<typeof getPayablesOpen>>;
  billsSoon: Awaited<ReturnType<typeof getSupplierBillsDueSoon>>;
  taxPeriods: Awaited<ReturnType<typeof getOpenTaxPeriods>>;
}): OutcomeCard {
  const { org, memory, today, name, last, cash, payables, billsSoon, taxPeriods } = args;
  const fmt = money(org.currency);
  const cashTotal = cash.reduce((s, c) => s + c.amount, 0);
  const labor = last.payroll.cost;
  const laborPct = last.netSales > 0 ? labor / last.netSales : null;

  const metrics: OutcomeMetric[] = [
    {
      label: "Cash & bank",
      value: fmt(cashTotal),
      hint: `${plural(cash.filter((c) => c.amount !== 0).length, "account")}`,
      tone: cashTotal > 0 ? "positive" : "neutral",
    },
    {
      label: "Yesterday · net sales",
      value: fmt(last.netSales),
      hint: `${plural(last.receipts.count, "POS receipt")} · labor ${fmt(labor)}${laborPct !== null ? ` (${pctLabel(laborPct)})` : ""}`,
      tone: last.netSales > 0 ? "positive" : "neutral",
    },
    {
      label: "Receivables open",
      value: fmt(last.receivables.due),
      hint:
        last.receivables.overdue > 0
          ? `${fmt(last.receivables.overdue)} overdue (${plural(last.receivables.overdueCount, "invoice")})`
          : "nothing overdue",
      tone: last.receivables.overdue > 0 ? "negative" : "neutral",
    },
    {
      label: "Payables open",
      value: fmt(payables.due),
      hint: payables.dueSoon > 0 ? `${fmt(payables.dueSoon)} due in the next 7 days` : "nothing due in the next 7 days",
    },
    {
      label: "Labor · yesterday",
      value: fmt(labor),
      hint: laborPct !== null ? `${pctLabel(laborPct)} of net sales` : "no payroll run covers yesterday",
    },
  ];

  const rows: OutcomeRow[] = [];
  for (const tp of taxPeriods.slice(0, 2)) {
    const due = birDueDate(tp);
    const daysLeft = dayDiff(today, tp.endDate);
    rows.push({
      primary: tp.name,
      secondary: `Period ends ${formatDateShort(tp.endDate)}${due ? ` · due ${formatDateShort(due)}` : ""}`,
      meta: daysLeft >= 0 ? `${plural(daysLeft, "day")} left` : `${plural(Math.abs(daysLeft), "day")} past period end`,
      tag: "BIR",
      tone: due && dayDiff(today, due) <= 14 ? "negative" : "neutral",
    });
  }
  for (const bill of billsSoon.slice(0, 4)) {
    const overdue = dayDiff(bill.dueDate, today) > 0;
    rows.push({
      primary: `${bill.number} · ${briefSupplierName(bill.contactName)}`,
      secondary: overdue ? `Was due ${formatDateShort(bill.dueDate)}` : `Due ${formatDateShort(bill.dueDate)}`,
      value: fmt(bill.amountDue),
      tag: overdue ? "Overdue" : "Due soon",
      tone: overdue ? "negative" : "neutral",
    });
  }

  const cashItems = cash
    .filter((c) => c.amount !== 0)
    .map((c) => ({
      label: c.name,
      value: fmt(c.amount),
      share: cashTotal > 0 ? Math.max(0, Math.min(1, c.amount / cashTotal)) : 0,
    }));

  const firstName = name ? name.split(/\s+/)[0] : null;
  const summary = `Good morning${firstName ? `, ${firstName}` : ""}. ${org.name} holds ${fmt(cashTotal)} in cash & bank; yesterday closed at ${fmt(
    last.netSales
  )} net; ${fmt(last.receivables.due)} is open in receivables${
    last.receivables.overdue > 0 ? ` (${fmt(last.receivables.overdue)} overdue)` : ""
  }.`;

  return {
    kind: "morning_brief",
    kicker: "Morning brief",
    title: `Good morning${firstName ? `, ${firstName}` : ""}`,
    period: formatDayLabel(today),
    summary,
    metrics,
    breakdown: cashItems.length > 0 ? { title: "Cash & bank", items: cashItems } : undefined,
    rows: rows.length > 0 ? { title: "Look-ahead", items: rows } : undefined,
    prompts: [
      { label: "Last night's close", outcome: "last_night_close" },
      { label: "This month vs last", outcome: "period_compare" },
      { label: "Invoices from a supplier", outcome: "supplier_invoices" },
    ],
    links: [
      { label: "Executive summary", href: "/reports/executive-summary" },
      { label: "BIR reports", href: "/reports/bir" },
    ],
    notes: [
      "Cash & bank is the posted ledger balance through yesterday. Receivables and payables are open invoices and bills.",
    ],
    sources: ["ledger", "invoice", "bill", "tax_period", ...memory.sources],
    currency: org.currency,
  };
}

// ---------------------------------------------------------------------------
// This period vs last
// ---------------------------------------------------------------------------

function buildPeriodCompareCard(args: {
  org: OrgInfo;
  memory: SusiMemory;
  today: string;
  windows: ReturnType<typeof comparisonWindows>;
  cur: Awaited<ReturnType<typeof getLedgerTotals>>;
  prev: Awaited<ReturnType<typeof getLedgerTotals>>;
  curMix: { label: string; amount: number }[];
  prevMix: { label: string; amount: number }[];
  curPayroll: Awaited<ReturnType<typeof getPayrollCostForRange>>;
  prevPayroll: Awaited<ReturnType<typeof getPayrollCostForRange>>;
}): OutcomeCard {
  const { org, memory, windows, cur, prev, curMix, prevMix, curPayroll, prevPayroll } = args;
  const fmt = money(org.currency);
  const curLabel = formatRangeLabel(windows.current.start, windows.current.end);
  const prevLabel = formatRangeLabel(windows.previous.start, windows.previous.end);

  const revDelta = delta(cur.revenue, prev.revenue);
  const gpDelta = delta(cur.grossProfit, prev.grossProfit);
  const opexDelta = delta(cur.opex, prev.opex, true);
  const niDelta = delta(cur.netIncome, prev.netIncome);
  const laborDelta = delta(curPayroll.cost, prevPayroll.cost, true);

  const metric = (label: string, current: number, previous: number, d: Delta): OutcomeMetric => ({
    label,
    value: fmt(current),
    hint: `${d.label} vs prior · ${fmt(previous)}`,
    tone: d.tone,
  });

  const metrics: OutcomeMetric[] = [
    metric("Revenue", cur.revenue, prev.revenue, revDelta),
    metric("Gross profit", cur.grossProfit, prev.grossProfit, gpDelta),
    metric("Operating expenses", cur.opex, prev.opex, opexDelta),
    metric("Net income", cur.netIncome, prev.netIncome, niDelta),
    metric("Labor", curPayroll.cost, prevPayroll.cost, laborDelta),
  ];

  // Revenue mix, current vs prior by group.
  const prevByLabel = new Map(prevMix.map((m) => [m.label, m.amount]));
  const labels = new Set([...curMix.map((m) => m.label), ...prevMix.map((m) => m.label)]);
  const mix = [...labels]
    .map((label) => ({ label, current: curMix.find((m) => m.label === label)?.amount ?? 0, previous: prevByLabel.get(label) ?? 0 }))
    .filter((m) => m.current !== 0 || m.previous !== 0)
    .sort((a, b) => Math.abs(b.current - b.previous) - Math.abs(a.current - a.previous));

  const mixItems: OutcomeBreakdownItem[] = mix.slice(0, 6).map((m) => {
    const d = delta(m.current, m.previous);
    return {
      label: m.label,
      value: fmt(m.current),
      share: cur.revenue > 0 ? Math.max(0, Math.min(1, m.current / cur.revenue)) : 0,
      hint: `${d.label} vs ${fmt(m.previous)}`,
    };
  });

  const movers: OutcomeRow[] = mix.slice(0, 4).map((m) => {
    const d = delta(m.current, m.previous);
    return {
      primary: m.label,
      secondary: `Was ${fmt(m.previous)} in ${prevLabel}`,
      value: fmt(m.current),
      tag: d.label,
      tone: d.tone,
    };
  });

  const directionWord = revDelta.direction === "up" ? "up" : revDelta.direction === "down" ? "down" : "flat";
  const summary =
    prev.revenue === 0 && cur.revenue !== 0
      ? `Revenue came in at ${fmt(cur.revenue)} for ${curLabel}, with no comparable revenue in ${prevLabel}. Net income was ${fmt(cur.netIncome)}.`
      : `Revenue is ${directionWord}${revDelta.direction === "flat" ? "" : ` ${revDelta.label.replace("+", "")}`} to ${fmt(cur.revenue)} for ${curLabel} vs ${prevLabel}. Net income ${
          niDelta.direction === "up" ? "up" : niDelta.direction === "down" ? "down" : "flat"
        }${niDelta.direction === "flat" ? "" : ` ${niDelta.label.replace("+", "")}`} to ${fmt(cur.netIncome)}; labor ${fmt(curPayroll.cost)} (${laborDelta.label} vs prior).`;

  return {
    kind: "period_compare",
    kicker: "This period vs last",
    title: `${curLabel} vs ${prevLabel}`,
    period: `${curLabel} compared with the same days in the prior month`,
    summary,
    metrics,
    breakdown: mixItems.length > 0 ? { title: "Revenue mix · biggest movers", items: mixItems } : undefined,
    rows: movers.length > 0 ? { title: "Where the change came from", items: movers } : undefined,
    prompts: [
      { label: "Last night's close", outcome: "last_night_close" },
      { label: "Morning brief", outcome: "morning_brief" },
      { label: "Invoices from a supplier", outcome: "supplier_invoices" },
    ],
    links: [
      { label: "Profit & loss", href: "/reports/profit-and-loss" },
      { label: "P&L comparison", href: "/reports/pnl-comparison" },
    ],
    notes: [
      "Management view from posted ledger revenue and expenses. Labor is prorated from the payroll runs that overlap each window (gross wages + employer statutory).",
      ...([...curPayroll.runs, ...prevPayroll.runs].some((r) => r.run.status === "draft")
        ? ["One of the payroll runs overlapping a window is still in draft."]
        : []),
    ],
    sources: ["ledger", "payroll_run", ...memory.sources],
    currency: org.currency,
  };
}

// ---------------------------------------------------------------------------
// Supplier invoices
// ---------------------------------------------------------------------------

async function supplierListCard(
  org: OrgInfo,
  memory: SusiMemory,
  today: string,
  intro: string
): Promise<OutcomeCard> {
  const fmt = money(org.currency);
  const suppliers = await getSuppliersWithOpenBills(org.id, today);
  const totalOpen = suppliers.reduce((s, x) => s + x.openDue, 0);
  const totalOverdue = suppliers.reduce((s, x) => s + x.overdue, 0);
  const totalBills = suppliers.reduce((s, x) => s + x.openBills, 0);

  return {
    kind: "supplier_invoices",
    kicker: "Supplier invoices",
    title: "Which supplier?",
    period: `As at ${formatDayLabel(today)}`,
    summary:
      suppliers.length > 0
        ? `${intro}${plural(suppliers.length, "supplier")} have ${fmt(totalOpen)} open across ${plural(totalBills, "invoice")}${
            totalOverdue > 0 ? ` (${fmt(totalOverdue)} overdue)` : ""
          }. Pick one to pull its invoices.`
        : `${intro}No supplier has an open balance right now.`,
    metrics:
      suppliers.length > 0
        ? [
            { label: "Open due to suppliers", value: fmt(totalOpen), hint: `${plural(totalBills, "open invoice")}` },
            {
              label: "Overdue",
              value: fmt(totalOverdue),
              hint: totalOverdue > 0 ? "needs attention" : "nothing overdue",
              tone: totalOverdue > 0 ? "negative" : "neutral",
            },
          ]
        : [],
    choices: suppliers.map((s) => ({
      label: briefSupplierName(s.name),
      hint: `${plural(s.openBills, "open invoice")} · ${fmt(s.openDue)}${
        s.overdue > 0 ? ` · ${fmt(s.overdue)} overdue` : ""
      }`,
      outcome: "supplier_invoices" as OutcomeKind,
      params: { supplierId: s.id },
    })),
    prompts: [
      { label: "Morning brief", outcome: "morning_brief" },
      { label: "Last night's close", outcome: "last_night_close" },
    ],
    links: [
      { label: "Bills", href: "/purchases/bills" },
      { label: "Aged payables", href: "/reports/aged-payables" },
    ],
    sources: ["bill", "contact", ...memory.sources],
    currency: org.currency,
  };
}

function buildSupplierCard(
  org: OrgInfo,
  memory: SusiMemory,
  today: string,
  supplier: { id: string; name: string },
  bills: Awaited<ReturnType<typeof getSupplierBills>>
): OutcomeCard {
  const fmt = money(org.currency);
  const open = bills.filter(
    (b) => b.amountDue > 0 && !["draft", "void", "paid", "pending_approval"].includes(b.status)
  );
  const openDue = open.reduce((s, b) => s + b.amountDue, 0);
  const overdueBills = open.filter((b) => dayDiff(b.dueDate, today) > 0);
  const overdue = overdueBills.reduce((s, b) => s + b.amountDue, 0);
  const since = addDays(today, -90);
  const recentBilled = bills.filter(
    (b) => b.issueDate >= since && !["draft", "void", "pending_approval"].includes(b.status)
  );
  const recentTotal = recentBilled.reduce((s, b) => s + b.total, 0);

  const buckets = { current: 0, d1_30: 0, d31_60: 0, d61: 0 };
  for (const b of open) {
    const days = dayDiff(b.dueDate, today);
    if (days <= 0) buckets.current += b.amountDue;
    else if (days <= 30) buckets.d1_30 += b.amountDue;
    else if (days <= 60) buckets.d31_60 += b.amountDue;
    else buckets.d61 += b.amountDue;
  }
  const agingItems: OutcomeBreakdownItem[] = (
    [
      ["Current (not yet due)", buckets.current],
      ["1–30 days overdue", buckets.d1_30],
      ["31–60 days overdue", buckets.d31_60],
      ["61+ days overdue", buckets.d61],
    ] as const
  )
    .filter(([, amount]) => amount > 0)
    .map(([label, amount]) => ({
      label,
      value: fmt(amount),
      share: openDue > 0 ? amount / openDue : 0,
    }));

  const rows: OutcomeRow[] = bills.slice(0, 8).map((b) => {
    const overdueDays =
      b.amountDue > 0 && !["draft", "void", "paid", "pending_approval"].includes(b.status)
        ? dayDiff(b.dueDate, today)
        : 0;
    const settled = b.amountDue <= 0 || ["paid", "void", "draft", "pending_approval"].includes(b.status);
    const tag = settled
      ? b.status === "paid"
        ? "Paid"
        : b.status
            .split("_")
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(" ")
      : overdueDays > 0
        ? `Overdue ${overdueDays}d`
        : "Open";
    return {
      primary: b.reference ? `${b.number} · ${b.reference}` : b.number,
      secondary: `Issued ${formatDateShort(b.issueDate)} · due ${formatDateShort(b.dueDate)}${
        b.amountDue > 0 && b.amountDue !== b.total ? ` · ${fmt(b.amountDue)} open` : ""
      }`,
      value: fmt(b.total),
      tag,
      tone: overdueDays > 0 ? "negative" : "neutral",
    };
  });

  const name = briefSupplierName(supplier.name);
  const summary =
    open.length > 0
      ? `${name} has ${fmt(openDue)} open across ${plural(open.length, "invoice")}${
          overdue > 0 ? `, ${fmt(overdue)} of it overdue on ${plural(overdueBills.length, "invoice")}` : " — nothing overdue"
        }.`
      : `${name} is fully settled — ${plural(bills.length, "invoice")} on file, nothing open.`;

  const metrics: OutcomeMetric[] = [
    { label: "Open due", value: fmt(openDue), hint: plural(open.length, "open invoice"), tone: openDue > 0 ? "neutral" : "positive" },
    {
      label: "Overdue",
      value: fmt(overdue),
      hint: overdue > 0 ? `${plural(overdueBills.length, "invoice")} past due` : "nothing overdue",
      tone: overdue > 0 ? "negative" : "positive",
    },
    { label: "Billed · last 90 days", value: fmt(recentTotal), hint: plural(recentBilled.length, "invoice") },
    { label: "Invoices on file", value: String(bills.length), hint: "all statuses" },
  ];

  return {
    kind: "supplier_invoices",
    kicker: "Invoices from a supplier",
    title: name,
    period: `As at ${formatDayLabel(today)}`,
    summary,
    metrics,
    breakdown: agingItems.length > 0 ? { title: "Aging of open balance", items: agingItems } : undefined,
    rows: rows.length > 0 ? { title: `Recent invoices from ${name}`, items: rows } : undefined,
    choices: [
      { label: "Another supplier", outcome: "supplier_invoices", hint: "Back to the supplier list" },
    ],
    prompts: [
      { label: "This month vs last", outcome: "period_compare" },
      { label: "Morning brief", outcome: "morning_brief" },
    ],
    links: [
      { label: "Open bills", href: "/purchases/bills" },
      { label: "Aged payables", href: "/reports/aged-payables" },
    ],
    notes: ["Called an 'invoice from the supplier' here; it is the bill in the books."],
    sources: ["bill", "contact", ...memory.sources],
    currency: org.currency,
  };
}

// ---------------------------------------------------------------------------
// Fallback
// ---------------------------------------------------------------------------

function buildFallbackCard(org: OrgInfo, memory: SusiMemory, today: string, text: string): OutcomeCard {
  const snippet = text.trim().slice(0, 80);
  return {
    kind: "fallback",
    kicker: "SUSI",
    title: "Pick what you need",
    period: formatDayLabel(today),
    summary: `I can pull these outcomes from ${org.name}'s books today. Tap one, or ask for "last night's close", "this month vs last", or "invoices from a supplier".`,
    metrics: [],
    prompts: STARTER_CHIPS,
    notes: snippet ? [`No outcome matched "${snippet}" yet.`] : undefined,
    sources: [...memory.sources],
    currency: org.currency,
  };
}

// ---------------------------------------------------------------------------
// Intent routing (free text -> approved outcome)
// ---------------------------------------------------------------------------

export async function resolveIntent(
  text: string,
  orgId: string
): Promise<{ outcome: OutcomeKind; params?: Record<string, string> }> {
  const clean = text.trim().toLowerCase();
  if (!clean) return { outcome: "fallback" };

  const mentionsSupplierDoc = /\b(invoices?|bills?|suppliers?|vendors?)\b/.test(clean);
  if (mentionsSupplierDoc) {
    const fromMatch = /\b(?:invoices?|bills?)\s+(?:from|for)\s+(.+)$/i.exec(text) ?? /\bfrom\s+(.+)$/i.exec(text);
    const candidate = fromMatch?.[1]?.trim();
    if (candidate) {
      const found = await findSupplierByName(orgId, candidate);
      if (found) return { outcome: "supplier_invoices", params: { supplierId: found.id } };
    }
    // "San Vicente invoices" / "honda bay bills"
    const foundInText = await findSupplierByName(orgId, text);
    if (foundInText) return { outcome: "supplier_invoices", params: { supplierId: foundInText.id } };
  }

  if (/\b(this month|last month|month to date|month-to-date|period|compare|comparison|versus|vs\.?|trend)\b/.test(clean)) {
    return { outcome: "period_compare" };
  }
  if (/\b(last night|lastnight|close|closing|yesterday|sales report|sales)\b/.test(clean)) {
    return { outcome: "last_night_close" };
  }
  if (/\b(morning|brief|start of day|today)\b/.test(clean)) {
    return { outcome: "morning_brief" };
  }
  if (mentionsSupplierDoc) {
    return { outcome: "supplier_invoices" };
  }
  return { outcome: "fallback" };
}

// ---------------------------------------------------------------------------
// Public entry points
// ---------------------------------------------------------------------------

async function context(orgId: string): Promise<{ org: OrgInfo; memory: SusiMemory }> {
  const org = await getOrg(orgId);
  if (!org) throw new Error("Organization not found");
  const memory = await loadSusiMemory(org);
  return { org, memory };
}

function dateParam(params: Record<string, string> | undefined, fallback: string): string {
  const raw = params?.date;
  return isIsoDate(raw) ? raw : fallback;
}

export async function getLastNightClose(
  orgId: string,
  params: Record<string, string> = {}
): Promise<OutcomeCard> {
  const { org, memory } = await context(orgId);
  const today = manilaToday();
  const date = dateParam(params, addDays(today, -1));
  const data = await lastNightData(org, date, today);
  return buildLastNightCard(org, memory, data);
}

export async function getMorningBrief(
  orgId: string,
  userId?: string,
  params: Record<string, string> = {}
): Promise<OutcomeCard> {
  const { org, memory } = await context(orgId);
  const today = dateParam(params, manilaToday());
  const yesterday = addDays(today, -1);
  const [last, cash, payables, billsSoon, taxPeriods, userName] = await Promise.all([
    lastNightData(org, yesterday, today),
    getCashBalances(org.id, yesterday),
    getPayablesOpen(org.id, today),
    getSupplierBillsDueSoon(org.id, today),
    getOpenTaxPeriods(org.id),
    userId ? getUserName(userId) : Promise.resolve(null),
  ]);
  const name = memory.meta.greetingName ?? deriveFirstName(userName);
  return buildMorningBriefCard({ org, memory, today, name, last, cash, payables, billsSoon, taxPeriods });
}

export async function getPeriodCompare(
  orgId: string,
  params: Record<string, string> = {}
): Promise<OutcomeCard> {
  const { org, memory } = await context(orgId);
  const today = dateParam(params, manilaToday());
  const windows = comparisonWindows(today);
  const [cur, prev, curRev, prevRev, curPayroll, prevPayroll] = await Promise.all([
    getLedgerTotals(org.id, windows.current.start, windows.current.end),
    getLedgerTotals(org.id, windows.previous.start, windows.previous.end),
    getRevenueByAccount(org.id, windows.current.start, windows.current.end),
    getRevenueByAccount(org.id, windows.previous.start, windows.previous.end),
    getPayrollCostForRange(org.id, windows.current.start, windows.current.end),
    getPayrollCostForRange(org.id, windows.previous.start, windows.previous.end),
  ]);
  return buildPeriodCompareCard({
    org,
    memory,
    today,
    windows,
    cur,
    prev,
    curMix: groupRevenue(curRev),
    prevMix: groupRevenue(prevRev),
    curPayroll,
    prevPayroll,
  });
}

export async function getSupplierInvoices(
  orgId: string,
  params: Record<string, string> = {}
): Promise<OutcomeCard> {
  const { org, memory } = await context(orgId);
  const today = manilaToday();
  let supplier: { id: string; name: string } | null = null;
  let notFoundName: string | null = null;

  if (params.supplierId) {
    supplier = await getSupplierInfo(org.id, params.supplierId);
    if (!supplier) notFoundName = "that supplier";
  } else if (params.supplierName) {
    supplier = await findSupplierByName(org.id, params.supplierName);
    if (!supplier) notFoundName = params.supplierName;
  }

  if (supplier) {
    const bills = await getSupplierBills(org.id, supplier.id);
    return buildSupplierCard(org, memory, today, supplier, bills);
  }
  const intro = notFoundName ? `I couldn't match "${notFoundName}". ` : "";
  return supplierListCard(org, memory, today, intro);
}

export async function askSusi(orgId: string, userId: string, req: SusiAskRequest): Promise<OutcomeCard> {
  const params = req.params ?? {};
  let outcome: OutcomeKind | undefined = req.outcome && OUTCOME_KINDS.includes(req.outcome) ? req.outcome : undefined;
  let resolvedParams = params;

  if (!outcome && req.text) {
    const routed = await resolveIntent(req.text, orgId);
    outcome = routed.outcome;
    resolvedParams = { ...routed.params, ...params };
  }
  if (!outcome) outcome = "fallback";

  switch (outcome) {
    case "morning_brief":
      return getMorningBrief(orgId, userId, resolvedParams);
    case "last_night_close":
      return getLastNightClose(orgId, resolvedParams);
    case "period_compare":
      return getPeriodCompare(orgId, resolvedParams);
    case "supplier_invoices":
      return getSupplierInvoices(orgId, resolvedParams);
    default: {
      const { org, memory } = await context(orgId);
      return buildFallbackCard(org, memory, manilaToday(), req.text ?? "");
    }
  }
}

function deriveFirstName(userName: string | null): string | null {
  if (!userName) return null;
  const cleaned = userName.replace(/\(.*?\)/g, "").replace(/^100%\s*/i, "").trim();
  const first = cleaned.split(/[\s—–-]+/).filter(Boolean)[0];
  if (!first || /^\d+$/.test(first)) return null;
  return first;
}

function manilaHour(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  return Number(parts.find((p) => p.type === "hour")?.value ?? "9");
}

function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export async function getSusiHome(orgId: string, userId: string): Promise<SusiHome> {
  const { org, memory } = await context(orgId);
  const today = manilaToday();
  const yesterday = addDays(today, -1);
  const [userName, last] = await Promise.all([getUserName(userId), lastNightData(org, yesterday, today)]);
  const name = memory.meta.greetingName ?? deriveFirstName(userName);
  const fmt = money(org.currency);
  const labor = last.payroll.cost;
  const laborPct = last.netSales > 0 ? labor / last.netSales : null;

  let headline: string;
  if (last.receipts.count > 0) {
    headline = `Last night closed at ${fmt(last.netSales)} net${
      laborPct !== null ? ` · labor ${fmt(labor)} (${pctLabel(laborPct)})` : ""
    }. Want the full brief?`;
  } else if (last.netSales !== 0) {
    headline = `Yesterday posted ${fmt(last.netSales)} of revenue with no POS close recorded. Pick what you need.`;
  } else {
    headline = "Pick what you need — I'll pull it from your books.";
  }

  const greeting = `${greetingForHour(manilaHour())}${name ? `, ${name}` : ""}.`;
  const runtime = await resolveSusiAiRuntime(orgId).catch(() => null);
  return {
    greeting,
    headline,
    orgName: org.name,
    today,
    chips: STARTER_CHIPS,
    sources: [...memory.sources],
    ai: {
      tier: runtime?.tier ?? "free",
      label: runtime?.label ?? "SUSI Free",
      ready: runtime?.ready ?? false,
      reason: runtime?.reason,
    },
  };
}
