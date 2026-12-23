"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  countdownLabel,
  deadlineDateParts,
  formatDeadlineDate,
  formatDeadlineDateLong,
  manilaTodayIso,
  TAX_PORTAL_URL,
  upcomingDeadlines,
  type TaxCadence,
  type TaxDeadlineOccurrence,
} from "@/lib/tax/deadlines";

type TabKey = "upcoming" | TaxCadence;

const TABS: { key: TabKey; label: string }[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "monthly", label: "Monthly" },
  { key: "quarterly", label: "Quarterly" },
  { key: "annual", label: "Annual" },
];

function relativeTone(daysUntil: number): string {
  if (daysUntil <= 0) return "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300";
  if (daysUntil <= 7) return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  return "border-border bg-muted/60 text-muted-foreground";
}

function DateBadge({ occurrence }: { occurrence: TaxDeadlineOccurrence }) {
  const { month, day, weekday } = deadlineDateParts(occurrence.dueDate);
  return (
    <div className="flex w-12 shrink-0 flex-col items-center rounded-xl border border-border/70 bg-background/50 px-1 py-1.5 text-center sm:w-16 sm:py-2">
      <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        {month}
      </span>
      <span className="text-base font-semibold leading-tight tabular-nums sm:text-xl">
        {day}
      </span>
      <span className="text-[10px] text-muted-foreground">{weekday}</span>
    </div>
  );
}

