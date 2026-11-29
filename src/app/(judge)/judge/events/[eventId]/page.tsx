/**
 * Judge event overview — /judge/events/[eventId]
 *
 * Shows the judged rounds in an event and pending assignment counts.
 * Server Component — data fetched at render time.
 */
import "server-only";
import { type Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionUser, resolveAppUser } from "@/core/auth";
import { getEventById, listRounds } from "@/modules/events";
import { db } from "@/core/db";
import {
  judgingAssignments,
  judgeEvaluations,
  submissions,
  challengeTasks,
} from "@/core/db/schema";
import { and, eq, count, sql } from "drizzle-orm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RoundSummary } from "@/modules/events";

interface Params {
  params: Promise<{ eventId: string }>;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { eventId } = await params;
  const event = await getEventById(eventId).catch(() => null);
  return {
    title: `Judge — ${event?.name ?? "Event"} — EventForge`,
  };
}

export default async function JudgeEventPage({ params }: Params) {
  const { eventId } = await params;

  const session = await getSessionUser();
  if (!session) redirect(`/sign-in?next=/judge/events/${eventId}`);
  const appUser = await resolveAppUser(session);

  // Load event
  const event = await getEventById(eventId).catch(() => null);
  if (!event) notFound();

  // Check this user has at least one assignment in this event
  const [myAssignmentCount] = await db
    .select({ n: count() })
    .from(judgingAssignments)
    .where(
      and(
        eq(judgingAssignments.judgeUserId, appUser.id),
        eq(judgingAssignments.eventId, eventId),
      ),
    );

  if (!myAssignmentCount?.n || Number(myAssignmentCount.n) === 0) {
    return (
      <main style={{ maxWidth: 640, margin: "0 auto", padding: "48px 24px" }}>
        <h1
          style={{
            fontFamily: "Georgia, serif",
            fontWeight: 400,
            fontSize: 28,
            color: "var(--text)",
            marginBottom: 16,
          }}
        >
          No assignments
        </h1>
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
          You have no judging assignments for <strong>{event.name}</strong>. Contact the event admin if you believe this is an error.
        </p>
      </main>
    );
  }

  // Load judged rounds (rounds that have submissions assigned to this judge)
  const rounds = await listRounds({ eventId });
  const judgedRounds = rounds.filter((r) => r.roundType === "judged");

  // Per-round pending count
  const roundStats = await Promise.all(
    judgedRounds.map(async (round) => {
      const [pending] = await db
        .select({ n: count() })
        .from(judgingAssignments)
        .leftJoin(
          judgeEvaluations,
          and(
            eq(judgeEvaluations.assignmentId, judgingAssignments.id),
            sql`${judgeEvaluations.status} = 'submitted'`,
          ),
        )
        .innerJoin(submissions, eq(submissions.id, judgingAssignments.submissionId))
        .innerJoin(challengeTasks, eq(challengeTasks.id, submissions.taskId))
        .where(
          and(
            eq(judgingAssignments.judgeUserId, appUser.id),
            eq(judgingAssignments.eventId, eventId),
            eq(challengeTasks.roundId, round.id),
            sql`${judgeEvaluations.id} IS NULL`,
          ),
        );
      return { round, pending: Number(pending?.n ?? 0) };
    }),
  );

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "48px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 40 }}>
        <p style={{ fontSize: 12, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)" }}>
          Judging
        </p>
        <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 400, fontSize: 28, color: "var(--text)", margin: 0 }}>
          {event.name}
        </h1>
      </div>

      {/* Rounds */}
      {judgedRounds.length === 0 ? (
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
          No judged rounds in this event yet.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {roundStats.map(({ round, pending }) => (
            <Link
              key={round.id}
              href={`/judge/events/${eventId}/rounds/${round.id}`}
              style={{ textDecoration: "none" }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "18px 20px",
                  border: "1px solid var(--border)",
                  borderBottom: "none",
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 15, fontWeight: 500, color: "var(--text)" }}>
                    Round {round.roundNo} — {round.name}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {pending > 0
                      ? `${pending} submission${pending > 1 ? "s" : ""} pending`
                      : "All scored"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  {pending > 0 && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        background: "var(--text)",
                        color: "var(--bg)",
                        padding: "2px 8px",
                        letterSpacing: "0.04em",
                      }}
                    >
                      {pending}
                    </span>
                  )}
                  <Badge status={round.status as Parameters<typeof Badge>[0]["status"]}>
                    {round.status}
                  </Badge>
                </div>
              </div>
            </Link>
          ))}
          <div style={{ border: "1px solid var(--border)", height: 1 }} />
        </div>
      )}
    </main>
  );
}
