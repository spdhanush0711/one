import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
} as const;

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Normalize an authenticated user identifier or reject if missing/blank. */
export function normalizeOwnerKey(identity: string): string {
  const normalized = identity.trim().toLowerCase();
  if (!normalized) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication required");
  }
  return normalized;
}

/** Return a private, uncached JSON response for user-scoped API data. */
export function privateJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
}

/** Parse a named cookie value from a standard Request Cookie header. */
export function readCookieFromHeader(
  cookieHeader: string | null,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      const raw = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

/**
 * Reject state-changing requests whose Origin header does not match the app host.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;

  const expectedHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!expectedHost) {
    throw new HttpError(403, "FORBIDDEN_ORIGIN", "Invalid request origin");
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "FORBIDDEN_ORIGIN", "Invalid request origin");
  }

  if (originHost !== expectedHost) {
    throw new HttpError(403, "FORBIDDEN_ORIGIN", "Origin mismatch");
  }
}

/** Standard JSON error envelope that hides internal stack traces and DB errors. */
export function handleApiError(err: unknown, context: string): NextResponse {
  const requestId = randomUUID();
  if (err instanceof HttpError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message, requestId } },
      { status: err.status },
    );
  }

  const message = err instanceof Error ? err.message : "Unknown error";
  console.error(`[${requestId}] ${context}: ${message}`);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred",
        requestId,
      },
    },
    { status: 500 },
  );
}
