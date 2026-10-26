import { NextResponse, type NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { member, users } from "@/lib/db/schema";

/**
 * One-click demo entry — NO password.
 *
 * For client demos/presentations of a seeded demo organization, where typing
 * credentials into an embedded preview is needless friction. Mints a normal
 * Auth.js session cookie for the demo owner and lets the sign-in page walk
 * straight into the dashboard.
 *
 * Hard-gated: requires DEMO_AUTOLOGIN=1 and refuses to run in production.
 * Never enable on a real deployment — anyone with the URL gets in.
 */
export async function POST(request: NextRequest) {
  if (process.env.DEMO_AUTOLOGIN !== "1" || process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not available" }, { status: 403 });
  }

  const email = process.env.DEMO_AUTOLOGIN_EMAIL ?? "cafemoto@demo.com";
  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!user) {
    return NextResponse.json(
      { error: `Demo user ${email} not found — run the demo seeder first` },
      { status: 404 }
    );
  }

  const membership = await db.query.member.findFirst({
    where: eq(member.userId, user.id),
    with: { organization: true },
  });

  const forwardedProto = request.headers.get("x-forwarded-proto");
  const secure = forwardedProto ? forwardedProto === "https" : request.nextUrl.protocol === "https:";
  const cookieName = secure ? "__Secure-authjs.session-token" : "authjs.session-token";
  const maxAge = 30 * 24 * 60 * 60; // Auth.js default session length

  const sessionToken = await encode({
    secret: process.env.AUTH_SECRET!,
    salt: cookieName,
    maxAge,
    token: {
      id: user.id,
      sub: user.id,
      name: user.name,
      email: user.email,
      picture: user.image,
      iat: Math.floor(Date.now() / 1000),
    },
  });

  const embed = process.env.AUTH_COOKIE_EMBED === "1";
  const res = NextResponse.json({
    organizationId: membership?.organization?.id ?? null,
    organizationName: membership?.organization?.name ?? null,
  });
  res.cookies.set({
    name: cookieName,
    value: sessionToken,
    httpOnly: true,
    secure: secure || embed,
    sameSite: embed ? "none" : "lax",
    ...(embed ? { partitioned: true } : {}),
    path: "/",
    maxAge,
  });
  return res;
}
