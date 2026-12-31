import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalFormCode,
  nextWorkingDay,
  resolveDeadlinesForForm,
  upcomingBirDeadlines,
} from "@/lib/ph-payroll/bir-calendar";
import {
  isOfficialRdo,
  officialTinCheckCode,
  validateBirPreparation,
  validatePhPhone,
  validateTin14,
} from "@/lib/ph-payroll/bir-validation";

const VALID_TIN = "01055805400000";
const VALID_RDO = "001";

test("canonical form codes normalize dashed BIR names", () => {
  assert.equal(canonicalFormCode("1601-C"), "1601C");
  assert.equal(canonicalFormCode("2550Q"), "2550Q");
  assert.equal(canonicalFormCode("1604-C"), "1604C");
});

test("deadline rules match buwiz statutory dates and weekend/holiday rollover", () => {
  // 1601-C December period → Jan 15 of the following year (buwiz build_rules).
  const c1601 = resolveDeadlinesForForm("1601-C", 2026);
  assert.equal(c1601.length, 12);
  assert.equal(c1601[11].statutoryDate, "2027-01-15");
  assert.equal(c1601[11].dueDate, "2027-01-15");
  // April 2026 period → May 10, 2026 is Sunday → Monday May 11.
  assert.equal(c1601[3].statutoryDate, "2026-05-10");
  assert.equal(c1601[3].dueDate, "2026-05-11");
  assert.equal(c1601[3].status, "Weekend Adjusted");

  // 2550Q: 25th of the month after the quarter; Q4 2026 → Jan 25, 2027.
  const q2550 = resolveDeadlinesForForm("2550Q", 2026);
  assert.deepEqual(
    q2550.map((d) => d.statutoryDate),
    ["2026-04-25", "2026-07-25", "2026-10-25", "2027-01-25"]
  );
  assert.equal(q2550[0].dueDate, "2026-04-27"); // Apr 25 2026 is Saturday

  // 1701Q: Q1 May 15, Q2 Aug 15, Q3 Nov 15 (no Q4).
  assert.deepEqual(
    resolveDeadlinesForForm("1701Q", 2026).map((d) => d.statutoryDate),
    ["2026-05-15", "2026-08-15", "2026-11-15"]
  );

  // 1604-C: Jan 31 following year.
  assert.equal(resolveDeadlinesForForm("1604-C", 2026)[0].statutoryDate, "2027-01-31");

  // 2316 BIR copy: Feb 28, or Feb 29 in a leap year.
  assert.equal(resolveDeadlinesForForm("2316", 2026)[0].statutoryDate, "2027-02-28");
  assert.equal(resolveDeadlinesForForm("2316", 2027)[0].statutoryDate, "2028-02-29");

  // 2307 issuance: 20th after quarter close (unconfirmed by buwiz).
  const q2307 = resolveDeadlinesForForm("2307", 2026);
  assert.equal(q2307[0].statutoryDate, "2026-04-20");
  assert.equal(q2307[0].statusConfirmed, "unconfirmed");

  // 2026 holiday adjustment: May 1 (Labor Day) is not a working day.
  assert.equal(nextWorkingDay("2026-05-01").status, "Holiday Adjusted");
  assert.equal(nextWorkingDay("2026-05-01").date, "2026-05-04");

  const next = upcomingBirDeadlines("2550Q", { todayIso: "2026-12-31", count: 2 });
  assert.equal(next[0].dueDate, "2027-01-25");
  assert.equal(next[0].daysUntil, 25);
});

test("TIN check digit and shared validation match buwiz vectors", () => {
  for (const valid of ["010558054", "747000872", "564539832", "473622146"]) {
    assert.equal(officialTinCheckCode(valid), 0, valid);
  }
  for (const invalid of ["527104586", "257627256", "999999999", "000000000"]) {
    assert.equal(officialTinCheckCode(invalid), 1, invalid);
  }
  assert.equal(officialTinCheckCode("12345678"), 2);
  assert.equal(officialTinCheckCode(""), 0);
  assert.equal(validateTin14(VALID_TIN), true);
  assert.equal(validateTin14("01055805500000"), false);
  assert.equal(isOfficialRdo(VALID_RDO), true);
  assert.equal(isOfficialRdo("000"), false);
  assert.equal(validatePhPhone("09171234567"), true);
  assert.equal(validatePhPhone("not-a-phone"), false);
});

test("form preparation validation stops at the first official error", () => {
  const today = "2026-12-31";
  const base = {
    tin: VALID_TIN,
    rdoCode: VALID_RDO,
    taxpayerName: "Sample Trading Corp",
    address: "El Nido, Palawan",
    zip: "5313",
    phone: "09171234567",
    email: "books@example.com",
    returnYear: 2026,
    yearType: "Calendar",
    quarter: 4,
  };

  const ok = validateBirPreparation("1601-C", { ...base, returnMonth: 12, withholdingAgentName: "Sample Trading Corp" }, today);
  assert.equal(ok.valid, true, JSON.stringify(ok.errors));

  const oldYear = validateBirPreparation("1601-C", { ...base, returnYear: 2017 }, today);
  assert.equal(oldYear.valid, false);
  assert.equal(oldYear.errors[0].message, "Please file using the old version of the form.");

  const badTin = validateBirPreparation("2550Q", { ...base, tin: "01055805500001" }, today);
  assert.equal(badTin.valid, false);
  assert.equal(badTin.errors[0].message, "You have entered an incorrect TIN");

  const badRdo = validateBirPreparation("2550Q", { ...base, rdoCode: "000" }, today);
  assert.equal(badRdo.valid, false);
  assert.equal(badRdo.errors[0].message, "Please enter a valid RDO Code on Item 7.");

  const future = validateBirPreparation("2550Q", { ...base, returnPeriodEnd: "2027-01-01" }, today);
  assert.equal(future.valid, false);
  assert.equal(future.errors[0].message, "Should not accept advance filing.");

  const badSchedule = validateBirPreparation(
    "1601-C",
    {
      ...base,
      returnMonth: 12,
      withholdingAgentName: "Sample Trading Corp",
      scheduleRows: [{ monthYear: "13/2026" }],
    },
    today
  );
  assert.equal(badSchedule.valid, false);
  assert.match(badSchedule.errors[0].message, /Format is mm\/yyyy/);

  const cert = validateBirPreparation("2307", {}, today);
  assert.equal(cert.valid, true);
  assert.equal(cert.formSpec?.ruleCount, 0);
});
