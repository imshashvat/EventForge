"use client";

/**
 * team-actions.tsx — Client component for team create/join/leave/copy actions.
 *
 * Rendered by the Team page server component.
 * Props:
 *   joinCode  — the team's invite code (null = not in a team)
 *   eventSlug — for API URLs and navigation
 *   teamId    — the current team id (null = not in a team)
 *   isCaptain — whether the current user is captain
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, FormField, AlertBanner } from "@/components/ui/input";

interface TeamActionsProps {
  joinCode: string | null;
  eventSlug: string;
  teamId: string | null;
  isCaptain: boolean;
}

export function TeamActions({ joinCode, eventSlug, teamId, isCaptain }: TeamActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<"create" | "join">("create");

  /* ── Copy join code ─────────────────────────────────────────────────── */
  function handleCopy() {
    if (!joinCode) return;
    navigator.clipboard.writeText(joinCode).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  /* ── Leave team ─────────────────────────────────────────────────────── */
  function handleLeave() {
    if (!teamId) return;
    if (!confirm("Are you sure you want to leave this team?")) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/v1/events/${eventSlug}/teams/${teamId}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const data = await res.json() as { error?: { message?: string } };
          setError(data.error?.message ?? "Failed to leave team.");
          return;
        }
        router.refresh();
      } catch {
        setError("An unexpected error occurred.");
      }
    });
  }

  /* ── Create team ────────────────────────────────────────────────────── */
  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    if (!name) { setError("Team name is required."); return; }

    startTransition(async () => {
      try {
        const res = await fetch(`/api/v1/events/${eventSlug}/teams`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        if (!res.ok) {
          const body = await res.json() as { error?: { message?: string } };
          setError(body.error?.message ?? "Failed to create team.");
          return;
        }
        router.refresh();
      } catch {
        setError("An unexpected error occurred.");
      }
    });
  }

  /* ── Join team ──────────────────────────────────────────────────────── */
  function handleJoin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const data = new FormData(e.currentTarget);
    const joinCode = String(data.get("joinCode") ?? "").trim().toUpperCase();
    if (!joinCode) { setError("Join code is required."); return; }

    startTransition(async () => {
      try {
        const res = await fetch(`/api/v1/events/${eventSlug}/teams/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ joinCode }),
        });
        if (!res.ok) {
          const body = await res.json() as { error?: { message?: string } };
          setError(body.error?.message ?? "Failed to join team.");
          return;
        }
        router.refresh();
      } catch {
        setError("An unexpected error occurred.");
      }
    });
  }

  /* ── If in a team: show copy + leave ───────────────────────────────── */
  if (joinCode !== null) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {error && <AlertBanner type="error">{error}</AlertBanner>}

        <div style={{ display: "flex", gap: 10 }}>
          <Button
            type="button"
            variant="secondary"
            onClick={handleCopy}
            style={{ flex: 1 }}
          >
            {copied ? "Copied!" : "Copy invite code"}
          </Button>

          <Button
            type="button"
            variant="ghost"
            loading={isPending}
            loadingText="Leaving…"
            onClick={handleLeave}
            style={{
              flex: 1,
              color: "var(--text-muted)",
              borderColor: "var(--border)",
            }}
          >
            Leave team
          </Button>
        </div>

        {isCaptain && (
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
            As captain, leaving will transfer captaincy to the next member or disband the team if you&apos;re the last member.
          </p>
        )}
      </div>
    );
  }

  /* ── Not in a team: create or join tabs ────────────────────────────── */
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Tab switcher */}
      <div
        style={{
          display: "flex",
          borderBottom: "1px solid var(--border)",
        }}
      >
        {(["create", "join"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => { setTab(t); setError(null); }}
            style={{
              padding: "10px 20px",
              fontSize: 13,
              fontWeight: tab === t ? 600 : 400,
              color: tab === t ? "var(--text)" : "var(--text-muted)",
              borderBottom: tab === t ? "2px solid var(--text)" : "2px solid transparent",
              marginBottom: -1,
              background: "none",
              border: "none",
              cursor: "pointer",
              outline: "none",
            }}
          >
            {t === "create" ? "Create a team" : "Join with code"}
          </button>
        ))}
      </div>

      {error && <AlertBanner type="error">{error}</AlertBanner>}

      {tab === "create" ? (
        <form onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <FormField id="team-name" label="Team name" required>
            <Input
              id="team-name"
              name="name"
              type="text"
              placeholder="e.g. Team Alpha"
              required
              maxLength={60}
              autoComplete="off"
              error={!!error}
            />
          </FormField>
          <Button
            type="submit"
            loading={isPending}
            loadingText="Creating…"
            style={{ width: "100%" }}
          >
            Create team
          </Button>
        </form>
      ) : (
        <form onSubmit={handleJoin} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <FormField id="join-code" label="Invite code" required>
            <Input
              id="join-code"
              name="joinCode"
              type="text"
              placeholder="e.g. ALPHA-1234"
              required
              maxLength={20}
              autoComplete="off"
              error={!!error}
              style={{ textTransform: "uppercase", letterSpacing: "0.1em" }}
            />
          </FormField>
          <Button
            type="submit"
            loading={isPending}
            loadingText="Joining…"
            style={{ width: "100%" }}
          >
            Join team
          </Button>
        </form>
      )}
    </div>
  );
}
