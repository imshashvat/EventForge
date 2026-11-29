/**
 * (participant)/e/[slug]/team/page.tsx — Team management page.
 *
 * Server Component — shows the participant's team for the event.
 * - If event is individual-only → 404
 * - If not in a team → "Create team" + "Join with code" forms
 * - If in a team → team card with join code, member list, leave button
 *
 * Route: /e/[slug]/team
 */
import { type Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSessionUser, resolveAppUser } from "@/core/auth";
import { getEventBySlug } from "@/modules/events";
import { getMyTeam } from "@/modules/teams";
import { Button } from "@/components/ui/button";
import { TeamActions } from "./team-actions";

interface Params {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEventBySlug(slug).catch(() => null);
  return {
    title: `Team — ${event?.name ?? slug} — EventForge`,
  };
}

export default async function TeamPage({ params }: Params) {
  const { slug } = await params;

  // 1. Require auth
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect(`/sign-in?next=/e/${slug}/team`);

  // 2. Load event
  const event = await getEventBySlug(slug).catch(() => null);
  if (!event) notFound();

  // 3. Only team/mixed events have this page
  if (event.teamMode === "individual") notFound();

  // 4. Resolve app user
  const appUser = await resolveAppUser(sessionUser);

  // 5. Load team (null = not in a team)
  const myTeam = await getMyTeam(event.id, appUser.id).catch(() => null);

  const hasTeam = myTeam !== null;

  return (
    <main
      style={{
        maxWidth: 640,
        margin: "0 auto",
        padding: "48px 24px",
        display: "flex",
        flexDirection: "column",
        gap: 40,
      }}
    >
      {/* ── Heading ──────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <p
          style={{
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "var(--text-muted)",
          }}
        >
          {event.name}
        </p>
        <h1
          style={{
            fontFamily: "Georgia, serif",
            fontWeight: 400,
            fontSize: 28,
            color: "var(--text)",
            margin: 0,
          }}
        >
          Your Team
        </h1>
        {event.teamMode === "team" && (
          <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
            Team participation required for this event.
          </p>
        )}
      </div>

      {hasTeam ? (
        /* ── Team card ──────────────────────────────────────────────────── */
        <section
          style={{
            border: "1px solid var(--border)",
            padding: "28px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 24,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <h2
                style={{
                  fontFamily: "Georgia, serif",
                  fontWeight: 400,
                  fontSize: 22,
                  color: "var(--text)",
                  margin: 0,
                }}
              >
                {myTeam!.name}
              </h2>
              <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
                Team #{myTeam!.teamNo} · {myTeam!.status.charAt(0).toUpperCase() + myTeam!.status.slice(1)}
              </p>
            </div>
            {/* Captain badge */}
            {myTeam!.captainParticipantId === appUser.id && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: "var(--text)",
                  border: "1px solid var(--border)",
                  padding: "3px 8px",
                }}
              >
                Captain
              </span>
            )}
          </div>

          {/* Join code */}
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              padding: "14px 18px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
            }}
          >
            <div>
              <p
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--text-muted)",
                  marginBottom: 4,
                }}
              >
                Invite code
              </p>
              <p
                style={{
                  fontFamily: "var(--font-mono-var, monospace)",
                  fontSize: 20,
                  fontWeight: 600,
                  color: "var(--text)",
                  letterSpacing: "0.1em",
                }}
              >
                {myTeam!.joinCode}
              </p>
            </div>
            {/* Client-side copy button rendered in TeamActions */}
          </div>

          {/* Member list */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p
              style={{
                fontSize: 11,
                fontWeight: 500,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "var(--text-muted)",
                marginBottom: 4,
              }}
            >
              Members ({myTeam!.members.length})
            </p>
            {myTeam!.members.map((m) => (
              <div
                key={m.participantId}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 0",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <span style={{ fontSize: 14, color: "var(--text)" }}>
                  {m.participantId.slice(0, 8)}…
                </span>
                {m.isCaptain && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: "var(--text-muted)",
                    }}
                  >
                    Captain
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Client actions: copy code + leave */}
          <TeamActions
            joinCode={myTeam!.joinCode}
            eventSlug={slug}
            teamId={myTeam!.id}
            isCaptain={myTeam!.captainParticipantId === appUser.id}
          />
        </section>
      ) : (
        /* ── No team yet ────────────────────────────────────────────────── */
        <TeamActions
          joinCode={null}
          eventSlug={slug}
          teamId={null}
          isCaptain={false}
        />
      )}
    </main>
  );
}
