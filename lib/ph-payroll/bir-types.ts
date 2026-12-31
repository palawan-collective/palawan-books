/** Types for rules/bir/deadlines.json (ported from buwiz-forms, MIT). */
export interface NonWorkingDay {
  date: string;
  name: string;
  kind: "regularHoliday" | "localHoliday" | "specialNonWorkingDay" | "otherClosure";
  proclamation: string | null;
}

export type DueRule =
  | { type: "dayOfFollowingMonth"; day: number; decemberDay?: number }
  | { type: "dayOfFollowingMonthAfterQuarter"; day: number }
  | { type: "lastDayOfFollowingMonthAfterQuarter" }
  | { type: "fixedInTaxableYear"; quarters: Record<string, [number, number]> }
  | { type: "daysAfterQuarterEnd"; days: number }
  | { type: "followingYearFixed"; month: number; day: number }
  | { type: "followingYearFixedOrLeap"; month: number; day: number; leapDay: number };

export interface DeadlineRule {
  id: string;
  formCodes: string[];
  displayForm: string;
  formName: string;
  cadence: "monthly" | "quarterly" | "annual";
  filingTrigger: "periodEnd" | "event";
  dueRule: DueRule;
  description: string;
  sourceRef: string;
  status: "confirmed-by-source" | "unconfirmed";
}
