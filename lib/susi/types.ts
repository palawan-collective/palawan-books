export type OutcomeKind =
  | "morning_brief"
  | "last_night_close"
  | "period_compare"
  | "supplier_invoices"
  | "fallback";

export type Tone = "positive" | "negative" | "neutral";

export interface OutcomeMetric {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
}

export interface OutcomeBreakdownItem {
  label: string;
  value: string;
  /** 0..1 share for the bar width when applicable. */
  share?: number;
  hint?: string;
}

export interface OutcomeRow {
  primary: string;
  secondary?: string;
  meta?: string;
  value?: string;
  tag?: string;
  tone?: Tone;
}

/** A button that asks SUSI for another outcome (chips, follow-ups, pickers). */
export interface OutcomePrompt {
  label: string;
  outcome: OutcomeKind;
  params?: Record<string, string>;
  hint?: string;
}

export interface OutcomeLink {
  label: string;
  href: string;
}

export interface OutcomeCard {
  kind: OutcomeKind;
  kicker: string;
  title: string;
  period: string;
  summary: string;
  metrics: OutcomeMetric[];
  breakdown?: { title: string; items: OutcomeBreakdownItem[] };
  rows?: { title: string; items: OutcomeRow[] };
  choices?: OutcomePrompt[];
  prompts?: OutcomePrompt[];
  links?: OutcomeLink[];
  notes?: string[];
  sources: string[];
  currency: string;
}

export interface SusiHomeAi {
  tier: "free" | "byok" | "local";
  label: string;
  ready: boolean;
  reason?: string;
}

export interface SusiHome {
  greeting: string;
  headline: string;
  orgName: string;
  today: string;
  chips: OutcomePrompt[];
  sources: string[];
  /** Which model currently powers free-text chat (the chip outcomes stay deterministic). */
  ai: SusiHomeAi;
}

export interface SusiAskRequest {
  outcome?: OutcomeKind;
  params?: Record<string, string>;
  text?: string;
}

export const OUTCOME_KINDS: OutcomeKind[] = [
  "morning_brief",
  "last_night_close",
  "period_compare",
  "supplier_invoices",
  "fallback",
];

export const STARTER_CHIPS: OutcomePrompt[] = [
  { label: "Morning brief", outcome: "morning_brief", hint: "Cash, yesterday, receivables, BIR" },
  { label: "Last night's close", outcome: "last_night_close", hint: "Net sales, labor, invoices" },
  { label: "This month vs last", outcome: "period_compare", hint: "Revenue, profit, labor" },
  { label: "Invoices from a supplier", outcome: "supplier_invoices", hint: "Pick a supplier" },
];
