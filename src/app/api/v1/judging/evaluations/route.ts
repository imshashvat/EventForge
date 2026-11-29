/**
 * POST /api/v1/judging/evaluations
 *
 * Submit or save a draft judge evaluation for a judging assignment.
 * Called by JudgeClient when the judge clicks "Submit evaluation".
 *
 * Body:
 *   evaluationId  — the judging_assignment.id (note: named "evaluationId" in client for clarity)
 *   submissionId  — for IDOR verification
 *   scores        — Array<{ criterionId, score, maxScore }>
 *   notes         — optional judge comment
 *
 * Auth: must be the judge assigned to this assignment (judging:score).
 * Security: verifies judgeUserId === appUser.id on the assignment row (BR-19).
 */
import "server-only";
import { type NextRequest, NextResponse } from "next/server";
import { getSessionUser, resolveAppUser } from "@/core/auth";
import { toHttpError, NotFoundError } from "@/core/errors";
import { saveEvaluation } from "@/modules/judging/service";
import { db } from "@/core/db";
import { judgingAssignments } from "@/core/db/schema";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

const bodySchema = z.object({
  /** This is actually the judging_assignments.id */
  evaluationId: z.string().uuid(),
  submissionId: z.string().uuid(),
  scores: z.array(
    z.object({
      criterionId: z.string().uuid(),
      score: z.number().min(0),
      maxScore: z.number().min(0),
    }),
  ).min(1),
  notes: z.string().max(5000).optional(),
  /** Whether this is a final submit (true) or draft save (false). Defaults true. */
  submit: z.boolean().optional().default(true),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();

  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthorized", message: "Unauthorized" } },
      { status: 401 },
    );
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "validation_error", message: "Validation failed" }, issues: parsed.error.issues },
      { status: 422 },
    );
  }

  try {
    const appUser = await resolveAppUser(session);
    const { evaluationId: assignmentId, submissionId, scores, notes, submit } = parsed.data;

    // Load assignment to get eventId + verify ownership (BR-19)
    const [assignment] = await db
      .select({ eventId: judgingAssignments.eventId, submissionId: judgingAssignments.submissionId })
      .from(judgingAssignments)
      .where(
        and(
          eq(judgingAssignments.id, assignmentId),
          eq(judgingAssignments.judgeUserId, appUser.id),
          eq(judgingAssignments.submissionId, submissionId),
        ),
      )
      .limit(1);

    if (!assignment) throw new NotFoundError("Judging assignment");

    const result = await saveEvaluation({
      assignmentId,
      judgeUserId: appUser.id,
      eventId: assignment.eventId,
      scores: scores.map((s) => ({
        criterionId: s.criterionId,
        marksAwarded: s.score,
        ...(notes !== undefined ? { comment: notes } : {}),
      })),
      comment: notes,
      submit: submit ?? true,
      requestId,
    });

    return NextResponse.json(
      { evaluationId: result.evaluationId, status: result.status },
      { status: 200, headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const http = toHttpError(err, requestId);
    return NextResponse.json(
      { error: { code: http.code, message: http.message } },
      { status: http.statusCode },
    );
  }
}
