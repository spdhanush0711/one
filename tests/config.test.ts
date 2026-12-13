import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_STATE_NAMES,
  ALLOWED_STATES,
  DEDUPE_FIELDS,
  PLACEHOLDER_VALUES,
  STATE_CODE_BY_NAME,
  TEMPLATE_COLUMNS,
  TEMPLATE_VERSION,
} from "../src/config/template";
import { parseEnv } from "../src/config/envSchema";

test("template config matches V04 workbook schema", () => {
  assert.equal(TEMPLATE_VERSION, "V04");
  assert.equal(TEMPLATE_COLUMNS.length, 8);
  assert.deepEqual(
    TEMPLATE_COLUMNS.map((c) => c.key),
    [
      "supplier_name",
      "state",
      "gstin",
      "pan",
      "contact_mobile",
      "email",
      "credit_days",
      "registered_on",
    ],
  );
  assert.deepEqual(
    TEMPLATE_COLUMNS.filter((c) => c.required).map((c) => c.key),
    ["supplier_name", "state", "gstin"],
  );
  assert.equal(ALLOWED_STATES.length, 8);
  assert.equal(ALLOWED_STATE_NAMES.length, 8);
  assert.equal(STATE_CODE_BY_NAME["Tamil Nadu"], "33");
  assert.equal(STATE_CODE_BY_NAME["Delhi"], "07");
  assert.deepEqual(DEDUPE_FIELDS, ["gstin"]);
  assert.ok(PLACEHOLDER_VALUES.includes("na"));
});

test("parseEnv accepts valid configuration and applies default model", () => {
  const env = parseEnv({
    SESSION_SECRET: "a".repeat(32),
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_test",
    GEMINI_API_KEY: "test-gemini-key",
  });
  assert.equal(env.GEMINI_MODEL, "gemini-3.5-flash-lite");
  assert.equal(env.SUPABASE_URL, "https://example.supabase.co");
});

test("parseEnv rejects short SESSION_SECRET and invalid SUPABASE_URL", () => {
  assert.throws(() =>
    parseEnv({
      SESSION_SECRET: "too-short",
      SUPABASE_URL: "not-a-url",
      SUPABASE_SECRET_KEY: "sb_secret_test",
      GEMINI_API_KEY: "test-gemini-key",
    }),
  );
});
