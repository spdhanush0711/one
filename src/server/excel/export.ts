import * as XLSX from "xlsx";
import { FALLBACK_DISCLOSURE } from "../llm/client";
import type {
  ImportBatchRow,
  ImportRowResultRow,
} from "../repositories/types";

/** Build a SheetJS worksheet where every cell is strictly type "s" (string), never a formula. */
function buildStringSheet(rows: readonly string[][]): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  let maxCol = 0;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (row.length > maxCol) maxCol = row.length;
    for (let c = 0; c < row.length; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      ws[addr] = { t: "s", v: row[c] ?? "" };
    }
  }

  if (rows.length > 0 && maxCol > 0) {
    ws["!ref"] = XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: rows.length - 1, c: maxCol - 1 },
    });
  }

  return ws;
}

function collectSourceHeaders(results: readonly ImportRowResultRow[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const row of results) {
    for (const key of Object.keys(row.source ?? {})) {
      if (!seen.has(key)) {
        seen.add(key);
        ordered.push(key);
      }
    }
  }
  return ordered;
}

/**
 * Export row-by-row import results as an .xlsx buffer (spec §7, §10.3, §12).
 * Columns: sheet, row number, status, reasons, notes, then original source cells.
 */
export function exportImportReportXlsx(
  batch: ImportBatchRow,
  results: readonly ImportRowResultRow[],
): Buffer {
  const sourceHeaders = collectSourceHeaders(results);
  const resultRows: string[][] = [
    ["sheet", "row_number", "status", "reasons", "notes", ...sourceHeaders],
  ];

  let imported = 0;
  let notImported = 0;
  let skipped = 0;

  for (const r of results) {
    if (r.status === "imported") imported += 1;
    else if (r.status === "not_imported") notImported += 1;
    else skipped += 1;

    const src = r.source ?? {};
    resultRows.push([
      String(r.sheet_name),
      String(r.row_number),
      String(r.status),
      r.reasons.join("; "),
      r.notes.join("; "),
      ...sourceHeaders.map((h) => {
        const val = src[h];
        return val === null || val === undefined ? "" : String(val);
      }),
    ]);
  }

  const infoRows: string[][] = [
    ["field", "value"],
    ["file_name", batch.file_name],
    ["upload_date_ist", batch.upload_date_ist],
    ["mapping_source", batch.mapping_source],
    [
      "ai_notice",
      batch.mapping_source === "fallback" ? FALLBACK_DISCLOSURE : "Matched with AI",
    ],
    ["imported", String(imported)],
    ["not_imported", String(notImported)],
    ["skipped", String(skipped)],
    ["total_rows", String(results.length)],
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildStringSheet(resultRows), "Results");
  XLSX.utils.book_append_sheet(wb, buildStringSheet(infoRows), "Import Info");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
