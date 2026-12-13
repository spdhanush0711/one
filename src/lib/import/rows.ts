import { cleanText } from "./text";

export type RowKind = "data" | "blank" | "repeated_header" | "totals";

const TOTAL_LABEL =
  /^(grand |sub[ -]?)?totals?( (suppliers|records|count|rows))?\s*[:\-]?\s*\d*$/i;

/**
 * Decide whether a row below the header is data at all (FR-18).
 * Keeps supplier names like "Total Solutions Pvt Ltd" as data rows.
 */
export function classifyRow(row: unknown[], header: unknown[]): RowKind {
  const cells = row.map(cleanText);
  const filled = cells.filter(Boolean);
  if (filled.length === 0) return "blank";

  const head = header.map((h) => cleanText(h).toLowerCase());
  const same = cells.filter(
    (c, i) => c !== "" && c.toLowerCase() === head[i],
  ).length;
  if (same >= 2 && same / filled.length >= 0.6) return "repeated_header";

  // Few filled cells, so a real supplier such as "Total Solutions" is not skipped.
  if (filled.length <= 3 && filled.some((c) => TOTAL_LABEL.test(c))) {
    return "totals";
  }
  return "data";
}

const HEADER_HINT_TOKENS = new Set([
  "supplier",
  "supplier_name",
  "vendor",
  "party",
  "name",
  "state",
  "location",
  "gstin",
  "gst",
  "pan",
  "mobile",
  "phone",
  "contact",
  "contact_mobile",
  "email",
  "mail",
  "credit",
  "credit_days",
  "payment",
  "terms",
  "registered",
  "registered_on",
  "regd",
  "onboarded",
  "registration",
]);

/**
 * Deterministically locate the most likely header row index (0-based) within the
 * first `maxScanRows` rows. Returns -1 when no header-like row is found.
 */
export function findHeaderRowIndex(
  rows: readonly unknown[][],
  maxScanRows = 30,
): number {
  const limit = Math.min(rows.length, maxScanRows);
  let bestIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < limit; i++) {
    const texts = rows[i].map(cleanText).filter(Boolean);
    if (texts.length < 3) continue;

    // Numeric-heavy rows are data rows, not column headers.
    const textCells = texts.filter((t) => !/^\d+(\.\d+)?$/.test(t));
    if (textCells.length < 3) continue;

    let score = 0;
    for (const cell of textCells) {
      const words = cell.toLowerCase().split(/[\s_.*:/()[\]-]+/).filter(Boolean);
      if (words.some((w) => HEADER_HINT_TOKENS.has(w))) {
        score += 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestScore >= 4 ? bestIdx : -1;
}
