/**
 * POST /api/v1/events/[eventId]/teams — Create a team
 * GET  /api/v1/events/[eventId]/teams — List teams for an event
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, resolveAppUser } from "@/core/auth";
import { toHttpError } from "@/core/errors";
import { createTeam, listEventTeams } from "@/modules/teams";

interface Params { params: Promise<{ eventId: string }> }

export async function GET(_req: NextRequest, { params }: Params): Promise<NextResponse> {
  const { eventId } = await params;
  const requestId = _req.headers.get("x-request-id") ?? crypto.randomUUID();
  try {
    const list = await listEventTeams(eventId);
    return NextResponse.json({ teams: list });
  } catch (err) {
    const h = toHttpError(err, requestId);
    return NextResponse.json({ error: { code: h.code, message: h.message } }, { status: h.statusCode });
  }
}

const CreateTeamSchema = z.object({
  name: z.string().min(1).max(60),
});

export async function POST(req: NextRequest, { params }: Params): Promise<NextResponse> {
  const { eventId } = await params;
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();

  const sessionUser = await getSessionUser();
  if (!sessionUser) return NextResponse.json({ error: { code: "unauthenticated", message: "Sign in required" } }, { status: 401 });

  try {
    const body = CreateTeamSchema.parse(await req.json());
    const appUser = await resolveAppUser(sessionUser);
    const team = await createTeam({ eventId, userId: appUser.id, name: body.name, requestId });
    return NextResponse.json({ team }, { status: 201 });
  } catch (err) {
    const h = toHttpError(err, requestId);
    return NextResponse.json({ error: { code: h.code, message: h.message } }, { status: h.statusCode });
  }
}
