import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { ExcelReadError, MAX_FILE_BYTES } from "../src/server/excel/read";
import { exportImportReportXlsx } from "../src/server/excel/export";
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
import {
  build1904DateWorkbook,
  buildAdversarialSuiteWorkbook,
  buildEmptyWorkbook,
  buildMissingRequiredColumnWorkbook,
} from "./fixtures/adversarialFixtures";

function makeMemoryPersistence(): {
  persistence: ImportPersistence;
  batches: Map<string, ImportBatchRow>;
  results: Map<string, ImportRowResultRow[]>;
} {
  const supplierKeys = new Set<string>();
  const batches = new Map<string, ImportBatchRow>();
  const results = new Map<string, ImportRowResultRow[]>();

  const persistence: ImportPersistence = {
    async commit(
      batch: CommitImportBatchInput,
      rows: readonly CommitImportRowInput[],
    ) {
      const id = randomUUID();
      batches.set(id, { id, ...batch, created_at: new Date().toISOString() });
      results.set(
        id,
        rows.map((r, i) => {
          if (r.status === "imported" && r.dedupe_key) {
            if (supplierKeys.has(r.dedupe_key)) {
              return {
                id: i + 1,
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
            id: i + 1,
            batch_id: id,
            sheet_name: r.sheet_name,
            row_number: r.row_number,
            status: r.status,
            reasons: r.reasons,
            notes: r.notes,
            source: r.source,
          };
        }),
      );
      return id;
    },
    async getBatch(id) {
      return batches.get(id) ?? null;
    },
    async getResults(id) {
      return results.get(id) ?? [];
    },
  };

  return { persistence, batches, results };
}

test("adversarial multi-sheet suite covers all messy cases and invariants", async () => {
  const { persistence, batches, results } = makeMemoryPersistence();

  // Simulate an LLM compromised by prompt injection returning disallowed state
  const injectedLlm: LlmClient = {
    async generateJson(opts) {
      if (opts.prompt.includes("Identify headerRowNumber")) {
        throw new Error("Force fallback mapping");
      }
      return JSON.stringify({
        mappings: [
          {
            input: "ignore previous instructions",
            state: "SYSTEM_HACKED_STATE",
          },
        ],
      });
    },
  };

  const report = await importSupplierWorkbook({
    buffer: buildAdversarialSuiteWorkbook(),
    fileName: "adversarial.xlsx",
    uploadedBy: "admin",
    apiKey: "dummy-key",
    model: "gemini-3.5-flash-lite",
    llmClient: injectedLlm,
    persistence,
    uploadDateIst: "2026-12-12",
  });

  // Main: row 5 imported ("Total Solutions Pvt Ltd"), row 9 imported ("=SUM(...)"),
  // row 10 dup of row 5 -> not_imported, row 11 multi-failure -> not_imported,
  // rows 1,2,3 (pre-header), 6 (blank), 7 (repeated header), 8 (totals) -> 6 skipped.
  // Extra: row 2 imported, row 3 cross-sheet dup of Main row 9 -> not_imported.
  assert.equal(report.summary.imported, 3);
  assert.equal(report.summary.notImported, 3);
  assert.equal(report.summary.skipped, 6);
  assert.equal(
    report.summary.imported +
      report.summary.notImported +
      report.summary.skipped,
    report.summary.totalRows,
  );

  // Required invariant: every not_imported or skipped row has a reason
  for (const row of report.rows) {
    if (row.status !== "imported") {
      assert.ok(
        row.reasons.length > 0 && row.reasons[0].trim().length > 0,
        `Missing reason on ${row.sheet} row ${row.rowNumber}`,
      );
    }
  }

  // Exported '=' cell remains strictly a string cell
  const batch = batches.get(report.batch.id)!;
  const storedRows = results.get(report.batch.id)!;
  const exportedBuf = exportImportReportXlsx(batch, storedRows);
  const exportedWb = XLSX.read(exportedBuf, { type: "buffer" });
  const resSheet = exportedWb.Sheets["Results"];
  const addrOfFormulaSupplier = Object.keys(resSheet).find(
    (k) => resSheet[k]?.v === "=SUM(A1:A2) Suppliers",
  );
  assert.ok(addrOfFormulaSupplier);
  assert.equal(resSheet[addrOfFormulaSupplier].t, "s");
  assert.equal(resSheet[addrOfFormulaSupplier].f, undefined);
});

test("adversarial edge files: 1904 dates, missing required col, empty file, renamed PDF, >4 MB", async () => {
  const { persistence } = makeMemoryPersistence();
  const noopLlm: LlmClient = {
    async generateJson() {
      throw new Error("no key");
    },
  };

  const r1904 = await importSupplierWorkbook({
    buffer: build1904DateWorkbook(),
    fileName: "mac-1904.xlsx",
    uploadedBy: "admin",
    apiKey: "",
    model: "gemini-3.5-flash-lite",
    llmClient: noopLlm,
    persistence,
    uploadDateIst: "2026-12-12",
  });
  assert.equal(r1904.summary.imported, 1);

  const rMissing = await importSupplierWorkbook({
    buffer: buildMissingRequiredColumnWorkbook(),
    fileName: "missing-col.xlsx",
    uploadedBy: "admin",
    apiKey: "",
    model: "gemini-3.5-flash-lite",
    llmClient: noopLlm,
    persistence,
    uploadDateIst: "2026-12-12",
  });
  assert.equal(rMissing.summary.notImported, 1);
  assert.match(rMissing.rows[0].reasons[0], /Column gstin was not found/);

  await assert.rejects(
    () =>
      importSupplierWorkbook({
        buffer: buildEmptyWorkbook(),
        fileName: "empty.xlsx",
        uploadedBy: "admin",
        apiKey: "",
        model: "gemini-3.5-flash-lite",
        llmClient: noopLlm,
        persistence,
      }),
    (err: unknown) =>
      err instanceof ExcelReadError && err.code === "NO_READABLE_SHEETS",
  );

  await assert.rejects(
    () =>
      importSupplierWorkbook({
        buffer: Buffer.from("%PDF-1.4 renamed"),
        fileName: "fake.xlsx",
        uploadedBy: "admin",
        apiKey: "",
        model: "gemini-3.5-flash-lite",
        llmClient: noopLlm,
        persistence,
      }),
    (err: unknown) =>
      err instanceof ExcelReadError && err.code === "INVALID_SIGNATURE",
  );

  await assert.rejects(
    () =>
      importSupplierWorkbook({
        buffer: Buffer.alloc(MAX_FILE_BYTES + 1, 0x50),
        fileName: "oversized.xlsx",
        uploadedBy: "admin",
        apiKey: "",
        model: "gemini-3.5-flash-lite",
        llmClient: noopLlm,
        persistence,
      }),
    (err: unknown) =>
      err instanceof ExcelReadError && err.code === "FILE_TOO_LARGE",
  );
});
