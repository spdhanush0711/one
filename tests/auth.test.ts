import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  normalizeOwnerKey,
  PRIVATE_NO_STORE_HEADERS,
  privateJson,
  readCookieFromHeader,
} from "../src/server/auth/http";
import {
  signSessionToken,
  verifySessionToken,
} from "../src/server/auth/session";
import { createSupabaseAuthProvider } from "../src/server/auth/supabaseAuth";

test("signSessionToken and verifySessionToken round-trip and reject tampered tokens", async () => {
  const secret = "test-session-secret-minimum-32-bytes-long";
  const token = await signSessionToken("alice@example.com", secret);
  const decoded = await verifySessionToken(token, secret);
  assert.deepEqual(decoded, { username: "alice@example.com" });

  assert.equal(await verifySessionToken(`${token}tamper`, secret), null);
  assert.equal(
    await verifySessionToken(token, "wrong-secret-minimum-32-bytes-long!!"),
    null,
  );
});

test("readCookieFromHeader extracts named cookie safely", () => {
  assert.equal(
    readCookieFromHeader("foo=bar; session=abc.def.ghi; baz=1", "session"),
    "abc.def.ghi",
  );
  assert.equal(readCookieFromHeader("foo=bar", "session"), null);
  assert.equal(readCookieFromHeader(null, "session"), null);
});

test("assertSameOrigin permits matching host and rejects mismatched Origin", () => {
  const same = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: {
      host: "localhost:3000",
      origin: "http://localhost:3000",
    },
  });
  assert.doesNotThrow(() => assertSameOrigin(same));

  const cross = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: {
      host: "localhost:3000",
      origin: "https://evil.example",
    },
  });
  assert.throws(() => assertSameOrigin(cross), HttpError);
});

test("handleApiError returns structured error without leaking internal details", async () => {
  const res = handleApiError(new Error("DB password leak"), "test");
  assert.equal(res.status, 500);
  const body = (await res.json()) as {
    error: { code: string; message: string; requestId: string };
  };
  assert.equal(body.error.code, "INTERNAL_ERROR");
  assert.ok(!body.error.message.includes("DB password"));
  assert.ok(body.error.requestId.length > 0);
});

test("createSupabaseAuthProvider exposes signup, password login, and OTP methods", () => {
  const provider = createSupabaseAuthProvider(
    "https://example.supabase.co",
    "sb_secret_dummy",
  );
  assert.equal(typeof provider.signUp, "function");
  assert.equal(typeof provider.signInWithPassword, "function");
  assert.equal(typeof provider.sendOtp, "function");
  assert.equal(typeof provider.verifyOtp, "function");
});

test("normalizeOwnerKey rejects blank identities and privateJson disables caching", async () => {
  assert.equal(normalizeOwnerKey("  Alice@OneCliq.Test  "), "alice@onecliq.test");
  assert.throws(() => normalizeOwnerKey("   "), /Authentication required/);

  const res = privateJson({ ok: true }, 201);
  assert.equal(res.status, 201);
  assert.equal(
    res.headers.get("cache-control"),
    PRIVATE_NO_STORE_HEADERS["Cache-Control"],
  );
  assert.equal(res.headers.get("vary"), "Cookie");
});
