/** Turn any cell value into clean single-line text. Never changes letters or digits. */
export function cleanText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** For identifiers (GSTIN, PAN): drop separators and uppercase. No character is guessed. */
export function compactId(value: unknown): string {
  return cleanText(value).replace(/[\s\-./]/g, "").toUpperCase();
}
