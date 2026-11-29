/**
 * Judge round view — /judge/events/[eventId]/rounds/[roundId]
 *
 * Lists all submissions assigned to this judge for the given round.
 * Server Component — data fetched at render time.
 *
 * ARCHITECTURE.md §13: "judges see only assigned items (BR-19)"
 */
import "server-only";
import { type Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionUser, resolveAppUser } from "@/core/auth";
import { getEventById } from "@/modules/events";
import { db } from "@/core/db";
import {
  judgingAssignments,
  judgeEvaluations,
  submissions,
  submissionRevisions,
  entries,
  evaluationRubrics,
  challengeTasks,
  rounds,
} from "@/core/db/schema";
import { and, eq, desc } from "drizzle-orm";

interface Params {
  params: Promise<{ eventId: string; roundId: string }>;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { eventId } = await params;
  const event = await getEventById(eventId).catch(() => null);
  return {
    title: `Judge — ${event?.name ?? "Event"} — EventForge`,
  };
}

export default async function JudgeRoundPage({ params }: Params) {
  const { eventId, roundId } = await params;

  const session = await getSessionUser();
  if (!session) redirect(`/sign-in?next=/judge/events/${eventId}/rounds/${roundId}`);
  const appUser = await resolveAppUser(session);

  const event = await getEventById(eventId).catch(() => null);
  if (!event) notFound();

  // Load round info
  const [round] = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.eventId, eventId)))
    .limit(1);
  if (!round) notFound();

  // Load all assignments for this judge in this round
  // judgingAssignments → submissions → challengeTasks (to filter by roundId)
  const rawRows = await db
    .select({
      assignmentId: judgingAssignments.id,
      submissionId: judgingAssignments.submissionId,
      rubricTitle: evaluationRubrics.name,
      evaluationId: judgeEvaluations.id,
      evaluationStatus: judgeEvaluations.status,
      entryType: entries.entryType,
    })
    .from(judgingAssignments)
    .innerJoin(submissions, eq(submissions.id, judgingAssignments.submissionId))
    .innerJoin(challengeTasks, eq(challengeTasks.id, submissions.taskId))
    .innerJoin(evaluationRubrics, eq(evaluationRubrics.id, judgingAssignments.rubricId))
    .innerJoin(entries, eq(entries.id, submissions.entryId))
    .leftJoin(judgeEvaluations, eq(judgeEvaluations.assignmentId, judgingAssignments.id))
    .where(
      and(
        eq(judgingAssignments.judgeUserId, appUser.id),
        eq(judgingAssignments.eventId, eventId),
        eq(challengeTasks.roundId, roundId),
      ),
    )
    .orderBy(desc(judgeEvaluations.status));

  if (rawRows.length === 0) {
    // No assignments in this round → go back
    redirect(`/judge/events/${eventId}`);
  }

  // Load counted revision display label per submissionId (latest non-draft)
  const submissionIds = [...new Set(rawRows.map((r) => r.submissionId))];
  const revisionMap = new Map<string, string>();
  for (const sid of submissionIds) {
    const [rev] = await db
      .select({ revisionNo: submissionRevisions.revisionNo })
      .from(submissionRevisions)
      .where(
        and(
          eq(submissionRevisions.submissionId, sid),
          eq(submissionRevisions.isDraft, false),
        ),
      )
      .orderBy(desc(submissionRevisions.revisionNo))
      .limit(1);
    revisionMap.set(sid, rev ? `v${rev.revisionNo}` : "draft");
  }

  const rows = rawRows.map((r, i) => ({
    ...r,
    revisionLabel: revisionMap.get(r.submissionId) ?? "draft",
    // Participant label: use entry index (we don't want to leak names before scoring)
    participantLabel: `Entry #${i + 1}`,
    evalStatus: (r.evaluationStatus ?? "not_started") as "draft" | "submitted" | "locked" | "not_started",
  }));

  const statusColor = (s: string) => {
    if (s === "submitted" || s === "locked") return "#22c55e";
    if (s === "draft") return "#f59e0b";
    return "var(--text-muted)";
  };

  const statusLabel = (s: string) => {
    if (s === "submitted") return "Submitted";
    if (s === "locked") return "Locked";
    if (s === "draft") return "Draft";
    return "Not started";
  };

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "48px 24px" }}>
      {/* Back */}
      <Link
        href={`/judge/events/${eventId}`}
        style={{ fontSize: 12, color: "var(--text-muted)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4, marginBottom: 32 }}
      >
        ← Back to event
      </Link>

      {/* Header */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 40 }}>
        <p style={{ fontSize: 12, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)", margin: 0 }}>
          Round {round.roundNo}
        </p>
        <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 400, fontSize: 28, color: "var(--text)", margin: 0 }}>
          {round.name}
        </h1>
        <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
          {rows.length} submission{rows.length !== 1 ? "s" : ""} assigned to you
        </p>
      </div>

      {/* Table */}
      <div style={{ border: "1px solid var(--border)" }}>
        {/* Header row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 100px 120px 80px",
            padding: "10px 20px",
            borderBottom: "1px solid var(--border)",
            background: "var(--surface)",
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)" }}>Submission</span>
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)" }}>Rubric</span>
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)" }}>Status</span>
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)" }}>Action</span>
        </div>

        {rows.map((row, idx) => (
          <div
            key={row.assignmentId}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 100px 120px 80px",
              padding: "16px 20px",
              alignItems: "center",
              borderBottom: idx < rows.length - 1 ? "1px solid var(--border)" : undefined,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 14, fontWeight: 500, color: "var(--text)" }}>
                {row.participantLabel}
              </span>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                {row.revisionLabel} · {row.entryType}
              </span>
            </div>

            <span style={{ fontSize: 12, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {row.rubricTitle}
            </span>

            <span style={{ fontSize: 12, fontWeight: 500, color: statusColor(row.evalStatus) }}>
              {statusLabel(row.evalStatus)}
            </span>

            {row.evalStatus === "locked" ? (
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Locked</span>
            ) : (
              <Link
                href={`/judge/events/${eventId}/rounds/${roundId}/submissions/${row.submissionId}`}
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: "var(--text)",
                  textDecoration: "none",
                  border: "1px solid var(--border)",
                  padding: "4px 10px",
                  display: "inline-block",
                }}
              >
                {row.evalStatus === "not_started" ? "Score" : "Edit"}
              </Link>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
