import "server-only";
import { parseEnv, type AppEnv } from "./envSchema";

let cachedEnv: AppEnv | null = null;

/** Lazily validate and return server-only environment configuration. */
export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}
