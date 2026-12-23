import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string;
  change?: string;
  changeType?: "positive" | "negative" | "neutral";
  icon: LucideIcon;
  sparklineData?: number[];
  className?: string;
}

function Sparkline({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const w = 80;
  const h = 24;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / range) * h;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-5 w-16 shrink-0 sm:h-6 sm:w-20">
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-emerald-500"
      />
    </svg>
  );
}

export function StatCard({
  title,
  value,
  change,
  changeType = "neutral",
  icon: Icon,
  sparklineData,
  className,
}: StatCardProps) {
  return (
    <div className={cn("min-w-0 rounded-lg border bg-card p-3 sm:p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium uppercase leading-tight tracking-wide text-muted-foreground sm:text-[12px]">
          {title}
        </p>
        <Icon className="size-4 shrink-0 text-muted-foreground/50" />
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="break-words font-mono text-base font-bold leading-tight tracking-tight tabular-nums sm:text-xl">
            {value}
          </p>
          {change && (
            <p
              className={cn(
                "text-[11px] font-medium leading-snug sm:text-xs",
                changeType === "positive" &&
                  "text-emerald-600 dark:text-emerald-400",
                changeType === "negative" && "text-red-600 dark:text-red-400",
                changeType === "neutral" && "text-muted-foreground"
              )}
            >
              {change}
            </p>
          )}
        </div>
        {sparklineData && (
          <div className="hidden sm:block">
            <Sparkline data={sparklineData} />
          </div>
        )}
      </div>
    </div>
  );
}
