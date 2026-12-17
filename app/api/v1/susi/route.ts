import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/api/auth-context";
import { requireRole } from "@/lib/api/require-role";
import { handleError } from "@/lib/api/response";
import { askSusi, getSusiHome } from "@/lib/susi/outcomes";
import { OUTCOME_KINDS, type SusiAskRequest } from "@/lib/susi/types";

/**
 * SUSI outcomes — the blank-canvas home behind /dashboard.
 *
 * GET  returns the greeting, last-night headline and starter chips.
 * POST takes `{ outcome, params }` (chip/picker) or `{ text }` (free text) and
 * returns one finished outcome card computed from the org's books.
 */
export async function GET(request: Request) {
  try {
    const ctx = await getAuthContext(request);
    requireRole(ctx, "view:data");
    const home = await getSusiHome(ctx.organizationId, ctx.userId);
    return NextResponse.json(home);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await getAuthContext(request);
    requireRole(ctx, "view:data");
    const body = (await request.json().catch(() => ({}))) as SusiAskRequest;

    if (body.outcome && !OUTCOME_KINDS.includes(body.outcome)) {
      return NextResponse.json({ error: "Unknown outcome" }, { status: 400 });
    }
    if (body.params && typeof body.params !== "object") {
      return NextResponse.json({ error: "params must be an object" }, { status: 400 });
    }

    const card = await askSusi(ctx.organizationId, ctx.userId, body);
    return NextResponse.json(card);
  } catch (error) {
    return handleError(error);
  }
}
