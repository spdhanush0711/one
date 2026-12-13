import * as XLSX from "xlsx";

export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_WORKBOOK_ROWS = 5000;
export const MAX_HEADER_SCAN_ROWS = 30;

export type ExcelErrorCode =
  | "INVALID_EXTENSION"
  | "FILE_TOO_LARGE"
  | "INVALID_SIGNATURE"
  | "TOO_MANY_ROWS"
  | "PARSE_FAILED"
  | "NO_READABLE_SHEETS";

export class ExcelReadError extends Error {
  readonly code: ExcelErrorCode;
  readonly httpStatus: number;

  constructor(code: ExcelErrorCode, message: string, httpStatus = 422) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface CellSnapshot {
  readonly raw: unknown;
  readonly formatted: string | null;
  readonly type: string | null;
  readonly precisionLost: boolean;
}

export interface SheetRow {
  /** 1-based Excel row number so users can locate the row in Excel. */
  readonly rowNumber: number;
  readonly cells: readonly CellSnapshot[];
  readonly rawValues: readonly unknown[];
}

export interface ParsedSheet {
  readonly name: string;
  readonly rows: readonly SheetRow[];
}

export interface IgnoredSheet {
  readonly name: string;
  readonly reason: string;
}

export interface ParsedWorkbook {
  readonly fileName: string;
  readonly date1904: boolean;
  readonly sheets: readonly ParsedSheet[];
  readonly ignoredSheets: readonly IgnoredSheet[];
}

function hasPrecisionLoss(cell: XLSX.CellObject): boolean {
  if (cell.t !== "n" || typeof cell.v !== "number" || !Number.isFinite(cell.v)) {
    return false;
  }
  const abs = Math.abs(cell.v);
  return abs >= 1e15;
}

function readCell(cell: XLSX.CellObject | undefined): CellSnapshot {
  if (!cell || cell.t === "z" || cell.v === undefined || cell.v === null) {
    return { raw: null, formatted: null, type: null, precisionLost: false };
  }
  return {
    raw: cell.v,
    formatted: typeof cell.w === "string" ? cell.w : null,
    type: cell.t ?? null,
    precisionLost: hasPrecisionLoss(cell),
  };
}

function readSheetRows(sheet: XLSX.WorkSheet): SheetRow[] {
  const ref = sheet["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: SheetRow[] = [];

  for (let r = range.s.r; r <= range.e.r; r++) {
    const cells: CellSnapshot[] = [];
    const rawValues: unknown[] = [];

    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr] as XLSX.CellObject | undefined;
      const snap = readCell(cell);
      cells.push(snap);
      rawValues.push(snap.raw);
    }

    rows.push({
      rowNumber: r + 1,
      cells,
      rawValues,
    });
  }

  return rows;
}

/**
 * Parse an uploaded .xlsx buffer strictly in memory.
 * Checks extension, 4 MB cap, ZIP signature (50 4B), 1904 mode, and 5,000-row cap.
 */
export function readWorkbook(
  buffer: Uint8Array,
  fileName: string,
): ParsedWorkbook {
  if (!fileName.toLowerCase().endsWith(".xlsx")) {
    throw new ExcelReadError(
      "INVALID_EXTENSION",
      "Please save the file as .xlsx",
      415,
    );
  }

  if (buffer.byteLength > MAX_FILE_BYTES) {
    throw new ExcelReadError(
      "FILE_TOO_LARGE",
      "File exceeds the 4 MB size limit",
      413,
    );
  }

  if (buffer.byteLength < 2 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new ExcelReadError(
      "INVALID_SIGNATURE",
      "File does not appear to be a valid .xlsx workbook",
      422,
    );
  }

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buffer, {
      type: "buffer",
      cellNF: true,
      cellDates: false,
      raw: true,
    });
  } catch {
    throw new ExcelReadError(
      "PARSE_FAILED",
      "Could not parse the uploaded .xlsx file",
      422,
    );
  }

  const date1904 = Boolean(wb.Workbook?.WBProps?.date1904);
  const sheets: ParsedSheet[] = [];
  const ignoredSheets: IgnoredSheet[] = [];
  let totalRows = 0;

  wb.SheetNames.forEach((name, idx) => {
    const hidden = wb.Workbook?.Sheets?.[idx]?.Hidden ?? 0;
    if (hidden !== 0) {
      ignoredSheets.push({ name, reason: "Hidden sheet" });
      return;
    }

    const sheet = wb.Sheets[name];
    if (!sheet) {
      ignoredSheets.push({ name, reason: "Missing worksheet" });
      return;
    }

    const rows = readSheetRows(sheet);
    const hasAnyValue = rows.some((row) =>
      row.rawValues.some((v) => v !== null && String(v).trim() !== ""),
    );
    if (!hasAnyValue) {
      ignoredSheets.push({ name, reason: "Empty sheet" });
      return;
    }

    totalRows += rows.length;
    if (totalRows > MAX_WORKBOOK_ROWS) {
      throw new ExcelReadError(
        "TOO_MANY_ROWS",
        `Workbook exceeds the ${MAX_WORKBOOK_ROWS.toLocaleString("en-US")} row limit`,
        413,
      );
    }

    sheets.push({ name, rows });
  });

  if (sheets.length === 0) {
    throw new ExcelReadError(
      "NO_READABLE_SHEETS",
      "No readable sheets found in workbook",
      422,
    );
  }

  return { fileName, date1904, sheets, ignoredSheets };
}
