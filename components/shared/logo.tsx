import { cn } from "@/lib/utils";
import { APP_NAME } from "@/config/brand";

/**
 * Placeholder brand mark: the initials on a solid tile.
 *
 * Deliberately not a designed logo — the brief was to stop shipping another
 * product's identity, not to spend time on art. Swap this one component when a
 * real mark exists; nothing else references a logo path.
 *
 * SVG `<text>` (rather than drawn paths) keeps it legible at every size and
 * needs no font file. `role`/`aria-label` give screen readers the product name
 * instead of reading two letters.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("h-8 w-10", className)}
      role="img"
      aria-label={APP_NAME}
    >
      <rect x="1" y="1" width="38" height="30" rx="7" fill="#059669" />
      <text
        x="20"
        y="22.5"
        textAnchor="middle"
        fontFamily="Helvetica, Arial, sans-serif"
        fontSize="15"
        fontWeight="700"
        letterSpacing="0.5"
        fill="#ffffff"
      >
        PB
      </text>
    </svg>
  );
}
