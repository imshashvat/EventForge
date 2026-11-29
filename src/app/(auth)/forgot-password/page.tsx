import { type Metadata } from "next";
import ForgotPasswordForm from "./forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot Password — EventForge",
  description: "Reset your EventForge account password.",
};

export default function ForgotPasswordPage() {
  return (
    <div style={{ width: "100%", maxWidth: "440px" }}>
      <div style={{ textAlign: "center", marginBottom: "32px" }}>
        <h1
          style={{
            fontFamily: "Georgia, serif",
            fontSize: "24px",
            fontWeight: 400,
            color: "var(--text)",
            marginBottom: "4px",
          }}
        >
          EventForge
        </h1>
        <p style={{ fontSize: "14px", color: "var(--text-muted)" }}>
          Reset your password
        </p>
      </div>

      <div
        style={{
          border: "1px solid var(--border)",
          padding: "32px",
          background: "var(--surface)",
        }}
      >
        <ForgotPasswordForm />

        <p
          style={{
            marginTop: "20px",
            textAlign: "center",
            fontSize: "14px",
            color: "var(--text-muted)",
          }}
        >
          Remember your password?{" "}
          <a href="/sign-in" style={{ color: "var(--text)", textDecorationLine: "underline" }}>
            Sign in
          </a>
        </p>
      </div>
    </div>
  );
}
