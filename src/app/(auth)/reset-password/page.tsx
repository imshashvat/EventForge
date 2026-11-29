import { type Metadata } from "next";
import ResetPasswordForm from "./reset-password-form";

export const metadata: Metadata = {
  title: "Set New Password — EventForge",
  description: "Choose a new password for your EventForge account.",
};

export default function ResetPasswordPage() {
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
          Choose a new password
        </p>
      </div>

      <div
        style={{
          border: "1px solid var(--border)",
          padding: "32px",
          background: "var(--surface)",
        }}
      >
        <ResetPasswordForm />
      </div>
    </div>
  );
}
