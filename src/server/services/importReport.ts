import { FALLBACK_DISCLOSURE } from "../llm/client";
import type { IgnoredSheet } from "../excel/read";
import type {
  ImportBatchRow,
  ImportRowResultRow,
  MappingSource,
  RowStatus,
} from "../repositories/types";

export interface ImportSummary {
  readonly imported: number;
  readonly notImported: number;
  readonly skipped: number;
  readonly totalRows: number;
}

export interface ImportReportRow {
  readonly sheet: string;
  readonly rowNumber: number;
  readonly status: RowStatus;
  readonly reasons: readonly string[];
  readonly notes: readonly string[];
  readonly source: Record<string, unknown>;
}

export interface ImportReportBatch {
  readonly id: string;
  readonly fileName: string;
  readonly mappingSource: MappingSource;
  readonly fallbackNotice: string | null;
  readonly uploadDateIst: string;
  readonly createdAt: string;
}

export interface ImportReport {
  readonly batch: ImportReportBatch;
  readonly summary: ImportSummary;
  readonly rows: readonly ImportReportRow[];
  readonly ignoredSheets?: readonly IgnoredSheet[];
}

/** Build the API/UI report strictly from persisted DB batch and row results. */
export function buildImportReport(
  batch: ImportBatchRow,
  results: readonly ImportRowResultRow[],
  ignoredSheets?: readonly IgnoredSheet[],
): ImportReport {
  let imported = 0;
  let notImported = 0;
  let skipped = 0;

  const rows: ImportReportRow[] = results.map((r) => {
    if (r.status === "imported") imported += 1;
    else if (r.status === "not_imported") notImported += 1;
    else skipped += 1;

    return {
      sheet: r.sheet_name,
      rowNumber: r.row_number,
      status: r.status,
      reasons: r.reasons,
      notes: r.notes,
      source: r.source,
    };
  });

  return {
    batch: {
      id: batch.id,
      fileName: batch.file_name,
      mappingSource: batch.mapping_source,
      fallbackNotice:
        batch.mapping_source === "fallback" ? FALLBACK_DISCLOSURE : null,
      uploadDateIst: batch.upload_date_ist,
      createdAt: batch.created_at,
    },
    summary: {
      imported,
      notImported,
      skipped,
      totalRows: rows.length,
    },
    rows,
    ...(ignoredSheets && ignoredSheets.length > 0 ? { ignoredSheets } : {}),
  };
}
