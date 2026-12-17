import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  birDueDate,
  comparisonWindows,
  dayDiff,
  daysBetweenInclusive,
  formatDayLabel,
  formatRangeLabel,
  isIsoDate,
  manilaToday,
} from "../lib/susi/dates";

test("addDays and dayDiff cross month and year boundaries", () => {
  assert.equal(addDays("2026-12-17", -1), "2026-12-16");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
  assert.equal(dayDiff("2026-12-17", "2026-12-24"), 7);
  assert.equal(daysBetweenInclusive("2026-12-01", "2026-12-16"), 16);
});

test("isIsoDate only accepts YYYY-MM-DD", () => {
  assert.equal(isIsoDate("2026-12-16"), true);
  assert.equal(isIsoDate("2026-12-16T00:00:00Z"), false);
  assert.equal(isIsoDate(undefined), false);
});

test("manilaToday uses Asia/Manila, not UTC", () => {
  // 2026-12-17 16:30 UTC is already 2026-12-18 00:30 in Manila (UTC+8).
  assert.equal(manilaToday(new Date("2026-12-17T16:30:00Z")), "2026-12-18");
  assert.equal(manilaToday(new Date("2026-12-17T15:59:00Z")), "2026-12-17");
});

test("comparisonWindows compares month-to-date with the same days last month", () => {
  const w = comparisonWindows("2026-12-17");
  assert.deepEqual(w.current, { start: "2026-12-01", end: "2026-12-16" });
  assert.deepEqual(w.previous, { start: "2026-11-01", end: "2026-11-16" });
});

test("comparisonWindows clamps to the previous month's length", () => {
  const w = comparisonWindows("2026-03-31");
  assert.deepEqual(w.current, { start: "2026-03-01", end: "2026-03-30" });
  assert.deepEqual(w.previous, { start: "2026-02-01", end: "2026-02-28" });
});

test("comparisonWindows on the 1st compares the last two full months", () => {
  const w = comparisonWindows("2027-01-01");
  assert.deepEqual(w.current, { start: "2026-12-01", end: "2026-12-31" });
  assert.deepEqual(w.previous, { start: "2026-11-01", end: "2026-11-30" });
});

test("date labels read the way a business owner says them", () => {
  assert.equal(formatDayLabel("2026-12-16"), "Wed, 16 Dec 2026");
  assert.equal(formatRangeLabel("2026-12-01", "2026-12-16"), "1–16 Dec 2026");
  assert.equal(formatRangeLabel("2026-11-28", "2026-12-16"), "28 Nov – 16 Dec 2026");
  assert.equal(formatRangeLabel("2026-12-16", "2026-12-16"), "16 Dec 2026");
  assert.equal(formatRangeLabel("2026-12-30", "2027-01-02"), "30 Dec 2026 – 2 Jan 2027");
});

test("birDueDate returns the 2550Q deadline or null for other periods", () => {
  assert.equal(
    birDueDate({ name: "2026-Q4 VAT (2550Q)", endDate: "2026-12-31", type: "quarterly" }),
    "2027-01-25"
  );
  assert.equal(
    birDueDate({ name: "2026-Q1 VAT (2550Q)", endDate: "2026-03-31", type: "quarterly" }),
    "2026-04-25"
  );
  assert.equal(birDueDate({ name: "2026-12 Withholding", endDate: "2026-12-31", type: "monthly" }), null);
  assert.equal(birDueDate({ name: "2026 Annual ITR", endDate: "2026-12-31", type: "annual" }), null);
});
