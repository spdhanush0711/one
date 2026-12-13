import { createClient } from "@supabase/supabase-js";
import { HttpError } from "./http";

export type OtpMode = "login" | "signup";

export interface AuthProvider {
  signUp(
    email: string,
    password: string,
  ): Promise<{ email: string; requiresOtp: boolean }>;
  signInWithPassword(
    email: string,
    password: string,
  ): Promise<{ email: string }>;
  sendOtp(email: string, mode: OtpMode): Promise<void>;
  verifyOtp(
    email: string,
    token: string,
    mode: OtpMode,
  ): Promise<{ email: string }>;
}

/**
 * Create a fresh, stateless Supabase client per auth request so user sessions
 * never mutate the shared service_role database client.
 */
function createStatelessAuthClient(url: string, secretKey: string) {
  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function mapAuthError(
  status: number | undefined,
  message: string,
  fallbackStatus: number,
  code: string,
): HttpError {
  if (status === 429 || /rate limit|too many requests|for security purposes/i.test(message)) {
    return new HttpError(
      429,
      "RATE_LIMITED",
      "Too many email/auth requests. Please wait a minute and try again.",
    );
  }
  return new HttpError(fallbackStatus, code, message);
}

/** Build a Supabase Auth provider backed by SUPABASE_URL & SUPABASE_SECRET_KEY. */
export function createSupabaseAuthProvider(
  url: string,
  secretKey: string,
): AuthProvider {
  return {
    async signUp(email, password) {
      const client = createStatelessAuthClient(url, secretKey);
      const { data, error } = await client.auth.signUp({ email, password });
      if (error) {
        throw mapAuthError(error.status, error.message, 400, "SIGNUP_FAILED");
      }
      // Supabase returns an empty identities array when an already-confirmed email re-registers.
      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        throw new HttpError(
          409,
          "USER_EXISTS",
          "An account with this email already exists. Please sign in.",
        );
      }
      return {
        email: data.user?.email ?? email,
        requiresOtp: !data.session,
      };
    },

    async signInWithPassword(email, password) {
      const client = createStatelessAuthClient(url, secretKey);
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user?.email) {
        const msg = error?.message ?? "Invalid login credentials";
        if (/email not confirmed/i.test(msg)) {
          throw new HttpError(
            403,
            "EMAIL_NOT_CONFIRMED",
            "Please verify your email with the OTP code first",
          );
        }
        if (error?.status === 429) {
          throw mapAuthError(429, msg, 429, "RATE_LIMITED");
        }
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Wrong email or password",
        );
      }
      return { email: data.user.email };
    },

    async sendOtp(email, mode) {
      const client = createStatelessAuthClient(url, secretKey);
      if (mode === "signup") {
        const { error } = await client.auth.resend({
          type: "signup",
          email,
        });
        if (error) {
          throw mapAuthError(
            error.status,
            error.message,
            400,
            "OTP_SEND_FAILED",
          );
        }
        return;
      }

      const { error } = await client.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
      if (error) {
        if (/signups not allowed|user not found/i.test(error.message)) {
          throw new HttpError(
            404,
            "USER_NOT_FOUND",
            "No account found for this email. Please sign up first.",
          );
        }
        throw mapAuthError(error.status, error.message, 400, "OTP_SEND_FAILED");
      }
    },

    async verifyOtp(email, token, mode) {
      const client = createStatelessAuthClient(url, secretKey);
      const { data, error } = await client.auth.verifyOtp({
        email,
        token,
        type: mode === "signup" ? "signup" : "email",
      });
      if (error || !data.user?.email) {
        if (error?.status === 429) {
          throw mapAuthError(429, error.message, 429, "RATE_LIMITED");
        }
        throw new HttpError(
          401,
          "INVALID_OTP",
          "Invalid or expired verification code",
        );
      }
      return { email: data.user.email };
    },
  };
}
