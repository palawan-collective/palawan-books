import type { NextRequest, NextResponse } from "next/server";
import { encode } from "next-auth/jwt";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { member, users } from "@/lib/db/schema";
import { isCafeMotoDemoEnabled } from "@/lib/cafe-moto-demo-config";

export { isCafeMotoDemoEnabled };

export class CafeMotoDemoLoginError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface CafeMotoDemoSession {
  cookieName: string;
  sessionToken: string;
  maxAge: number;
  secure: boolean;
  embed: boolean;
  organizationId: string | null;
  organizationName: string | null;
}

export async function createCafeMotoDemoSession(
  request: NextRequest
): Promise<CafeMotoDemoSession> {
  if (!isCafeMotoDemoEnabled()) {
    throw new CafeMotoDemoLoginError("Not available", 403);
  }

  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new CafeMotoDemoLoginError("AUTH_SECRET is not configured", 500);
  }

  const email = process.env.DEMO_AUTOLOGIN_EMAIL ?? "cafemoto@demo.com";
  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!user) {
    throw new CafeMotoDemoLoginError(
      `Demo user ${email} not found — run the demo seeder first`,
      404
    );
  }

  const membership = await db.query.member.findFirst({
    where: eq(member.userId, user.id),
    with: { organization: true },
  });

  const forwardedProto = request.headers.get("x-forwarded-proto");
  const secure = forwardedProto
    ? forwardedProto === "https"
    : request.nextUrl.protocol === "https:";
  const cookieName = secure
    ? "__Secure-authjs.session-token"
    : "authjs.session-token";
  const maxAge = 30 * 24 * 60 * 60; // Auth.js default session length

  const sessionToken = await encode({
    secret,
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

  return {
    cookieName,
    sessionToken,
    maxAge,
    secure,
    embed: process.env.AUTH_COOKIE_EMBED === "1",
    organizationId: membership?.organization?.id ?? null,
    organizationName: membership?.organization?.name ?? null,
  };
}

export function setCafeMotoDemoCookie(
  response: NextResponse,
  session: CafeMotoDemoSession
): NextResponse {
  response.cookies.set({
    name: session.cookieName,
    value: session.sessionToken,
    httpOnly: true,
    secure: session.secure || session.embed,
    sameSite: session.embed ? "none" : "lax",
    ...(session.embed ? { partitioned: true } : {}),
    path: "/",
    maxAge: session.maxAge,
  });
  return response;
}
