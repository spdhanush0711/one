import { test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { exportImportReportXlsx } from "../src/server/excel/export";
import type {
  ImportBatchRow,
  ImportRowResultRow,
} from "../src/server/repositories/types";

test("exportImportReportXlsx matches rows 1-for-1, forces string cells on '=' inputs, and discloses fallback", () => {
  const batch: ImportBatchRow = {
    id: "11111111-1111-4111-8111-111111111111",
    file_name: "messy.xlsx",
    file_sha256: "a".repeat(64),
    uploaded_by: "admin",
    upload_date_ist: "2026-12-12",
    mapping_source: "fallback",
    model: null,
    created_at: "2026-12-12T10:00:00Z",
  };

  const results: ImportRowResultRow[] = [
    {
      id: 1,
      batch_id: batch.id,
      sheet_name: "Sheet1",
      row_number: 2,
      status: "imported",
      reasons: [],
      notes: ['state: "TN" read as "Tamil Nadu"'],
      source: { Supplier: "Acme Corp", State: "TN", FormulaCheck: "=1+1" },
    },
    {
      id: 2,
      batch_id: batch.id,
      sheet_name: "Sheet1",
      row_number: 3,
      status: "not_imported",
      reasons: ['gstin: is required. Found "".'],
      notes: [],
      source: {
        Supplier: '=HYPERLINK("http://evil")',
        State: "Kerala",
        FormulaCheck: null,
      },
    },
  ];

  const buffer = exportImportReportXlsx(batch, results);
  const wb = XLSX.read(buffer, { type: "buffer" });

  assert.deepEqual(wb.SheetNames, ["Results", "Import Info"]);
  const ws = wb.Sheets["Results"];
  const rows = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1 });
  assert.deepEqual(rows[0], [
    "sheet",
    "row_number",
    "status",
    "reasons",
    "notes",
    "Supplier",
    "State",
    "FormulaCheck",
  ]);
  assert.deepEqual(rows[1], [
    "Sheet1",
    "2",
    "imported",
    "",
    'state: "TN" read as "Tamil Nadu"',
    "Acme Corp",
    "TN",
    "=1+1",
  ]);
  assert.deepEqual(rows[2], [
    "Sheet1",
    "3",
    "not_imported",
    'gstin: is required. Found "".',
    "",
    '=HYPERLINK("http://evil")',
    "Kerala",
    "",
  ]);

  // Verify formula-looking cells are stored strictly as strings with no formula AST
  assert.equal(ws["H2"].t, "s");
  assert.equal(ws["H2"].f, undefined);
  assert.equal(ws["F3"].t, "s");
  assert.equal(ws["F3"].f, undefined);

  const infoRows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets["Import Info"], {
    header: 1,
  });
  assert.ok(
    infoRows.some(
      (r) => r[0] === "ai_notice" && r[1] === "Columns were matched without AI",
    ),
  );
});
