import { NextResponse } from "next/server";
import { getEnv } from "../../config/env";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  normalizeOwnerKey,
  PRIVATE_NO_STORE_HEADERS,
  privateJson,
  readCookieFromHeader,
} from "./http";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
} from "./session";
import { createSupabaseAuthProvider, type AuthProvider } from "./supabaseAuth";

export {
  assertSameOrigin,
  handleApiError,
  HttpError,
  normalizeOwnerKey,
  PRIVATE_NO_STORE_HEADERS,
  privateJson,
  readCookieFromHeader,
};

/**
 * Enforce an authenticated session on every protected route handler.
 * Throws HttpError(401) when the cookie is absent or invalid.
 */
export async function requireSession(request: Request): Promise<SessionPayload> {
  const token = readCookieFromHeader(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME,
  );
  if (!token) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication required");
  }

  const env = getEnv();
  const session = await verifySessionToken(token, env.SESSION_SECRET);
  if (!session) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication required");
  }
  return { username: normalizeOwnerKey(session.username) };
}

/** Parse JSON request body or throw a clean 400 HttpError. */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Request body must be JSON");
  }
}

/** Return the server-side Supabase Auth provider configured from env. */
export function getAuthProvider(): AuthProvider {
  const env = getEnv();
  return createSupabaseAuthProvider(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY);
}

/** Sign the session JWT and return a 200 JSON response with the HttpOnly cookie set. */
export async function createAuthenticatedResponse(
  email: string,
  extra: Record<string, unknown> = {},
): Promise<NextResponse> {
  const owner = normalizeOwnerKey(email);
  const env = getEnv();
  const token = await signSessionToken(owner, env.SESSION_SECRET);
  const response = NextResponse.json(
    { user: { email: owner }, ...extra },
    { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
  );
  response.cookies.set(
    SESSION_COOKIE_NAME,
    token,
    sessionCookieOptions(process.env.NODE_ENV === "production"),
  );
  return response;
}
