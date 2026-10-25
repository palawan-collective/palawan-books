import { redirect } from "next/navigation";

/**
 * `/settings/organization` is the address BIR messages point at, but the
 * organization form has always lived at `/settings`. This redirects rather than
 * duplicating a 700-line form that would immediately drift out of step.
 */
export default function OrganizationSettingsRedirect() {
  redirect("/settings");
}
