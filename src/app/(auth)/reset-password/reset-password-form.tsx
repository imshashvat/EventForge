"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { Button } from "@/components/ui/button";
import { Input, FormField, AlertBanner } from "@/components/ui/input";

export default function ResetPasswordForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // Check if we have a valid recovery session from Supabase email link
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    // Supabase sets the session from the URL hash automatically on client mount
    // when the user arrives via the magic link. We just need to let it settle.
    const timer = setTimeout(() => setSessionReady(true), 300);
    return () => clearTimeout(timer);
  }, []);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const data = new FormData(e.currentTarget);
    const password = String(data.get("password") ?? "");
    const confirm = String(data.get("confirm") ?? "");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    startTransition(async () => {
      try {
        const supabase = createBrowserClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        );
        const { error: updateErr } = await supabase.auth.updateUser({ password });
        if (updateErr) {
          setError(updateErr.message ?? "Failed to update password. The link may have expired.");
          return;
        }
        // Success — redirect to dashboard
        router.push("/dashboard?reset=1");
      } catch {
        setError("An unexpected error occurred. Please try again.");
      }
    });
  }

  if (!sessionReady) {
    return (
      <p style={{ fontSize: "14px", color: "var(--text-muted)", textAlign: "center" }}>
        Verifying reset link…
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {error && <AlertBanner type="error">{error}</AlertBanner>}

      <FormField id="rp-password" label="New password" required>
        <Input
          id="rp-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="Min. 8 characters"
          error={!!error}
        />
      </FormField>

      <FormField id="rp-confirm" label="Confirm new password" required>
        <Input
          id="rp-confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="Repeat password"
          error={!!error}
        />
      </FormField>

      <Button
        type="submit"
        loading={isPending}
        loadingText="Updating…"
        style={{ width: "100%" }}
      >
        Set new password
      </Button>
    </form>
  );
}
