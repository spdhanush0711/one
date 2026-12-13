"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "../../components/AuthShell";

type LoginMode = "password" | "otp";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<LoginMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function postJson(url: string, payload: Record<string, unknown>) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    return { ok: response.ok, message: body?.error?.message };
  }

  async function handlePasswordLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const res = await postJson("/api/auth/login", { email, password });
      if (!res.ok) {
        setError(res.message ?? "Sign-in failed");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while signing in");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendOtp() {
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const res = await postJson("/api/auth/otp/send", { email, mode: "login" });
      if (!res.ok) {
        setError(res.message ?? "Could not send OTP code");
        return;
      }
      setOtpSent(true);
      setInfo(`Verification code sent to ${email.trim().toLowerCase()}.`);
    } catch {
      setError("Network error while sending OTP code");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!otpSent) {
      await handleSendOtp();
      return;
    }

    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const res = await postJson("/api/auth/otp/verify", {
        email,
        token: otpCode,
        mode: "login",
      });
      if (!res.ok) {
        setError(res.message ?? "Verification failed");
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

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in with your password or an email OTP code."
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="auth-link">
            Create an account
          </Link>
        </>
      }
    >
      <div className="auth-tabs" role="group" aria-label="Sign-in method">
        <button
          type="button"
          className={`auth-tab${mode === "password" ? " auth-tab-active" : ""}`}
          aria-pressed={mode === "password"}
          onClick={() => {
            setMode("password");
            setError(null);
            setInfo(null);
          }}
        >
          Password
        </button>
        <button
          type="button"
          className={`auth-tab${mode === "otp" ? " auth-tab-active" : ""}`}
          aria-pressed={mode === "otp"}
          onClick={() => {
            setMode("otp");
            setError(null);
            setInfo(null);
          }}
        >
          Email OTP
        </button>
      </div>

      {mode === "password" ? (
        <form onSubmit={handlePasswordLogin} className="auth-form">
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
            <span className="auth-label">Password</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="auth-input"
            />
          </label>

          {error ? (
            <div role="alert" className="alert alert-error" style={{ margin: 0 }}>
              {error}
            </div>
          ) : null}

          <button type="submit" className="btn-auth-primary" disabled={submitting}>
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleOtpSubmit} className="auth-form">
          <label className="auth-field">
            <span className="auth-label">Email</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              placeholder="name@company.com"
              required
              value={email}
              disabled={otpSent}
              onChange={(e) => setEmail(e.target.value)}
              className="auth-input"
            />
          </label>

          {otpSent ? (
            <label className="auth-field">
              <span className="auth-label">6-digit OTP code</span>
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
          ) : null}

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

          {otpSent ? (
            <div className="auth-form">
              <button
                type="submit"
                className="btn-auth-primary"
                disabled={submitting}
              >
                {submitting ? "Verifying..." : "Verify & sign in"}
              </button>
              <div className="auth-actions-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  disabled={submitting}
                  onClick={() => void handleSendOtp()}
                >
                  Resend code
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  disabled={submitting}
                  onClick={() => {
                    setOtpSent(false);
                    setOtpCode("");
                    setInfo(null);
                    setError(null);
                  }}
                >
                  Change email
                </button>
              </div>
            </div>
          ) : (
            <button
              type="submit"
              className="btn-auth-primary"
              disabled={submitting}
            >
              {submitting ? "Sending code..." : "Send OTP code"}
            </button>
          )}
        </form>
      )}
    </AuthShell>
  );
}