function DeadlineRow({ occurrence }: { occurrence: TaxDeadlineOccurrence }) {
  return (
    <li className="flex items-start gap-2.5 py-3.5 sm:gap-4">
      <DateBadge occurrence={occurrence} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold leading-snug text-emerald-700 dark:text-emerald-300 sm:text-[10px]">
            {occurrence.form}
          </span>
          {occurrence.quarter && (
            <span className="rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:text-[10px]">
              {occurrence.quarter}
            </span>
          )}
          <span
            className={cn(
              "whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium sm:text-[10px]",
              relativeTone(occurrence.daysUntil)
            )}
          >
            {countdownLabel(occurrence.daysUntil)}
          </span>
          {occurrence.adjusted && (
            <span
              title={`Statutory date ${formatDeadlineDate(occurrence.statutoryDate)} fell on a weekend — moved to the next working day.`}
              className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium leading-snug text-amber-700 dark:text-amber-300 sm:text-[10px]"
            >
              Weekend → next working day
            </span>
          )}
        </div>
        <p className="mt-1 break-words text-sm font-medium leading-snug">{occurrence.title}</p>
        <p className="mt-0.5 break-words text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
          {occurrence.description}
        </p>
        <p className="mt-1 break-words text-xs leading-snug text-muted-foreground/80 sm:text-[11px]">
          {occurrence.who}
        </p>
        {occurrence.note && (
          <p className="mt-1 break-words text-xs leading-snug text-amber-700 dark:text-amber-400 sm:text-[11px]">
            {occurrence.note}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * BIR tax reminder list for the SUSI home page. One responsive list layout
 * that stays identical on mobile, tablet and desktop — no horizontal scroll.
 */
export function TaxDeadlines() {
  const [todayIso, setTodayIso] = useState<string>(() => manilaTodayIso());
  const [tab, setTab] = useState<TabKey>("upcoming");
  const [showAll, setShowAll] = useState(false);

  // Keep "today" fresh if the page stays open past midnight.
  useEffect(() => {
    const id = window.setInterval(() => setTodayIso(manilaTodayIso()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const occurrences = useMemo(() => upcomingDeadlines(todayIso), [todayIso]);
  const next = occurrences[0];

  const counts: Record<TabKey, number> = useMemo(
    () => ({
      upcoming: occurrences.length,
      monthly: occurrences.filter((o) => o.cadence === "monthly").length,
      quarterly: occurrences.filter((o) => o.cadence === "quarterly").length,
      annual: occurrences.filter((o) => o.cadence === "annual").length,
    }),
    [occurrences]
  );

  const list = useMemo(
    () => (tab === "upcoming" ? occurrences : occurrences.filter((o) => o.cadence === tab)),
    [occurrences, tab]
  );

  const limit = tab === "upcoming" ? 8 : 6;
  const visible = showAll ? list : list.slice(0, limit);

  return (
    <section
      aria-labelledby="tax-deadlines-title"
      className="mt-8 rounded-2xl border bg-card p-3.5 shadow-sm sm:mt-14 sm:rounded-3xl sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground sm:text-[10px]">
            <CalendarDays className="size-3" />
            BIR compliance
          </p>
          <h2
            id="tax-deadlines-title"
            className="mt-1.5 text-lg font-semibold tracking-tight sm:text-2xl"
          >
            Tax reminders
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
            Recurring Philippine tax deadlines · dates in Manila time (PHT)
          </p>
        </div>
        <a
          href={TAX_PORTAL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-background/50 px-3 py-1.5 text-xs font-medium text-foreground/80 transition-colors hover:bg-muted/60"
        >
          BIR Tax Reminder
          <ExternalLink className="size-3.5" />
        </a>
      </header>

      {next && (
        <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3 sm:gap-3.5">
            <DateBadge occurrence={next} />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-300 sm:text-[10px]">
                Next deadline
              </p>
              <p className="mt-1 text-sm font-semibold leading-snug sm:text-[15px]">
                {next.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {next.form}
                {next.quarter ? ` · ${next.quarter}` : ""} ·{" "}
                {formatDeadlineDateLong(next.dueDate)}
              </p>
            </div>
          </div>
          <span
            className={cn(
              "shrink-0 self-start whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold sm:self-center",
              relativeTone(next.daysUntil)
            )}
          >
            {countdownLabel(next.daysUntil)}
          </span>
        </div>
      )}

      <div
        role="tablist"
        aria-label="Filter tax deadlines"
        className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mt-5 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(t.key);
                setShowAll(false);
              }}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "border-foreground bg-foreground text-background"
                  : "bg-background/50 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
            >
              {t.label}
              <span className={cn("text-[11px] tabular-nums sm:text-[10px]", active ? "opacity-70" : "opacity-60")}>
                {counts[t.key]}
              </span>
            </button>
          );
        })}
      </div>

      <ul className="mt-1 divide-y divide-border/70">
        {visible.map((occurrence) => (
          <DeadlineRow key={`${occurrence.id}-${occurrence.dueDate}`} occurrence={occurrence} />
        ))}
      </ul>

      {list.length > limit && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border bg-background/50 px-4 py-2 text-xs font-medium text-foreground/80 transition-colors hover:bg-muted/60"
          >
            {showAll ? (
              <>
                <ChevronUp className="size-3.5" />
                Show fewer
              </>
            ) : (
              <>
                <ChevronDown className="size-3.5" />
                Show all {list.length} deadlines
              </>
            )}
          </button>
        </div>
      )}

      <div className="mt-5 space-y-2 rounded-2xl border border-border/70 bg-background/40 p-3.5 text-xs leading-relaxed text-muted-foreground sm:p-4 sm:text-[11px]">
        <p className="flex gap-2">
          <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/70" />
          <span>
            <span className="font-medium text-foreground/80">Weekend &amp; holiday rule:</span> if
            a due date falls on a weekend or declared holiday, it moves to the next working day.
            Weekend dates above are already moved; declared holidays are not.
          </span>
        </p>
        <p className="pl-5.5">
          <span className="font-medium text-foreground/80">Late filing:</span> 25% surcharge,
          12% annual interest and a compromise penalty — 10% surcharge and 6% interest for micro
          and small taxpayers under the EOPT Act.
        </p>
        <p className="pl-5.5">
          <span className="font-medium text-foreground/80">Always confirm:</span> the BIR may
          extend deadlines through a Revenue Memorandum Circular (RMC). Cross-check the{" "}
          <a
            href={TAX_PORTAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-600 dark:text-emerald-400"
          >
            BIR Tax Reminder portal
          </a>{" "}
          before filing. Q4 individual (1701Q) and corporate (1702Q) returns are covered by the
          Annual ITR due April 15.
        </p>
      </div>
    </section>
  );
}
