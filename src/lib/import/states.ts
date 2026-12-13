import { ALLOWED_STATES } from "../../config/template";
import { cleanText } from "./text";

const EXACT_BY_LOWER = new Map<string, string>(
  ALLOWED_STATES.map((s) => [s.name.toLowerCase(), s.name]),
);

const STATE_ALIASES = new Map<string, string>([
  ["tn", "Tamil Nadu"],
  ["tamilnadu", "Tamil Nadu"],
  ["ka", "Karnataka"],
  ["kar", "Karnataka"],
  ["kl", "Kerala"],
  ["ker", "Kerala"],
  ["mh", "Maharashtra"],
  ["mah", "Maharashtra"],
  ["tg", "Telangana"],
  ["ts", "Telangana"],
  ["ap", "Andhra Pradesh"],
  ["andhra", "Andhra Pradesh"],
  ["andhrapradesh", "Andhra Pradesh"],
  ["dl", "Delhi"],
  ["newdelhi", "Delhi"],
  ["nctofdelhi", "Delhi"],
  ["delhinct", "Delhi"],
  ["gj", "Gujarat"],
  ["guj", "Gujarat"],
  ["gujrat", "Gujarat"],
]);

function aliasKey(input: string): string {
  return input.toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * Deterministically resolve exact, case-insensitive, or known alias state names
 * to the Allowed state sheet (FR-03). Returns null for unknown/ambiguous strings
 * so Phase 6 can batch leftovers to the LLM.
 */
export function resolveStateDeterministic(raw: string): string | null {
  const cleaned = cleanText(raw);
  if (!cleaned) return null;

  const exact = EXACT_BY_LOWER.get(cleaned.toLowerCase());
  if (exact) return exact;

  return STATE_ALIASES.get(aliasKey(cleaned)) ?? null;
}
