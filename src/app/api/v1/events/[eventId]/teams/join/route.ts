/**
 * POST /api/v1/events/[eventId]/teams/join — Join a team via invite code
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, resolveAppUser } from "@/core/auth";
import { toHttpError } from "@/core/errors";
import { joinTeam } from "@/modules/teams";

interface Params { params: Promise<{ eventId: string }> }

const JoinSchema = z.object({
  joinCode: z.string().min(1).max(20),
});

export async function POST(req: NextRequest, { params }: Params): Promise<NextResponse> {
  const { eventId } = await params;
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();

  const sessionUser = await getSessionUser();
  if (!sessionUser) return NextResponse.json({ error: { code: "unauthenticated", message: "Sign in required" } }, { status: 401 });

  try {
    const body = JoinSchema.parse(await req.json());
    const appUser = await resolveAppUser(sessionUser);
    const team = await joinTeam({ eventId, userId: appUser.id, joinCode: body.joinCode, requestId });
    return NextResponse.json({ team });
  } catch (err) {
    const h = toHttpError(err, requestId);
    return NextResponse.json({ error: { code: h.code, message: h.message } }, { status: h.statusCode });
  }
}
