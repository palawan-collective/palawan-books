import { NextResponse } from "next/server";
import { isDemoLoginEnabled, resolveDemoOwner } from "@/lib/demo/demo-owner";

/**
 * Tells /sign-in which mock-data workspace to open. No password is returned:
 * the sign-in page completes the session through the credentials provider's
 * `demo` flag, which re-checks the same server-side gate.
 *
 * Off unless SUSI_DEMO_LOGIN=1. See lib/demo/demo-owner.ts.
 */
export async function GET() {
  if (!isDemoLoginEnabled()) {
    return NextResponse.json({ error: "Demo login is not enabled" }, { status: 404 });
  }
  const resolved = await resolveDemoOwner();
  if (!resolved) {
    return NextResponse.json({ error: "Demo organization not found" }, { status: 404 });
  }
  return NextResponse.json({
    email: resolved.owner.email,
    demo: true,
    organizationId: resolved.org.id,
    organizationName: resolved.org.name,
  });
}
