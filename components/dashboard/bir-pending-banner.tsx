"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { isBirCompliant } from "@/lib/bir/compliance";

interface ComplianceOrg {
  tin?: string | null;
  bir2303Url?: string | null;
  isBirVerified?: boolean | null;
}

/**
 * Red banner shown across the dashboard while the organization is unverified.
 *
 * Deliberately client-side: it must appear on every page without making every
 * server component aware of BIR state, and it re-reads the org on mount so
 * verifying in Settings clears it on the next navigation.
 *
 * The banner is informational, the API lockdown is the actual gate — a user who
 * dismisses or never scrolls past this still cannot finalize an invoice.
 */
export function BirPendingBanner() {
  const [org, setOrg] = useState<ComplianceOrg | null>(null);

  useEffect(() => {
    const orgId = localStorage.getItem("activeOrgId");
    const headers: Record<string, string> = {};
    if (orgId) headers["x-organization-id"] = orgId;

    fetch("/api/v1/organization", { headers })
      .then((r) => r.json())
      .then((data) => {
        const found = data.organization ?? data.organizations?.[0];
        if (found) setOrg(found);
      })
      .catch(() => {});
  }, []);

  if (!org || isBirCompliant(org)) return null;

  return (
    <div
      role="alert"
      className="mb-4 flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 dark:border-red-900/60 dark:bg-red-950/40"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" />
      <div className="text-sm">
        <p className="font-semibold text-red-800 dark:text-red-200">
          BIR verification pending
        </p>
        <p className="mt-0.5 text-red-700/90 dark:text-red-200/80">
          You can create draft invoices, but finalizing, printing and the BIR
          reports stay locked until your BIR Form 2303 (Certificate of
          Registration) is uploaded and verified.
        </p>
        <Link
          href="/settings"
          className="mt-1 inline-block font-medium text-red-800 underline underline-offset-2 dark:text-red-200"
        >
          Go to BIR registration settings
        </Link>
      </div>
    </div>
  );
}
