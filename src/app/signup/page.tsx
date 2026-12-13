"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "../../components/AuthShell";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<"form" | "otp">("form");
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const body = (await response.json().catch(() => null)) as {
        requiresOtp?: boolean;
        email?: string;
        error?: { message?: string };
      } | null;

      if (!response.ok) {
        setError(body?.error?.message ?? "Sign-up failed");
        return;
      }

      if (body?.requiresOtp === false) {
        router.push("/");
        router.refresh();
        return;
      }

      setStep("otp");
      setInfo(
        `Enter the 6-digit verification code sent to ${body?.email ?? email.trim().toLowerCase()}.`,
      );
    } catch {
      setError("Network error while creating account");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token: otpCode, mode: "signup" }),
      });

      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;

      if (!response.ok) {
        setError(body?.error?.message ?? "Verification failed");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while verifying OTP code");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, mode: "signup" }),
      });

      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;

      if (!response.ok) {
        setError(body?.error?.message ?? "Could not resend OTP code");
        return;
      }

      setInfo(`A new verification code was sent to ${email.trim().toLowerCase()}.`);
    } catch {
      setError("Network error while resending code");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title={step === "form" ? "Create your account" : "Verify your email"}
      subtitle={
        step === "form"
          ? "Sign up with your email and a password, then verify via OTP."
          : "Check your inbox for the 6-digit verification code."
      }
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="auth-link">
            Sign in
          </Link>
        </>
      }
    >
      {step === "form" ? (
        <form onSubmit={handleSignup} className="auth-form">
          <label className="auth-field">
            <span className="auth-label">Email</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              placeholder="name@company.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="auth-input"
            />
          </label>

          <label className="auth-field">
            <span className="auth-label">Password (minimum 8 characters)</span>
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="auth-input"
            />
          </label>

          <label className="auth-field">
            <span className="auth-label">Confirm password</span>
            <input
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="auth-input"
            />
          </label>

          {error ? (
            <div role="alert" className="alert alert-error" style={{ margin: 0 }}>
              {error}
            </div>
          ) : null}

          <button type="submit" className="btn-auth-primary" disabled={submitting}>
            {submitting ? "Creating account..." : "Sign up"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="auth-form">
          <label className="auth-field">
            <span className="auth-label">6-digit verification code</span>
            <input
              type="text"
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              pattern="\d{6,8}"
              required
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              className="auth-input auth-input-otp"
            />
          </label>

          {info ? (
            <div role="status" className="alert alert-info" style={{ margin: 0 }}>
              {info}
            </div>
          ) : null}

          {error ? (
            <div role="alert" className="alert alert-error" style={{ margin: 0 }}>
              {error}
            </div>
          ) : null}

          <button type="submit" className="btn-auth-primary" disabled={submitting}>
            {submitting ? "Verifying..." : "Verify email"}
          </button>

          <div className="auth-actions-row">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              disabled={submitting}
              onClick={() => void handleResend()}
            >
              Resend code
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              disabled={submitting}
              onClick={() => {
                setStep("form");
                setOtpCode("");
                setInfo(null);
                setError(null);
              }}
            >
              Back
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
