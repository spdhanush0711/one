import { createHash } from "node:crypto";
import {
  TEMPLATE_COLUMNS,
  type TemplateColumnKey,
} from "../../config/template";
import {
  applyInFileDeduplication,
  type ValidatedDataRow,
} from "../../lib/import/dedupe";
import { classifyRow } from "../../lib/import/rows";
import {
  validateSupplierRow,
  type CellInput,
} from "../../lib/import/rules";
import { resolveStateDeterministic } from "../../lib/import/states";
import { cleanText } from "../../lib/import/text";
import { nullIfBlank, todayIST } from "../../lib/import/values";
import { HttpError } from "../auth/http";
import { readWorkbook, type IgnoredSheet, type ParsedSheet } from "../excel/read";
import { resolveUnknownStatesWithLlm } from "../llm/categories";
import type { LlmClient } from "../llm/client";
import { FallbackMappingError } from "../llm/fallback";
import {
  resolveSheetColumnMapping,
  type MappingCacheStore,
} from "../llm/mapping";
import type { ColumnMappingResult } from "../llm/types";
import type {
  CommitImportBatchInput,
  CommitImportRowInput,
  ImportBatchRow,
  ImportRowResultRow,
  MappingSource,
} from "../repositories/types";
import { buildImportReport, type ImportReport } from "./importReport";

export interface ImportPersistence {
  readonly cache?: MappingCacheStore;
  commit(
    batch: CommitImportBatchInput,
    rows: readonly CommitImportRowInput[],
  ): Promise<string>;
  getBatch(batchId: string): Promise<ImportBatchRow | null>;
  getResults(batchId: string): Promise<ImportRowResultRow[]>;
}

interface PreparedSheet {
  readonly sheet: ParsedSheet;
  readonly mapping: ColumnMappingResult;
  readonly headerPos: number;
  readonly headerLabels: readonly string[];
  readonly colByTarget: ReadonlyMap<TemplateColumnKey, number>;
  readonly missingRequired: readonly TemplateColumnKey[];
  readonly ignoredColumnNames: readonly string[];
}

interface IndexedRowPlan {
  readonly kind: "skipped" | "data";
  readonly sheetName: string;
  readonly rowNumber: number;
  readonly reasons: string[];
  readonly notes: string[];
  readonly source: Record<string, unknown>;
  readonly values?: Partial<Record<TemplateColumnKey, CellInput>>;
  readonly missingRequired?: readonly TemplateColumnKey[];
}

const REQUIRED_KEYS = TEMPLATE_COLUMNS.filter((c) => c.required).map(
  (c) => c.key,
);

function buildSourceSnapshot(
  rawValues: readonly unknown[],
  headerLabels: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < rawValues.length; i++) {
    const key = headerLabels[i] || `Column ${i + 1}`;
    out[key] = rawValues[i] ?? null;
  }
  return out;
}

function combineMappingSource(sources: readonly MappingSource[]): MappingSource {
  if (sources.includes("fallback")) return "fallback";
  if (sources.includes("llm")) return "llm";
  return "cache";
}

function prepareSheet(
  sheet: ParsedSheet,
  mapping: ColumnMappingResult,
): PreparedSheet {
  const headerPos = sheet.rows.findIndex(
    (r) => r.rowNumber === mapping.headerRowNumber,
  );
  if (headerPos === -1) {
    throw new HttpError(
      422,
      "HEADER_NOT_FOUND",
      `Header row ${mapping.headerRowNumber} was not found in sheet "${sheet.name}"`,
    );
  }

  const headerRow = sheet.rows[headerPos];
  const headerLabels = headerRow.rawValues.map((v, i) => {
    const cleaned = cleanText(v);
    return cleaned || `Column ${i + 1}`;
  });

  const colByTarget = new Map<TemplateColumnKey, number>();
  const ignoredColumnNames: string[] = [];

  for (const col of mapping.columns) {
    if (col.target === "ignore") {
      const label = cleanText(headerRow.rawValues[col.sourceIndex]);
      if (label) ignoredColumnNames.push(label);
    } else {
      colByTarget.set(col.target, col.sourceIndex);
    }
  }

  const missingRequired = REQUIRED_KEYS.filter((key) => !colByTarget.has(key));

  return {
    sheet,
    mapping,
    headerPos,
    headerLabels,
    colByTarget,
    missingRequired,
    ignoredColumnNames,
  };
}

/**
 * Full end-to-end supplier workbook import pipeline (spec §8 steps 1–9).
 */
