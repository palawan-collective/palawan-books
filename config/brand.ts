/**
 * One place for the product's identity.
 *
 * Everything user-facing that used to say "dubbl" reads from here instead, so a
 * second white-label deployment is a change of environment variables rather
 * than a second round of edits through the app.
 *
 * Set these in `.env.local` (or the deployment's environment):
 *
 *   NEXT_PUBLIC_APP_NAME     display name, e.g. "SusiBooks"
 *   NEXT_PUBLIC_APP_TAGLINE  the line under the name, e.g. "Financial Clarity"
 *   NEXT_PUBLIC_APP_URL      public base URL used in metadata and emails
 *   NEXT_PUBLIC_SUPPORT_EMAIL where a customer writes for help
 *   EMAIL_SENDER_DOMAIN      the verified sending domain for transactional mail
 *
 * The defaults are SusiBooks so a fresh clone is correctly branded without
 * configuration. Nothing here changes a database name, a Stripe metadata key or
 * a webhook header: brand ≠ protocol, and renaming those would break paid
 * subscriptions already in flight.
 */

export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME?.trim() || "SusiBooks";

/** The line that sits under the wordmark. Not a legal name, not a claim. */
export const APP_TAGLINE =
  process.env.NEXT_PUBLIC_APP_TAGLINE?.trim() || "Financial Clarity";

/** URL-safe form for file names (backups, exports). */
export const APP_SLUG = APP_NAME.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@merqato.digital";

/**
 * The domain transactional mail is sent from. It must be a domain verified with
 * the mail provider, so it is deliberately separate from APP_URL: changing the
 * branding must not silently change the envelope sender and break delivery.
 */
export const EMAIL_SENDER_DOMAIN = process.env.EMAIL_SENDER_DOMAIN || "dubbl.dev";

/** `SusiBooks <invoices@…>` — display name branded, envelope untouched. */
export function senderAddress(mailbox: string): string {
  return `${APP_NAME} <${mailbox}@${EMAIL_SENDER_DOMAIN}>`;
}
