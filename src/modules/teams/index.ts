/**
 * modules/teams — Teams service, types, and barrel.
 *
 * Implements team lifecycle:
 *   createTeam()  — form a new team for an event (participant becomes captain)
 *   joinTeam()    — join via invite code
 *   leaveTeam()   — leave (disband if last member / transfer if captain)
 *   getTeam()     — fetch team + members
 *   listEventTeams() — all teams for an event
 *
 * Schema: app.teams, app.team_members (migration 0003)
 */
import "server-only";

import { randomBytes } from "node:crypto";
import { db, withTx, type Tx } from "@/core/db";
import {
  teams,
  teamMembers,
  participants,
  events,
  entries,
  eventCounters,
} from "@/core/db/schema";
import { writeAudit } from "@/core/audit";
import { NotFoundError, ConflictError, ValidationError, ForbiddenError } from "@/core/errors";
import { and, eq, sql, count } from "drizzle-orm";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TeamMemberRow {
  participantId: string;
  eventId: string;
  joinedAt: Date;
  isCaptain: boolean;
}

export interface TeamWithMembers {
  id: string;
  eventId: string;
  name: string;
  teamNo: number;
  status: string;
  joinCode: string;
  captainParticipantId: string | null;
  createdAt: Date;
  members: TeamMemberRow[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function generateJoinCode(): string {
  return randomBytes(4).toString("hex").toUpperCase(); // e.g. "A3F2C1B8"
}

async function getParticipantOrThrow(tx: Tx, eventId: string, userId: string) {
  const [row] = await tx
    .select({ id: participants.id, status: participants.status })
    .from(participants)
    .where(and(eq(participants.eventId, eventId), eq(participants.userId, userId)))
    .limit(1);
  if (!row) throw new NotFoundError("Participant registration not found for this event");
  return row;
}

async function getTeamMemberCount(tx: Tx, teamId: string): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(teamMembers)
    .where(eq(teamMembers.teamId, teamId));
  return Number(row?.n ?? 0);
}

// ── createTeam ────────────────────────────────────────────────────────────────

export async function createTeam(input: {
  eventId: string;
  userId: string;
  name: string;
  requestId: string;
}): Promise<TeamWithMembers> {
  return withTx(async (tx) => {
    // Load event
    const [evt] = await tx
      .select({ id: events.id, teamMode: events.teamMode, minTeamSize: events.minTeamSize, maxTeamSize: events.maxTeamSize, status: events.status })
      .from(events)
      .where(eq(events.id, input.eventId))
      .limit(1);
    if (!evt) throw new NotFoundError("Event");
    if (evt.teamMode === "individual") {
      throw new ValidationError("This event does not support team participation");
    }

    // Participant must be registered
    const participant = await getParticipantOrThrow(tx, input.eventId, input.userId);
    if (participant.status === "rejected") {
      throw new ForbiddenError("Your registration has been rejected");
    }

    // Must not already be in a team
    const [existing] = await tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.participantId, participant.id), eq(teamMembers.eventId, input.eventId)))
      .limit(1);
    if (existing) throw new ConflictError("You are already in a team for this event");

    // Validate name
    const trimmedName = input.name.trim();
    if (!trimmedName || trimmedName.length > 60) {
      throw new ValidationError("Team name must be 1–60 characters");
    }

    // Check name uniqueness
    const [nameTaken] = await tx
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.eventId, input.eventId), eq(teams.name, trimmedName)))
      .limit(1);
    if (nameTaken) throw new ConflictError("A team with this name already exists for this event");

    // Get next team_no
    await tx
      .insert(eventCounters)
      .values({ eventId: input.eventId, counterKey: "team_no", value: 1 })
      .onConflictDoUpdate({
        target: [eventCounters.eventId, eventCounters.counterKey],
        set: { value: sql`${eventCounters.value} + 1` },
      });
    const [counter] = await tx
      .select({ value: eventCounters.value })
      .from(eventCounters)
      .where(and(eq(eventCounters.eventId, input.eventId), eq(eventCounters.counterKey, "team_no")));
    const teamNo = counter?.value ?? 1;

    // Insert team
    const joinCode = generateJoinCode();
    const [team] = await tx
      .insert(teams)
      .values({
        eventId: input.eventId,
        name: trimmedName,
        teamNo,
        status: "forming",
        captainParticipantId: participant.id,
        joinCode,
      })
      .returning();
    if (!team) throw new Error("Failed to create team");

    // Add captain as first member
    await tx.insert(teamMembers).values({
      teamId: team.id,
      participantId: participant.id,
      eventId: input.eventId,
    });

    // Convert individual entry → team entry
    await tx
      .update(entries)
      .set({ entryType: "team", teamId: team.id, participantId: null })
      .where(and(eq(entries.eventId, input.eventId), eq(entries.participantId, participant.id)));

    await writeAudit(
      {
        actorUserId: input.userId,
        action: "team.create",
        targetType: "team",
        targetId: team.id,
        eventId: input.eventId,
        after: { name: trimmedName, teamNo, joinCode },
        requestId: input.requestId,
      },
      tx,
    );

    return {
      ...team,
      teamNo: Number(team.teamNo),
      members: [{ participantId: participant.id, eventId: input.eventId, joinedAt: new Date(), isCaptain: true }],
    };
  });
}

// ── joinTeam ──────────────────────────────────────────────────────────────────

