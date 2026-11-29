/**
 * Judge submission workspace — /judge/events/[eventId]/rounds/[roundId]/submissions/[submissionId]
 *
 * Loads rubric + criteria + submission body + existing scores, then renders
 * JudgeClient for the interactive scoring UI.
 *
 * Security: verifies this judge is assigned to THIS submission (BR-19).
 */
import "server-only";
import { type Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSessionUser, resolveAppUser } from "@/core/auth";
import { getEventById } from "@/modules/events";
import { db } from "@/core/db";
import {
  judgingAssignments,
  judgeEvaluations,
  judgeEvaluationScores,
  submissions,
  submissionRevisions,
  entries,
  evaluationRubrics,
  evaluationCriteria,
  participants,
  teamMembers,
  users,
} from "@/core/db/schema";
import { and, eq, desc } from "drizzle-orm";
import { JudgeClient } from "./judge-client";

interface Params {
  params: Promise<{ eventId: string; roundId: string; submissionId: string }>;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { eventId } = await params;
  const event = await getEventById(eventId).catch(() => null);
  return {
    title: `Score Submission — ${event?.name ?? "Event"} — EventForge`,
  };
}

export default async function JudgeSubmissionPage({ params }: Params) {
  const { eventId, roundId, submissionId } = await params;

  const session = await getSessionUser();
  if (!session)
    redirect(`/sign-in?next=/judge/events/${eventId}/rounds/${roundId}/submissions/${submissionId}`);
  const appUser = await resolveAppUser(session);

  // Security: verify this judge is assigned to this submission
  const [assignment] = await db
    .select()
    .from(judgingAssignments)
    .where(
      and(
        eq(judgingAssignments.judgeUserId, appUser.id),
        eq(judgingAssignments.submissionId, submissionId),
        eq(judgingAssignments.eventId, eventId),
      ),
    )
    .limit(1);

  if (!assignment) notFound(); // Not assigned → 404 (not 403) to avoid enumeration

  // Load rubric + criteria
  const [rubric] = await db
    .select()
    .from(evaluationRubrics)
    .where(eq(evaluationRubrics.id, assignment.rubricId))
    .limit(1);
  if (!rubric) notFound();

  const criteria = await db
    .select()
    .from(evaluationCriteria)
    .where(eq(evaluationCriteria.rubricId, rubric.id))
    .orderBy(evaluationCriteria.displayOrder);

  // Load submission + latest non-draft revision
  const [submission] = await db
    .select()
    .from(submissions)
    .where(eq(submissions.id, submissionId))
    .limit(1);
  if (!submission) notFound();

  const [latestRevision] = await db
    .select()
    .from(submissionRevisions)
    .where(
      and(
        eq(submissionRevisions.submissionId, submissionId),
        eq(submissionRevisions.isDraft, false),
      ),
    )
    .orderBy(desc(submissionRevisions.revisionNo))
    .limit(1);

  // Load entry for participant name
  const [entry] = await db
    .select()
    .from(entries)
    .where(eq(entries.id, submission.entryId))
    .limit(1);

  // Resolve participant display name (individual or team)
  let participantName = "Participant";
  if (entry?.participantId) {
    const [p] = await db
      .select({ displayName: users.displayName })
      .from(participants)
      .innerJoin(users, eq(users.id, participants.userId))
      .where(eq(participants.id, entry.participantId))
      .limit(1);
    participantName = p?.displayName ?? participantName;
  } else if (entry?.teamId) {
    const [tm] = await db
      .select({ displayName: users.displayName })
      .from(teamMembers)
      .innerJoin(participants, eq(participants.id, teamMembers.participantId))
      .innerJoin(users, eq(users.id, participants.userId))
      .where(eq(teamMembers.teamId, entry.teamId))
      .orderBy(teamMembers.joinedAt)
      .limit(1);
    participantName = tm?.displayName ? `Team (${tm.displayName})` : "Team";
  }

  // Load existing evaluation + scores if any
  const [existingEval] = await db
    .select()
    .from(judgeEvaluations)
    .where(eq(judgeEvaluations.assignmentId, assignment.id))
    .limit(1);

  const existingScores: Record<string, number> = {};
  if (existingEval) {
    const scores = await db
      .select()
      .from(judgeEvaluationScores)
      .where(eq(judgeEvaluationScores.evaluationId, existingEval.id));
    for (const s of scores) {
      existingScores[s.criterionId] = Number(s.marksAwarded);
    }
  }

  // Build submission body from revision URLs/notes
  const body = latestRevision
    ? [
        latestRevision.notes ? `**Notes:**\n${latestRevision.notes}` : "",
        Object.entries(latestRevision.urls as Record<string, string>)
          .map(([k, v]) => `**${k}:** ${v}`)
          .join("\n"),
      ]
        .filter(Boolean)
        .join("\n\n") || "(no submission content)"
    : "(no final revision submitted)";

  const totalMaxPoints = criteria.reduce((sum, c) => sum + Number(c.maxMarks), 0);

  const hasExistingScores = Object.keys(existingScores).length > 0;

  return (
    <JudgeClient
      evaluationId={assignment.id}
      submissionId={submissionId}
      participantName={participantName}
      submissionBody={body}
      rubricTitle={rubric.name}
      criteria={criteria.map((c) => ({
        id: c.id,
        label: c.name,
        description: c.description ?? "",
        maxPoints: Number(c.maxMarks),
        weight: Number(c.weight ?? 0),
      }))}
      totalMaxPoints={totalMaxPoints}
      {...(hasExistingScores ? { existingScores } : {})}
    />
  );
}
