import { SusiHomeView } from "@/components/susi/susi-home";

/**
 * SUSI's front door: a blank canvas with outcomes, not a module dashboard.
 * The full books live one click away at /dashboard/classic ("Open books").
 */
export default function DashboardPage() {
  return <SusiHomeView />;
}
