import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  commitImport,
  getBatchById,
  getBatchResults,
  getLatestBatch,
} from "../src/server/repositories/importRepo";
import {
  clearSuppliers,
  countSuppliers,
  listSuppliers,
} from "../src/server/repositories/supplierRepo";

function loadDotEnvLocal(): void {
  const envPath = join(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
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
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    console.error(
      "Missing SUPABASE_URL or SUPABASE_SECRET_KEY in environment / .env.local",
    );
    process.exit(1);
  }

  const client = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const userA = "phase2-user-a@example.com";
  const userB = "phase2-user-b@example.com";
  const testGstin = "29TESTP1234Q1Z5";
  const batchInputA = {
    file_name: "phase2-integration-check.xlsx",
    file_sha256: "0".repeat(64),
    uploaded_by: userA,
    upload_date_ist: "2026-12-12",
    mapping_source: "fallback" as const,
    model: null,
  };
  const batchInputB = {
    ...batchInputA,
    file_name: "phase2-user-b.xlsx",
    uploaded_by: userB,
  };

  const rowInput = {
    sheet_name: "Sheet1",
    row_number: 2,
    status: "imported" as const,
    reasons: [],
    notes: [],
    source: { Supplier: "Phase 2 Test Supplier", GSTIN: testGstin },
    dedupe_key: testGstin,
    record: {
      supplier_name: "Phase 2 Test Supplier",
      state: "Karnataka",
      gstin: testGstin,
      pan: "TESTP1234Q",
      contact_mobile: "+919876543210",
      email: "phase2@supplier.example",
      credit_days: 30,
      registered_on: "2025-01-15",
    },
  };

  await clearSuppliers(client, userA);
  await clearSuppliers(client, userB);

  const batch1 = await commitImport(client, batchInputA, [rowInput]);
  const page = await listSuppliers(client, 1, 50, userA);
  assert.equal(page.total, 1);
  const saved = page.rows[0];
  assert.equal(saved.supplier_name, "Phase 2 Test Supplier");
  assert.equal(saved.state, "Karnataka");
  assert.equal(saved.gstin, testGstin);
  assert.equal(saved.pan, "TESTP1234Q");
  assert.equal(saved.contact_mobile, "+919876543210");
  assert.equal(saved.email, "phase2@supplier.example");
  assert.equal(saved.credit_days, 30);
  assert.equal(saved.registered_on, "2025-01-15");

  // Re-upload by same user skips duplicate supplier
  const batch2 = await commitImport(client, batchInputA, [rowInput]);
  assert.equal(await countSuppliers(client, userA), 1);

  const results2 = await getBatchResults(client, batch2, userA);
  assert.equal(results2.length, 1);
  assert.equal(results2[0].status, "skipped");
  assert.match(results2[0].reasons[0], /Already imported/);

  // User B cannot see User A's batch, results, or suppliers, and can import the same GSTIN independently
  assert.equal(await getBatchById(client, batch1, userB), null);
  assert.deepEqual(await getBatchResults(client, batch1, userB), []);
  assert.equal(await countSuppliers(client, userB), 0);
  assert.equal((await listSuppliers(client, 1, 50, userB)).total, 0);

  const batchB = await commitImport(client, batchInputB, [rowInput]);
  const resultsB = await getBatchResults(client, batchB, userB);
  assert.equal(resultsB[0].status, "imported");
  assert.equal(await countSuppliers(client, userB), 1);
  assert.equal((await getLatestBatch(client, userB))?.id, batchB);
  assert.equal((await getLatestBatch(client, userA))?.id, batch2);

  // Clearing User B's suppliers leaves User A's suppliers untouched
  await clearSuppliers(client, userB);
  assert.equal(await countSuppliers(client, userB), 0);
  assert.equal(await countSuppliers(client, userA), 1);

  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (publishableKey) {
    const anonClient = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const anonRead = await anonClient.from("suppliers").select("id");
    assert.ok(
      anonRead.error !== null || (anonRead.data?.length ?? 0) === 0,
      "Publishable key must read nothing from suppliers",
    );
  }

  await clearSuppliers(client, userA);
  await client.from("import_batches").delete().in("id", [batch1, batch2, batchB]);
  console.log("PASS: Phase 2 Supabase integration + user isolation check succeeded");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
