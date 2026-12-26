"use client";

import { useState, useEffect } from "react";
import { Logo } from "@/components/shared/logo";
import { APP_NAME } from "@/config/brand";

export function OrgLoader({ children }: { children: React.ReactNode }) {
  const FADE_DURATION_MS = 400;
  const [state, setState] = useState<"loading" | "ready" | "fading">("loading");

  useEffect(() => {
    let isMounted = true;
    let readyTimer: number | null = null;

    const startFadeOut = () => {
      requestAnimationFrame(() => {
        if (!isMounted) return;
        setState("fading");
        readyTimer = window.setTimeout(() => {
          if (isMounted) setState("ready");
        }, FADE_DURATION_MS);
      });
    };

    const fetchOrg = async (): Promise<{ org: { id: string; country: string | null } | null; failed: boolean }> => {
      const storedOrgId = localStorage.getItem("activeOrgId");
      const headers: Record<string, string> = {};
      if (storedOrgId) headers["x-organization-id"] = storedOrgId;
      const res = await fetch("/api/v1/organization", { headers });
      const data = await res.json();
      // Single org response (header was sent)
      const org = data.organization
        // List response (no header) - pick the first org
        ?? data.organizations?.[0];
      return { org: org ?? null, failed: !res.ok && !org };
    };

    (async () => {
      try {
        let { org, failed } = await fetchOrg();

        // A stored activeOrgId can point at an org this user cannot access
        // (left over from another account or a re-seeded database). The API
        // then answers with an error and no org. Drop the stale id and fall
        // back to the user's own organizations, so they are not sent to
        // onboarding while they still have a workspace.
        if (!org && localStorage.getItem("activeOrgId")) {
          localStorage.removeItem("activeOrgId");
          ({ org, failed } = await fetchOrg());
        }

        if (!isMounted) return;

        if (!org) {
          // A network/server failure is not "no organizations": show the app
          // rather than bouncing a signed-in user into the setup wizard.
          if (failed) {
            startFadeOut();
            return;
          }
          // User genuinely has no orgs, redirect to onboarding
          window.location.href = "/onboarding";
          return;
        }

        // Persist resolved org for OAuth users who don't have it set yet
        if (!localStorage.getItem("activeOrgId") && org.id) {
          localStorage.setItem("activeOrgId", org.id);
        }
        if (org.country === null) {
          window.location.href = "/onboarding";
          return;
        }
        startFadeOut();
      } catch {
        startFadeOut();
      }
    })();

    return () => {
      isMounted = false;
      if (readyTimer) window.clearTimeout(readyTimer);
    };
  }, []);

  return (
    <>
      {state !== "ready" && (
        <div
          className={`org-loader-overlay ${state === "fading" ? "org-loader-fade-out" : ""}`}
        >
          <div className="flex flex-col items-center gap-4">
            <Logo className="org-loader-logo h-10 w-auto" />
            <span className="text-sm font-medium tracking-tight text-muted-foreground/60">
              {APP_NAME}
            </span>
          </div>
        </div>
      )}
      {state === "ready" && children}
    </>
  );
}
