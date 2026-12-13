import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "../../config/env";

let cachedClient: SupabaseClient | null = null;

/**
 * Create a server-only Supabase admin client using SUPABASE_SECRET_KEY.
 * Browser bundles can never import this module because of `server-only`.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!cachedClient) {
    const env = getEnv();
    cachedClient = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedClient;
}
