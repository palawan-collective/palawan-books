import Image from "next/image";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/config/brand";

/**
 * The brand mark: shield, keyhole, open book — `/public/logo-mark.png`.
 *
 * One component owns the logo path, so swapping in the vectorised SVG later is
 * a change here and nowhere else. It is a square mark (no wordmark): every
 * surface that shows it prints `APP_NAME` next to it, and the full lockup with
 * the wordmark and tagline lives in `/public/logo.png` for email headers and
 * share cards.
 *
 * `alt` is the product name rather than "logo": a screen reader should hear
 * "SusiBooks", not "image".
 */
export function Logo({ className }: { className?: string }) {
  return (
    <Image
      src="/logo-mark.png"
      alt={APP_NAME}
      width={256}
      height={256}
      className={cn("h-8 w-8 shrink-0 object-contain", className)}
    />
  );
}

/**
 * The full lockup — mark, wordmark and tagline — for places that have room for
 * it: email headers and the sign-in screens.
 */
export function LogoLockup({ className }: { className?: string }) {
  return (
    <Image
      src="/logo.png"
      alt={APP_NAME}
      width={516}
      height={512}
      className={cn("h-20 w-auto object-contain", className)}
    />
  );
}
