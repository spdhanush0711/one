import { z } from "zod";

export const EnvSchema = z.object({
  SESSION_SECRET: z
    .string()
    .min(32, "SESSION_SECRET must be at least 32 characters"),
  SUPABASE_URL: z.string().url("SUPABASE_URL must be a valid URL"),
  SUPABASE_SECRET_KEY: z
    .string()
    .min(1, "SUPABASE_SECRET_KEY is required"),
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
});

export type AppEnv = z.infer<typeof EnvSchema>;

/** Parse and validate server environment variables without caching. */
export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  return EnvSchema.parse({
    SESSION_SECRET: raw.SESSION_SECRET,
    SUPABASE_URL: raw.SUPABASE_URL,
    SUPABASE_SECRET_KEY: raw.SUPABASE_SECRET_KEY,
    GEMINI_API_KEY: raw.GEMINI_API_KEY,
    GEMINI_MODEL: raw.GEMINI_MODEL || "gemini-3.5-flash-lite",
  });
}
