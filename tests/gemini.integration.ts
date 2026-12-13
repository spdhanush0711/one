import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FALLBACK_DISCLOSURE, geminiClient } from "../src/server/llm/client";
import { resolveSheetColumnMapping } from "../src/server/llm/mapping";
import { resolveUnknownStatesWithLlm } from "../src/server/llm/categories";
import { readWorkbook } from "../src/server/excel/read";

function loadDotEnvLocal(): void {
  const envPath = join(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main(): Promise<void> {
  loadDotEnvLocal();
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  if (!apiKey) {
    console.error("Missing GEMINI_API_KEY in environment / .env.local");
    process.exit(1);
  }

  const samplePath = join(
    process.cwd(),
    "docs",
    "assignment",
    "samples",
    "sample-files",
    "V04_level-3_allowed_values.xlsx",
  );
  const wb = readWorkbook(readFileSync(samplePath), "V04_level-3_allowed_values.xlsx");

  const realMapping = await resolveSheetColumnMapping({
    rows: wb.sheets[0].rows,
    apiKey,
    model,
    client: geminiClient,
  });
  assert.equal(realMapping.mappingSource, "llm");
  assert.equal(realMapping.headerRowNumber, 1);

  const states = await resolveUnknownStatesWithLlm({
    distinctValues: ["Tml Nadu", "Goa"],
    apiKey,
    model,
    client: geminiClient,
  });
  assert.equal(states.get("Tml Nadu"), "Tamil Nadu");
  assert.equal(states.get("Goa"), null);

  const badKeyResult = await resolveSheetColumnMapping({
    rows: wb.sheets[0].rows,
    apiKey: "invalid-test-key-for-fallback-check",
    model,
    client: geminiClient,
  });
  assert.equal(badKeyResult.mappingSource, "fallback");
  assert.equal(badKeyResult.fallbackNotice, FALLBACK_DISCLOSURE);

  console.log("PASS: Phase 6 live Gemini + bad-key fallback check succeeded");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
