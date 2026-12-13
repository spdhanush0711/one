import { compactId } from "./text";
import type { SupplierRecord } from "../../server/repositories/types";

export interface ValidatedDataRow {
  readonly sheet: string;
  readonly rowNumber: number;
  readonly status: "imported" | "not_imported";
  readonly reasons: string[];
  readonly notes: string[];
  readonly dedupeKey: string | null;
  readonly record: SupplierRecord | null;
  readonly rawGstin: string;
}

/** Build the unique supplier identity key from normalised GSTIN (FR-14). */
export function buildDedupeKey(normalisedGstin: string): string {
  return compactId(normalisedGstin);
}

/**
 * Enforce in-file duplicate detection (FR-14, spec §8 step 7):
 * Only a valid row claims a duplicate key; a later row with the same
 * normalised GSTIN becomes not_imported with the first row's location.
 */
export function applyInFileDeduplication(
  rows: readonly ValidatedDataRow[],
): ValidatedDataRow[] {
  const seen = new Map<string, { sheet: string; rowNumber: number }>();

  return rows.map((row) => {
    if (row.status !== "imported" || !row.dedupeKey) {
      return row;
    }

    const first = seen.get(row.dedupeKey);
    if (!first) {
      seen.set(row.dedupeKey, { sheet: row.sheet, rowNumber: row.rowNumber });
      return row;
    }

    const location =
      first.sheet === row.sheet
        ? `row ${first.rowNumber}`
        : `row ${first.rowNumber} on sheet "${first.sheet}"`;

    return {
      ...row,
      status: "not_imported",
      dedupeKey: null,
      record: null,
      reasons: [
        ...row.reasons,
        `gstin: duplicate of ${location}. Found "${row.rawGstin}".`,
      ],
    };
  });
}
