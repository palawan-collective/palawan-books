import { NextResponse, type NextRequest } from "next/server";
import {
  CafeMotoDemoLoginError,
  createCafeMotoDemoSession,
  setCafeMotoDemoCookie,
} from "@/lib/cafe-moto-demo-login";

/**
 * One-click Cafe Moto demo entry — no password.
 *
 * Hard-gated by isCafeMotoDemoEnabled(): local DEMO_AUTOLOGIN outside
 * production, or CAFE_MOTO_DEMO_ENABLED on a dedicated public demo stack.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await createCafeMotoDemoSession(request);
    const response = NextResponse.json({
      organizationId: session.organizationId,
      organizationName: session.organizationName,
    });
    return setCafeMotoDemoCookie(response, session);
  } catch (error) {
    if (error instanceof CafeMotoDemoLoginError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
