import type { TemplateColumnKey } from "../../config/template";
import type { MappingSource } from "../repositories/types";

export interface MappedColumn {
  readonly sourceIndex: number;
  readonly target: TemplateColumnKey | "ignore";
  readonly confidence: number;
}

export interface ColumnMappingResult {
  readonly headerRowNumber: number;
  readonly columns: readonly MappedColumn[];
  readonly mappingSource: MappingSource;
  readonly model: string | null;
  readonly fallbackNotice: string | null;
}
