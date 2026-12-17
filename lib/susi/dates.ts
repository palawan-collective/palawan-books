/**
 * Date helpers for SUSI outcomes. All calendar dates are Asia/Manila and are
 * passed around as ISO `YYYY-MM-DD` strings (matching `journal_entry.date`).
 */
export const MANILA_TZ = "Asia/Manila";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function manilaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MANILA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export interface DateParts {
  year: number;
  month: number; // 1-12
  day: number;
}

export function parseIso(iso: string): DateParts {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
}

function toUtcMs(iso: string): number {
  const { year, month, day } = parseIso(iso);
  return Date.UTC(year, month - 1, day);
}

function fromUtcMs(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(iso: string, days: number): string {
  return fromUtcMs(toUtcMs(iso) + days * 86_400_000);
}

/** Inclusive day count between two ISO dates (from <= to). */
export function daysBetweenInclusive(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86_400_000) + 1;
}

/** Signed day difference: to - from. */
export function dayDiff(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86_400_000);
}

export function daysInMonthOf(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function firstOfMonth(iso: string): string {
  const { year, month } = parseIso(iso);
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export function lastOfMonth(year: number, month: number): string {
  const d = daysInMonthOf(year, month);
  return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Shift a (year, month) pair by whole months; month is 1-based. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** `Tue, 16 Dec 2026` */
export function formatDayLabel(iso: string): string {
  const { year, month, day } = parseIso(iso);
  const weekday = WEEKDAYS[new Date(toUtcMs(iso)).getUTCDay()];
  return `${weekday}, ${day} ${MONTHS[month - 1]} ${year}`;
}

/** `16 Dec 2026` */
export function formatDateShort(iso: string): string {
  const { year, month, day } = parseIso(iso);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** `1–16 Dec 2026`, `28 Nov – 16 Dec 2026`, or a single day when equal. */
export function formatRangeLabel(start: string, end: string): string {
  if (start === end) return formatDateShort(start);
  const s = parseIso(start);
  const e = parseIso(end);
  if (s.year === e.year && s.month === e.month) {
    return `${s.day}–${e.day} ${MONTHS[e.month - 1]} ${e.year}`;
  }
  if (s.year === e.year) {
    return `${s.day} ${MONTHS[s.month - 1]} – ${e.day} ${MONTHS[e.month - 1]} ${e.year}`;
  }
  return `${formatDateShort(start)} – ${formatDateShort(end)}`;
}

/**
 * Current-vs-previous comparison windows for "this period vs last".
 * - Normally: 1st of this month through yesterday, vs the same number of days
 *   in the previous month (clamped to that month's length).
 * - On the 1st of a month (no days elapsed yet): last full month vs the full
 *   month before it.
 */
export function comparisonWindows(todayIso: string): {
  current: { start: string; end: string };
  previous: { start: string; end: string };
} {
  const { year, month, day } = parseIso(todayIso);
  if (day <= 1) {
    const prev = shiftMonth(year, month, -1);
    const prevPrev = shiftMonth(year, month, -2);
    return {
      current: { start: `${prev.year}-${String(prev.month).padStart(2, "0")}-01`, end: lastOfMonth(prev.year, prev.month) },
      previous: { start: `${prevPrev.year}-${String(prevPrev.month).padStart(2, "0")}-01`, end: lastOfMonth(prevPrev.year, prevPrev.month) },
    };
  }
  const days = day - 1;
  const prev = shiftMonth(year, month, -1);
  const prevLast = Math.min(days, daysInMonthOf(prev.year, prev.month));
  const prevYm = `${prev.year}-${String(prev.month).padStart(2, "0")}`;
  const curYm = `${year}-${String(month).padStart(2, "0")}`;
  return {
    current: { start: `${curYm}-01`, end: `${curYm}-${String(days).padStart(2, "0")}` },
    previous: { start: `${prevYm}-01`, end: `${prevYm}-${String(prevLast).padStart(2, "0")}` },
  };
}

/** Statutory deadline helper for the tax periods SUSI shows (v1: quarterly 2550Q). */
export function birDueDate(period: { name: string; endDate: string; type: string }): string | null {
  if (period.type !== "quarterly") return null;
  if (!/2550Q|VAT/i.test(period.name)) return null;
  const { year, month } = parseIso(period.endDate);
  const next = shiftMonth(year, month, 1);
  return `${next.year}-${String(next.month).padStart(2, "0")}-25`;
}
