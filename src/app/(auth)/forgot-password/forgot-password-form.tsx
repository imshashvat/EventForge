"use client";

import { useState, useTransition } from "react";
import { requestPasswordReset } from "../actions";
import { Button } from "@/components/ui/button";
import { Input, FormField, AlertBanner } from "@/components/ui/input";

export default function ForgotPasswordForm() {
  const [state, setState] = useState<{ error?: string; success?: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState(null);
    const data = new FormData(e.currentTarget);

    startTransition(async () => {
      const result = await requestPasswordReset(data);
      setState(result);
    });
  }

  if (state?.success) {
    return (
      <div>
        <AlertBanner type="success">{state.success}</AlertBanner>
        <p
          style={{
            marginTop: "20px",
            textAlign: "center",
            fontSize: "14px",
            color: "var(--text-muted)",
          }}
        >
          Check your email and follow the link to reset your password.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <p style={{ fontSize: "14px", color: "var(--text-muted)", margin: 0 }}>
        Enter your account email and we&apos;ll send you a password reset link.
      </p>

      {state?.error && <AlertBanner type="error">{state.error}</AlertBanner>}

      <FormField id="fp-email" label="Email address" required>
        <Input
          id="fp-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          error={!!state?.error}
        />
      </FormField>

      <Button
        type="submit"
        loading={isPending}
        loadingText="Sending link…"
        style={{ width: "100%" }}
      >
        Send reset link
      </Button>
    </form>
  );
}
