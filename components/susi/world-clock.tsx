"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

function subscribeToSeconds(onTick: () => void): () => void {
  const id = window.setInterval(onTick, 1000);
  return () => window.clearInterval(id);
}

/** Whole seconds since the epoch; changes once a second. */
function getEpochSecond(): number {
  return Math.floor(Date.now() / 1000);
}

/** Null during SSR/hydration so the server markup matches the first client pass. */
function getServerEpochSecond(): null {
  return null;
}

interface Zone {
  key: string;
  label: string;
  zone: string;
  /** Fixed label for Manila; other zones use the live short zone name. */
  badge?: string;
  primary?: boolean;
}

const ZONES: Zone[] = [
  { key: "manila", label: "Manila", zone: "Asia/Manila", badge: "PHT", primary: true },
  { key: "london", label: "London", zone: "Europe/London" },
  { key: "texas", label: "Texas", zone: "America/Chicago" },
];

function formatTime(now: Date, zone: string): { hms: string; period: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    hms: `${get("hour")}:${get("minute")}:${get("second")}`,
    period: get("dayPeriod"),
  };
}

function formatDate(now: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(now);
}

function zoneAbbr(now: Date, zone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    timeZoneName: "short",
  }).formatToParts(now);
  const abbr = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  // Chrome reports winter London as "GMT+0"; GMT is the familiar label.
  return abbr === "GMT+0" || abbr === "GMT+00:00" ? "GMT" : abbr;
}

/**
 * Compact world clock for the SUSI header: Manila first (default), then
 * London and Texas. 12-hour clock, ticking every second. On phones it is a
 * slim three-column strip inside the header; from tablet up it becomes a
 * single inline row.
 */
export function WorldClock({ className }: { className?: string }) {
  const epochSecond = useSyncExternalStore(subscribeToSeconds, getEpochSecond, getServerEpochSecond);
  const now = epochSecond === null ? null : new Date(epochSecond * 1000);

  return (
    <div
      aria-label="World clock"
      className={cn(
        "grid w-full grid-cols-3 gap-1 rounded-xl bg-muted/40 px-1 py-1 sm:flex sm:items-center sm:justify-center sm:gap-0.5 sm:rounded-full sm:px-2 sm:py-0.5 lg:w-auto lg:border lg:border-border/60 lg:bg-card/60 lg:pr-2.5",
        className
      )}
    >
      {ZONES.map((z) => {
        const time = now ? formatTime(now, z.zone) : null;
        const badge = z.badge ?? (now ? zoneAbbr(now, z.zone) : "");
        return (
          <div
            key={z.key}
            className={cn(
              "flex min-w-0 flex-col items-center rounded-lg px-1 py-0.5 leading-none sm:flex-row sm:items-baseline sm:gap-1.5 sm:rounded-full sm:px-2 sm:py-1",
              z.primary && "bg-emerald-500/[0.10] sm:bg-transparent"
            )}
          >
            <span className="flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground sm:text-[10px]">
              {z.primary && <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />}
              {z.label}
              <span className="hidden font-normal normal-case tracking-normal opacity-70 lg:inline">
                {badge}
              </span>
            </span>
            <span className="mt-0.5 whitespace-nowrap text-[12.5px] font-semibold tabular-nums leading-none sm:mt-0 sm:text-[12px]">
              {time?.hms ?? "--:--:--"}
              <span className="ml-0.5 text-[9px] font-medium text-muted-foreground">
                {time?.period ?? ""}
              </span>
            </span>
            <span className="mt-0.5 truncate text-[10px] leading-none text-muted-foreground sm:mt-0">
              {now ? formatDate(now, z.zone) : "…"}
            </span>
          </div>
        );
      })}
    </div>
  );
}
