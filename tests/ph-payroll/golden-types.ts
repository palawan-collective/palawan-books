import type { DayStatus, DayType, DeductionKind, PayslipInput } from "@/lib/ph-payroll/types";

export interface DayChange {
  dayType?: DayType;
  status?: DayStatus;
  late?: number;
  undertime?: number;
  worked?: number;
  night?: number;
}

export type { DayStatus, DayType, DeductionKind, PayslipInput };
