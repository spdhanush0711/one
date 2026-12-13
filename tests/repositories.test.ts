import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TEMPLATE_COLUMNS } from "../src/config/template";
import { requireOwnerKey } from "../src/server/repositories/owner";
import {
  clearSuppliers,
  countSuppliers,
  listSuppliers,
  normalizePagination,
} from "../src/server/repositories/supplierRepo";
import {
  getBatchById,
  getBatchResults,
  getLatestBatch,
} from "../src/server/repositories/importRepo";

test("0001_init.sql includes every template column with matching SQL type", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase", "migrations", "0001_init.sql"),
    "utf8",
  );

  for (const col of TEMPLATE_COLUMNS) {
    const pattern = new RegExp(`\\b${col.key}\\s+${col.dbType}\\b`);
    assert.match(sql, pattern, `Expected column ${col.key} ${col.dbType} in SQL`);
  }

  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on [\s\S]*? from anon, authenticated/i);
  assert.match(sql, /create or replace function public\.commit_import/i);
});

test("normalizePagination clamps invalid page and oversized pageSize", () => {
  assert.deepEqual(normalizePagination(0, 500), {
    page: 1,
    pageSize: 100,
    from: 0,
    to: 99,
  });
  assert.deepEqual(normalizePagination(3, 25), {
    page: 3,
    pageSize: 25,
    from: 50,
    to: 74,
  });
});

test("getBatchResults paginates with .range() past 1000 rows", async () => {
  const ranges: Array<[number, number]> = [];
  const fakeRows = Array.from({ length: 1005 }, (_, i) => ({
    id: i + 1,
    batch_id: "b1",
    sheet_name: "Sheet1",
    row_number: i + 2,
    status: "imported",
    reasons: [],
    notes: [],
    source: {},
  }));

  const fakeClient = {
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        order() {
          return this;
        },
        async range(from: number, to: number) {
          ranges.push([from, to]);
          return { data: fakeRows.slice(from, to + 1), error: null };
        },
      };
    },
  } as unknown as SupabaseClient;

  const results = await getBatchResults(fakeClient, "b1");
  assert.equal(results.length, 1005);
  assert.deepEqual(ranges, [
    [0, 999],
    [1000, 1999],
  ]);
});

test("0002_user_isolation.sql enforces per-user supplier ownership and composite dedupe", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase", "migrations", "0002_user_isolation.sql"),
    "utf8",
  );

  assert.match(sql, /add column if not exists uploaded_by text/i);
  assert.match(sql, /drop constraint if exists suppliers_dedupe_key_key/i);
  assert.match(sql, /unique \(uploaded_by, dedupe_key\)/i);
  assert.match(sql, /on conflict \(uploaded_by, dedupe_key\) do nothing/i);
  assert.match(sql, /uploaded_by is required/i);
});

test("repository gates require normalized owner and scope every query and delete", async () => {
  assert.equal(requireOwnerKey("  Alice@Example.COM "), "alice@example.com");
  assert.throws(() => requireOwnerKey("   "), /required/i);

  const calls: Array<{ table: string; op: string; filters: Array<[string, unknown]> }> = [];

  function makeRecorderClient(batchOwner: string | null) {
    return {
      from(table: string) {
        const filters: Array<[string, unknown]> = [];
        let op = "select";
        const builder = {
          select() {
            op = "select";
            return builder;
          },
          delete() {
            op = "delete";
            return builder;
          },
          eq(col: string, val: unknown) {
            filters.push([col, val]);
            return builder;
          },
          order() {
            return builder;
          },
          limit() {
            return builder;
          },
          async range() {
            calls.push({ table, op, filters: [...filters] });
            return { data: [], count: 0, error: null };
          },
          async maybeSingle() {
            calls.push({ table, op, filters: [...filters] });
            const ownerFilter = filters.find(([col]) => col === "uploaded_by")?.[1];
            const matches =
              batchOwner !== null && ownerFilter === batchOwner;
            return {
              data: matches ? { id: "b1", uploaded_by: batchOwner } : null,
              error: null,
            };
          },
          then(
            onFulfilled: (val: { count: number; error: null }) => unknown,
          ) {
            calls.push({ table, op, filters: [...filters] });
            return Promise.resolve({ count: 0, error: null }).then(onFulfilled);
          },
        };
        return builder;
      },
    } as unknown as SupabaseClient;
  }

  const clientOwnedByAlice = makeRecorderClient("alice@example.com");

  await getLatestBatch(clientOwnedByAlice, "  Bob@Example.COM ");
  await getBatchById(clientOwnedByAlice, "b1", "Bob@Example.COM");
  const crossResults = await getBatchResults(
    clientOwnedByAlice,
    "b1",
    "bob@example.com",
  );
  assert.deepEqual(crossResults, []);

  await listSuppliers(clientOwnedByAlice, 1, 25, "Bob@Example.COM");
  await countSuppliers(clientOwnedByAlice, "Bob@Example.COM");
  await clearSuppliers(clientOwnedByAlice, "Bob@Example.COM");

  for (const c of calls) {
    assert.deepEqual(
      c.filters.find(([col]) => col === "uploaded_by"),
      ["uploaded_by", "bob@example.com"],
      `Expected uploaded_by gate on ${c.table} (${c.op})`,
    );
  }

  await assert.rejects(() => getLatestBatch(clientOwnedByAlice, " "), /required/i);
  await assert.rejects(() => listSuppliers(clientOwnedByAlice, 1, 25, ""), /required/i);
  await assert.rejects(() => countSuppliers(clientOwnedByAlice, ""), /required/i);
  await assert.rejects(() => clearSuppliers(clientOwnedByAlice, "  "), /required/i);
});
