import { NextResponse, type NextRequest } from "next/server";
import {
  CafeMotoDemoLoginError,
  createCafeMotoDemoSession,
  setCafeMotoDemoCookie,
} from "@/lib/cafe-moto-demo-login";

/**
 * Bookmarkable public demo link: /demo/cafe-moto
 *
 * On a dedicated Cafe Moto demo deployment this sets the normal Auth.js
 * session cookie and sends the browser straight to the dashboard. It is
 * first-party and top-level, so it works on any laptop without relying on
 * embedded-preview cookies or client-side sign-in code.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await createCafeMotoDemoSession(request);

    const forwardedProto = request.headers.get("x-forwarded-proto");
    const forwardedHost = request.headers.get("x-forwarded-host");
    const proto = forwardedProto ?? request.nextUrl.protocol.replace(/:$/, "");
    const host = forwardedHost ?? request.headers.get("host") ?? request.nextUrl.host;
    const dashboardUrl = new URL(`${proto}://${host}/dashboard`);

    const response = NextResponse.redirect(dashboardUrl);
    response.headers.set("Cache-Control", "no-store");
    return setCafeMotoDemoCookie(response, session);
  } catch (error) {
    if (error instanceof CafeMotoDemoLoginError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
