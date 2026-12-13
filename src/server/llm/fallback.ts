import {
  TEMPLATE_COLUMNS,
  type TemplateColumnKey,
} from "../../config/template";
import { cleanText } from "../../lib/import/text";
import { FALLBACK_DISCLOSURE } from "./client";
import type { ColumnMappingResult, MappedColumn } from "./types";

export interface HeaderScanRow {
  readonly rowNumber: number;
  readonly rawValues: readonly unknown[];
}

const HEADER_SYNONYMS: Readonly<Record<TemplateColumnKey, readonly string[]>> = {
  supplier_name: [
    "supplier_name",
    "supplier name",
    "supplier",
    "vendor_name",
    "vendor name",
    "vendor",
    "party_name",
    "party name",
    "party",
    "company_name",
    "company name",
    "name",
  ],
  state: [
    "state",
    "state_name",
    "state name",
    "location_state",
    "location state",
    "gst_state",
    "gst state",
    "registration_state",
  ],
  gstin: [
    "gstin",
    "gstin uin",
    "gst_no",
    "gst no",
    "gst_number",
    "gst number",
    "gstin_no",
    "gst",
  ],
  pan: ["pan", "pan_no", "pan no", "pan_number", "pan number", "pan card", "pan card number"],
  contact_mobile: [
    "contact_mobile",
    "contact mobile",
    "mobile",
    "mobile_no",
    "mobile number",
    "phone",
    "phone_number",
    "contact",
    "contact_no",
  ],
  email: [
    "email",
    "email_id",
    "email id",
    "mail_id",
    "mail id",
    "accounts_email",
    "accounts email",
    "official_email",
    "official email",
    "e_mail",
  ],
  credit_days: [
    "credit_days",
    "credit days",
    "credit_period",
    "credit period",
    "credit",
    "payment_terms",
    "payment terms",
    "terms",
  ],
  registered_on: [
    "registered_on",
    "registered on",
    "regd_on",
    "regd on",
    "registration_date",
    "registration date",
    "onboarded_on",
    "onboarded on",
    "reg_date",
  ],
};

function normalizeHeader(cell: unknown): string {
  return cleanText(cell)
    .toLowerCase()
    .replace(/\s*\([^)]*\)|\s*\[[^\]]*\]/g, " ")
    .replace(/[._/*:#-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SYNONYM_LOOKUP = new Map<string, TemplateColumnKey>();
for (const col of TEMPLATE_COLUMNS) {
  for (const alias of HEADER_SYNONYMS[col.key]) {
    SYNONYM_LOOKUP.set(normalizeHeader(alias), col.key);
  }
}

export class FallbackMappingError extends Error {
  constructor(message: string) {
    super(message);
  }
}

/**
 * Deterministic header matcher built from template headers and known synonyms.
 * Scans up to the first 30 rows, rejects ambiguous duplicate targets, and
 * ensures a recognisable header row was found.
 */
export function fallbackMapColumns(
  rows: readonly HeaderScanRow[],
  maxScanRows = 30,
): ColumnMappingResult {
  const limit = Math.min(rows.length, maxScanRows);
  let bestIdx = -1;
  let bestMatchCount = 0;

  for (let r = 0; r < limit; r++) {
    let matches = 0;
    const seen = new Set<TemplateColumnKey>();
    for (const cell of rows[r].rawValues) {
      const target = SYNONYM_LOOKUP.get(normalizeHeader(cell));
      if (target && !seen.has(target)) {
        seen.add(target);
        matches += 1;
      }
    }
    if (matches > bestMatchCount) {
      bestMatchCount = matches;
      bestIdx = r;
    }
  }

  if (bestIdx === -1 || bestMatchCount < 2) {
    throw new FallbackMappingError(
      "Could not recognise a supplier header row in the first 30 rows",
    );
  }

  const headerRow = rows[bestIdx];
  const assignedTargets = new Set<TemplateColumnKey>();
  const columns: MappedColumn[] = [];

  for (let i = 0; i < headerRow.rawValues.length; i++) {
    const rawText = cleanText(headerRow.rawValues[i]);
    if (!rawText) continue;
    const target = SYNONYM_LOOKUP.get(normalizeHeader(rawText));
    if (!target) {
      columns.push({ sourceIndex: i, target: "ignore", confidence: 0.5 });
      continue;
    }
    if (assignedTargets.has(target)) {
      throw new FallbackMappingError(
        `Ambiguous headers: multiple columns matched "${target}"`,
      );
    }
    assignedTargets.add(target);
    columns.push({ sourceIndex: i, target, confidence: 0.9 });
  }

  return {
    headerRowNumber: headerRow.rowNumber,
    columns,
    mappingSource: "fallback",
    model: null,
    fallbackNotice: FALLBACK_DISCLOSURE,
  };
}
