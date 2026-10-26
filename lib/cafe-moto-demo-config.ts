/**
 * Cafe Moto demo entry is available in exactly two situations:
 *
 * 1. A local/presentation sandbox with DEMO_AUTOLOGIN=1 outside production.
 * 2. A dedicated public demo deployment with CAFE_MOTO_DEMO_ENABLED=1.
 *
 * The second flag is deliberately separate: setting it on the real customer
 * deployment would let anyone with the demo URL enter the seeded Cafe Moto
 * organization. Use it only on an isolated demo stack/database.
 */
export function isCafeMotoDemoEnabled(): boolean {
  return (
    process.env.CAFE_MOTO_DEMO_ENABLED === "1" ||
    (process.env.DEMO_AUTOLOGIN === "1" && process.env.NODE_ENV !== "production")
  );
}