export async function importSupplierWorkbook(options: {
  buffer: Uint8Array;
  fileName: string;
  uploadedBy: string;
  apiKey: string;
  model: string;
  llmClient: LlmClient;
  persistence: ImportPersistence;
  uploadDateIst?: string;
}): Promise<ImportReport> {
  const uploadedBy = options.uploadedBy.trim().toLowerCase();
  if (!uploadedBy) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication required");
  }
  const fileSha256 = createHash("sha256").update(options.buffer).digest("hex");
  const uploadDateIst = options.uploadDateIst ?? todayIST();

  // Step 1: Read workbook in memory
  const workbook = readWorkbook(options.buffer, options.fileName);
  const ignoredSheets: IgnoredSheet[] = [...workbook.ignoredSheets];
  const preparedSheets: PreparedSheet[] = [];

  // Step 2: Locate header and map columns per visible sheet
  for (const sheet of workbook.sheets) {
    try {
      const mapping = await resolveSheetColumnMapping({
        rows: sheet.rows,
        apiKey: options.apiKey,
        model: options.model,
        client: options.llmClient,
        cache: options.persistence.cache,
      });
      preparedSheets.push(prepareSheet(sheet, mapping));
    } catch (err) {
      if (err instanceof FallbackMappingError) {
        if (/Ambiguous headers/i.test(err.message)) {
          throw new HttpError(422, "AMBIGUOUS_HEADERS", err.message);
        }
        ignoredSheets.push({ name: sheet.name, reason: err.message });
        continue;
      }
      throw err;
    }
  }

  if (preparedSheets.length === 0) {
    throw new HttpError(
      422,
      "NO_RECOGNISABLE_HEADER",
      "No visible sheet had a recognisable supplier header row",
    );
  }

  // Step 3 & 4: Classify rows and collect distinct unresolved states
  const rowPlans: IndexedRowPlan[] = [];
  const unresolvedStateSet = new Set<string>();

  for (const ps of preparedSheets) {
    const headerRaw = [...ps.sheet.rows[ps.headerPos].rawValues];
    let attachedExtraColNote = false;

    for (let idx = 0; idx < ps.sheet.rows.length; idx++) {
      const row = ps.sheet.rows[idx];
      const source = buildSourceSnapshot(row.rawValues, ps.headerLabels);

      if (idx < ps.headerPos) {
        rowPlans.push({
          kind: "skipped",
          sheetName: ps.sheet.name,
          rowNumber: row.rowNumber,
          reasons: ["Row above header"],
          notes: [],
          source,
        });
        continue;
      }

      if (idx === ps.headerPos) continue;

      const rowKind = classifyRow([...row.rawValues], headerRaw);
      if (rowKind !== "data") {
        const reason =
          rowKind === "blank"
            ? "Blank row"
            : rowKind === "repeated_header"
              ? "Repeated header row"
              : "Totals / subtotal row";
        rowPlans.push({
          kind: "skipped",
          sheetName: ps.sheet.name,
          rowNumber: row.rowNumber,
          reasons: [reason],
          notes: [],
          source,
        });
        continue;
      }

      const values: Partial<Record<TemplateColumnKey, CellInput>> = {};
      for (const [targetKey, sourceIdx] of ps.colByTarget.entries()) {
        values[targetKey] = row.cells[sourceIdx];
      }

      const stateCell = values.state;
      const cleanedState = nullIfBlank(stateCell?.raw);
      if (cleanedState && !resolveStateDeterministic(cleanedState)) {
        unresolvedStateSet.add(cleanedState);
      }

      const notes: string[] = [];
      if (!attachedExtraColNote && ps.ignoredColumnNames.length > 0) {
        notes.push(
          `Ignored extra column(s): ${ps.ignoredColumnNames.join(", ")}`,
        );
        attachedExtraColNote = true;
      }

      rowPlans.push({
        kind: "data",
        sheetName: ps.sheet.name,
        rowNumber: row.rowNumber,
        reasons: [],
        notes,
        source,
        values,
        missingRequired: ps.missingRequired,
      });
    }
  }

  // Step 5: Resolve leftover distinct states in at most one batched LLM call
  const mappingSource = combineMappingSource(
    preparedSheets.map((p) => p.mapping.mappingSource),
  );
  const resolvedStates =
    mappingSource === "fallback"
      ? new Map<string, string | null>()
      : await resolveUnknownStatesWithLlm({
          distinctValues: Array.from(unresolvedStateSet),
          apiKey: options.apiKey,
          model: options.model,
          client: options.llmClient,
        });

  // Step 6: Validate every data row
  const validatedData: ValidatedDataRow[] = [];
  const dataPositionByPlanIdx = new Map<number, number>();

  rowPlans.forEach((plan, planIdx) => {
    if (plan.kind !== "data") return;
    const res = validateSupplierRow({
      sheet: plan.sheetName,
      rowNumber: plan.rowNumber,
      values: plan.values ?? {},
      missingRequiredColumns: plan.missingRequired ?? [],
      resolvedStates,
      uploadDateIst,
      date1904: workbook.date1904,
    });
    dataPositionByPlanIdx.set(planIdx, validatedData.length);
    validatedData.push({
      ...res,
      notes: [...plan.notes, ...res.notes],
    });
  });

  // Step 7: In-file deduplication across valid rows
  const dedupedData = applyInFileDeduplication(validatedData);

  // Step 8: Build atomic commit payload preserving Excel sheet/row order
  const commitRows: CommitImportRowInput[] = rowPlans.map((plan, planIdx) => {
    if (plan.kind === "skipped") {
      return {
        sheet_name: plan.sheetName,
        row_number: plan.rowNumber,
        status: "skipped",
        reasons: plan.reasons,
        notes: plan.notes,
        source: plan.source,
        dedupe_key: null,
        record: null,
      };
    }

    const rowResult = dedupedData[dataPositionByPlanIdx.get(planIdx)!];
    return {
      sheet_name: plan.sheetName,
      row_number: plan.rowNumber,
      status: rowResult.status,
      reasons: rowResult.reasons,
      notes: rowResult.notes,
      source: plan.source,
      dedupe_key: rowResult.dedupeKey,
      record: rowResult.record,
    };
  });

  const modelUsed =
    preparedSheets.find((p) => p.mapping.model !== null)?.mapping.model ?? null;

  const batchId = await options.persistence.commit(
    {
      file_name: options.fileName,
      file_sha256: fileSha256,
      uploaded_by: uploadedBy,
      upload_date_ist: uploadDateIst,
      mapping_source: mappingSource,
      model: modelUsed,
    },
    commitRows,
  );

  // Step 9: Report what the database actually stored
  const [storedBatch, storedResults] = await Promise.all([
    options.persistence.getBatch(batchId),
    options.persistence.getResults(batchId),
  ]);

  if (!storedBatch) {
    throw new HttpError(500, "BATCH_NOT_FOUND", "Committed batch could not be loaded");
  }

  return buildImportReport(storedBatch, storedResults, ignoredSheets);
}
