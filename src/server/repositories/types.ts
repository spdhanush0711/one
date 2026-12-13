export type MappingSource = "llm" | "cache" | "fallback";

export type RowStatus = "imported" | "not_imported" | "skipped";

export interface SupplierRecord {
  readonly supplier_name: string;
  readonly state: string;
  readonly gstin: string;
  readonly pan: string | null;
  readonly contact_mobile: string | null;
  readonly email: string | null;
  readonly credit_days: number | null;
  readonly registered_on: string | null;
}

export interface SupplierRow extends SupplierRecord {
  readonly id: string;
  readonly dedupe_key: string;
  readonly batch_id: string;
  readonly uploaded_by: string;
  readonly created_at: string;
}

export interface ImportBatchRow {
  readonly id: string;
  readonly file_name: string;
  readonly file_sha256: string;
  readonly uploaded_by: string;
  readonly upload_date_ist: string;
  readonly mapping_source: MappingSource;
  readonly model: string | null;
  readonly created_at: string;
}

export interface ImportRowResultRow {
  readonly id: number;
  readonly batch_id: string;
  readonly sheet_name: string;
  readonly row_number: number;
  readonly status: RowStatus;
  readonly reasons: readonly string[];
  readonly notes: readonly string[];
  readonly source: Record<string, unknown>;
}

export interface CommitImportBatchInput {
  readonly file_name: string;
  readonly file_sha256: string;
  readonly uploaded_by: string;
  readonly upload_date_ist: string;
  readonly mapping_source: MappingSource;
  readonly model: string | null;
}

export interface CommitImportRowInput {
  readonly sheet_name: string;
  readonly row_number: number;
  readonly status: RowStatus;
  readonly reasons: readonly string[];
  readonly notes: readonly string[];
  readonly source: Record<string, unknown>;
  readonly dedupe_key: string | null;
  readonly record: SupplierRecord | null;
}

export interface CachedMappingRow {
  readonly signature: string;
  readonly mapping: Record<string, unknown>;
  readonly model: string;
  readonly created_at: string;
}
