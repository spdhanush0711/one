import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import type { LlmClient } from "../src/server/llm/client";
import type {
  CommitImportBatchInput,
  CommitImportRowInput,
  ImportBatchRow,
  ImportRowResultRow,
} from "../src/server/repositories/types";
import {
  importSupplierWorkbook,
  type ImportPersistence,
} from "../src/server/services/importFile";

function createInMemoryPersistence(): {
  persistence: ImportPersistence;
  supplierKeys: Set<string>;
} {
  const supplierKeys = new Set<string>();
  const batches = new Map<string, ImportBatchRow>();
  const resultsByBatch = new Map<string, ImportRowResultRow[]>();
  const cache = new Map<string, { mapping: Record<string, unknown>; model: string }>();

  const persistence: ImportPersistence = {
    cache: {
      async get(sig) {
        return cache.get(sig) ?? null;
      },
      async set(sig, mapping, model) {
        cache.set(sig, { mapping, model });
      },
    },
    async commit(
      batch: CommitImportBatchInput,
      rows: readonly CommitImportRowInput[],
    ): Promise<string> {
      const id = randomUUID();
      batches.set(id, {
        id,
        ...batch,
        created_at: new Date().toISOString(),
      });

      const stored: ImportRowResultRow[] = rows.map((r, idx) => {
        if (r.status === "imported" && r.dedupe_key) {
          if (supplierKeys.has(r.dedupe_key)) {
            return {
              id: idx + 1,
              batch_id: id,
              sheet_name: r.sheet_name,
              row_number: r.row_number,
              status: "skipped",
              reasons: ["Already imported: this supplier is already in the table"],
              notes: r.notes,
              source: r.source,
            };
          }
          supplierKeys.add(r.dedupe_key);
        }
        return {
          id: idx + 1,
          batch_id: id,
          sheet_name: r.sheet_name,
          row_number: r.row_number,
          status: r.status,
          reasons: r.reasons,
          notes: r.notes,
          source: r.source,
        };
      });

      resultsByBatch.set(id, stored);
      return id;
    },
    async getBatch(batchId) {
      return batches.get(batchId) ?? null;
    },
    async getResults(batchId) {
      return resultsByBatch.get(batchId) ?? [];
    },
  };

  return { persistence, supplierKeys };
}

const NO_KEY_LLM: LlmClient = {
  async generateJson() {
    throw new Error("Should not be called without API key");
  },
};

test("re-uploading each assignment sample adds zero duplicate suppliers", async () => {
  const { persistence, supplierKeys } = createInMemoryPersistence();
  const sampleDir = join(
    process.cwd(),
    "docs",
    "assignment",
    "samples",
    "sample-files",
  );

  const scenarios = [
    { file: "V04_level-1_renamed_headers.xlsx", imported: 15, notImported: 0 },
    { file: "V04_level-2_duplicates.xlsx", imported: 10, notImported: 3 },
    { file: "V04_level-3_allowed_values.xlsx", imported: 10, notImported: 4 },
  ];

  let expectedSuppliers = 0;

  for (const s of scenarios) {
    const buffer = readFileSync(join(sampleDir, s.file));

    const first = await importSupplierWorkbook({
      buffer,
      fileName: s.file,
      uploadedBy: "admin",
      apiKey: "",
      model: "gemini-3.5-flash-lite",
      llmClient: NO_KEY_LLM,
      persistence,
      uploadDateIst: "2026-12-12",
    });

    expectedSuppliers += s.imported;
    assert.equal(first.summary.imported, s.imported);
    assert.equal(first.summary.notImported, s.notImported);
    assert.equal(first.summary.skipped, 0);
    assert.equal(supplierKeys.size, expectedSuppliers);
    assert.equal(first.batch.fallbackNotice, "Columns were matched without AI");

    // Re-upload identical file: valid rows must become skipped, 0 added
    const second = await importSupplierWorkbook({
      buffer,
      fileName: s.file,
      uploadedBy: "admin",
      apiKey: "",
      model: "gemini-3.5-flash-lite",
      llmClient: NO_KEY_LLM,
      persistence,
      uploadDateIst: "2026-12-12",
    });

    assert.equal(second.summary.imported, 0);
    assert.equal(second.summary.notImported, s.notImported);
    assert.equal(second.summary.skipped, s.imported);
    assert.equal(supplierKeys.size, expectedSuppliers);
  }
});

test("pipeline handles row-4 headers, skipped lines, unknown extra columns, and multi-sheet workbooks", async () => {
  const { persistence } = createInMemoryPersistence();
  const wb = XLSX.utils.book_new();
  const sheet1 = XLSX.utils.aoa_to_sheet([
    ["Vendor Upload"],
    ["Prepared for December"],
    [],
    ["Supplier", "State", "GSTIN", "Internal Tag"],
    ["Acme Corp", "Karnataka", "29ABCDE1234F1Z5", "TAG-1"],
    [],
    ["Supplier", "State", "GSTIN", "Internal Tag"],
    ["Total Suppliers: 1"],
    ["Total Solutions Pvt Ltd", "TN", "33ABCDE1234F1Z5", "TAG-2"],
  ]);
  const sheet2 = XLSX.utils.aoa_to_sheet([["Notes", "Only comments here"]]);
  XLSX.utils.book_append_sheet(wb, sheet1, "Suppliers");
  XLSX.utils.book_append_sheet(wb, sheet2, "Notes");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

  const report = await importSupplierWorkbook({
    buffer,
    fileName: "messy.xlsx",
    uploadedBy: "admin",
    apiKey: "",
    model: "gemini-3.5-flash-lite",
    llmClient: NO_KEY_LLM,
    persistence,
    uploadDateIst: "2026-12-12",
  });

  assert.equal(report.summary.imported, 2);
  assert.equal(report.summary.notImported, 0);
  assert.equal(report.summary.skipped, 6);
  assert.equal(
    report.summary.imported + report.summary.notImported + report.summary.skipped,
    report.summary.totalRows,
  );
  assert.equal(report.ignoredSheets?.[0]?.name, "Notes");
  assert.ok(
    report.rows.some((r) =>
      r.notes.some((n) => n.includes("Ignored extra column(s): Internal Tag")),
    ),
  );
});

test("pipeline flags missing required column on every data row", async () => {
  const { persistence } = createInMemoryPersistence();
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Supplier", "State", "Email"],
    ["Acme Corp", "Karnataka", "a@b.com"],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

  const report = await importSupplierWorkbook({
    buffer,
    fileName: "missing-gstin.xlsx",
    uploadedBy: "admin",
    apiKey: "",
    model: "gemini-3.5-flash-lite",
    llmClient: NO_KEY_LLM,
    persistence,
    uploadDateIst: "2026-12-12",
  });

  assert.equal(report.summary.imported, 0);
  assert.equal(report.summary.notImported, 1);
  assert.match(report.rows[0].reasons[0], /Column gstin was not found/);
});