export async function joinTeam(input: {
  eventId: string;
  userId: string;
  joinCode: string;
  requestId: string;
}): Promise<TeamWithMembers> {
  return withTx(async (tx) => {
    const [evt] = await tx
      .select({ teamMode: events.teamMode, maxTeamSize: events.maxTeamSize })
      .from(events)
      .where(eq(events.id, input.eventId))
      .limit(1);
    if (!evt) throw new NotFoundError("Event");
    if (evt.teamMode === "individual") {
      throw new ValidationError("This event does not support team participation");
    }

    const participant = await getParticipantOrThrow(tx, input.eventId, input.userId);
    if (participant.status === "rejected") throw new ForbiddenError("Your registration has been rejected");

    // Find team by join code
    const [team] = await tx
      .select()
      .from(teams)
      .where(and(eq(teams.eventId, input.eventId), eq(teams.joinCode, input.joinCode.trim().toUpperCase())))
      .limit(1);
    if (!team) throw new NotFoundError("No team found with that join code");
    if (team.status === "locked") throw new ValidationError("This team is locked and not accepting new members");
    if (team.status === "disqualified") throw new ValidationError("This team has been disqualified");

    // Already in a team?
    const [existingMembership] = await tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.participantId, participant.id), eq(teamMembers.eventId, input.eventId)))
      .limit(1);
    if (existingMembership) throw new ConflictError("You are already in a team for this event");

    // Check capacity
    const memberCount = await getTeamMemberCount(tx, team.id);
    if (evt.maxTeamSize != null && memberCount >= evt.maxTeamSize) {
      throw new ConflictError("This team is full");
    }

    // Add member
    await tx.insert(teamMembers).values({
      teamId: team.id,
      participantId: participant.id,
      eventId: input.eventId,
    });

    // Repoint entry to team
    await tx
      .update(entries)
      .set({ entryType: "team", teamId: team.id, participantId: null })
      .where(and(eq(entries.eventId, input.eventId), eq(entries.participantId, participant.id)));

    await writeAudit(
      { actorUserId: input.userId, action: "team.join", targetType: "team", targetId: team.id, eventId: input.eventId, after: { participantId: participant.id }, requestId: input.requestId },
      tx,
    );

    const members = await tx
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.teamId, team.id));

    return {
      ...team,
      teamNo: Number(team.teamNo),
      members: members.map((m) => ({ ...m, isCaptain: m.participantId === team.captainParticipantId })),
    };
  });
}

// ── leaveTeam ─────────────────────────────────────────────────────────────────

export async function leaveTeam(input: {
  eventId: string;
  userId: string;
  requestId: string;
}): Promise<void> {
  return withTx(async (tx) => {
    const participant = await getParticipantOrThrow(tx, input.eventId, input.userId);

    const [membership] = await tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.participantId, participant.id), eq(teamMembers.eventId, input.eventId)))
      .limit(1);
    if (!membership) throw new NotFoundError("You are not in a team for this event");

    const [team] = await tx
      .select()
      .from(teams)
      .where(eq(teams.id, membership.teamId))
      .limit(1);
    if (!team) throw new NotFoundError("Team");

    const memberCount = await getTeamMemberCount(tx, team.id);

    if (memberCount === 1) {
      // Last member — disband the team
      await tx.delete(teamMembers).where(eq(teamMembers.teamId, team.id));
      await tx.update(teams).set({ status: "disqualified" }).where(eq(teams.id, team.id));
    } else {
      // Remove member
      await tx
        .delete(teamMembers)
        .where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.participantId, participant.id)));

      // If captain left, transfer to next member
      if (team.captainParticipantId === participant.id) {
        const [next] = await tx
          .select({ participantId: teamMembers.participantId })
          .from(teamMembers)
          .where(eq(teamMembers.teamId, team.id))
          .limit(1);
        if (next) {
          await tx
            .update(teams)
            .set({ captainParticipantId: next.participantId })
            .where(eq(teams.id, team.id));
        }
      }
    }

    // Revert entry back to individual
    await tx
      .update(entries)
      .set({ entryType: "individual", teamId: null, participantId: participant.id })
      .where(and(eq(entries.eventId, input.eventId), eq(entries.teamId, team.id)));

    await writeAudit(
      { actorUserId: input.userId, action: "team.leave", targetType: "team", targetId: team.id, eventId: input.eventId, after: { participantId: participant.id, disbanded: memberCount === 1 }, requestId: input.requestId },
      tx,
    );
  });
}

// ── getTeam ───────────────────────────────────────────────────────────────────

export async function getTeam(teamId: string, eventId: string): Promise<TeamWithMembers> {
  const [team] = await db
    .select()
    .from(teams)
    .where(and(eq(teams.id, teamId), eq(teams.eventId, eventId)))
    .limit(1);
  if (!team) throw new NotFoundError("Team");

  const members = await db
    .select()
    .from(teamMembers)
    .where(eq(teamMembers.teamId, teamId));

  return {
    ...team,
    teamNo: Number(team.teamNo),
    members: members.map((m) => ({ ...m, isCaptain: m.participantId === team.captainParticipantId })),
  };
}

// ── listEventTeams ────────────────────────────────────────────────────────────

export async function listEventTeams(eventId: string): Promise<Omit<TeamWithMembers, "members">[]> {
  const rows = await db
    .select()
    .from(teams)
    .where(eq(teams.eventId, eventId));
  return rows.map((t) => ({ ...t, teamNo: Number(t.teamNo) }));
}

// ── getMyTeam ─────────────────────────────────────────────────────────────────

export async function getMyTeam(eventId: string, userId: string): Promise<TeamWithMembers | null> {
  const [participant] = await db
    .select({ id: participants.id })
    .from(participants)
    .where(and(eq(participants.eventId, eventId), eq(participants.userId, userId)))
    .limit(1);
  if (!participant) return null;

  const [membership] = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(and(eq(teamMembers.participantId, participant.id), eq(teamMembers.eventId, eventId)))
    .limit(1);
  if (!membership) return null;

  return getTeam(membership.teamId, eventId);
}
