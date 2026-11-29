/**
 * GET    /api/v1/events/[eventId]/teams/[teamId] — Team detail
 * DELETE /api/v1/events/[eventId]/teams/[teamId] — Leave team
 */
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, resolveAppUser } from "@/core/auth";
import { toHttpError } from "@/core/errors";
import { getTeam, leaveTeam } from "@/modules/teams";

interface Params { params: Promise<{ eventId: string; teamId: string }> }

export async function GET(_req: NextRequest, { params }: Params): Promise<NextResponse> {
  const { eventId, teamId } = await params;
  const requestId = _req.headers.get("x-request-id") ?? crypto.randomUUID();
  try {
    const team = await getTeam(teamId, eventId);
    return NextResponse.json({ team });
  } catch (err) {
    const h = toHttpError(err, requestId);
    return NextResponse.json({ error: { code: h.code, message: h.message } }, { status: h.statusCode });
  }
}

export async function DELETE(req: NextRequest, { params }: Params): Promise<NextResponse> {
  const { eventId } = await params;
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();

  const sessionUser = await getSessionUser();
  if (!sessionUser) return NextResponse.json({ error: { code: "unauthenticated", message: "Sign in required" } }, { status: 401 });

  try {
    const appUser = await resolveAppUser(sessionUser);
    await leaveTeam({ eventId, userId: appUser.id, requestId });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const h = toHttpError(err, requestId);
    return NextResponse.json({ error: { code: h.code, message: h.message } }, { status: h.statusCode });
  }
}
