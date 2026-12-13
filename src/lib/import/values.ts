import { PLACEHOLDER_VALUES } from "../../config/template";
import { cleanText } from "./text";

const PLACEHOLDER_SET = new Set<string>(PLACEHOLDER_VALUES);
const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Check whether a cell is blank or a template placeholder (FR-19):
 * NA, N/A, -, nil, none (case-insensitive).
 */
export function isBlankOrPlaceholder(raw: unknown): boolean {
  const text = cleanText(raw);
  if (text === "") return true;
  return PLACEHOLDER_SET.has(text.toLowerCase());
}

/** Return cleaned text, or null when blank/placeholder (FR-19). */
export function nullIfBlank(raw: unknown): string | null {
  if (isBlankOrPlaceholder(raw)) return null;
  return cleanText(raw);
}

/**
 * Parse credit_days (FR-09): whole number 0..180.
 * "30 days" / "Net 30" -> 30; "Immediate" / "advance" / "cash" -> 0.
 * Returns null when unclear or out of range; never guesses.
 */
export function parsePaymentDays(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw < 0 || raw > 180) return null;
    return raw;
  }
  const text = cleanText(raw).toLowerCase().replace(/\.$/, "");
  if (text === "") return null;
  if (
    /^(immediate|immediately|due on receipt|on receipt|advance|cash)$/.test(
      text,
    )
  ) {
    return 0;
  }
  const match = text.match(/^(?:net\s*-?\s*)?(\d{1,3})(?:\s*days?)?$/);
  if (!match) return null;
  const days = Number(match[1]);
  return days >= 0 && days <= 180 ? days : null;
}

/** Today's date in India (IST) as YYYY-MM-DD (FR-20). */
export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function isoIfReal(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  const real =
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d;
  return real ? date.toISOString().slice(0, 10) : null;
}

/**
 * Parse registered_on (FR-10, FR-20):
 * Accepts Excel serial (1900 or 1904 mode), ISO YYYY-MM-DD, or Indian day-first text.
 */
export function parseDate(
  raw: unknown,
  options?: { date1904?: boolean },
): string | null {
  if (typeof raw === "number") {
    const adjusted = options?.date1904 ? raw + 1462 : raw;
    if (!Number.isFinite(adjusted) || adjusted < 61 || adjusted > 2958465) {
      return null;
    }
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(adjusted) * 86_400_000)
      .toISOString()
      .slice(0, 10);
  }
  const text = cleanText(raw).toLowerCase();
  if (!text) return null;
  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return isoIfReal(+m[1], +m[2], +m[3]);
  m = text.match(/^(\d{1,2})[-/. ](\d{1,2}|[a-z]{3,9})[-/. ](\d{4})$/);
  if (!m) return null;
  const month = /^\d+$/.test(m[2])
    ? +m[2]
    : MONTHS.indexOf(m[2].slice(0, 3)) + 1;
  return isoIfReal(+m[3], month, +m[1]);
}

/**
 * Normalise Indian mobile number to +91XXXXXXXXXX (FR-07).
 * Accepts 10 digits starting 6-9, with optional +91, 91 (12 digits), or 0 (11 digits).
 */
export function parseIndianMobile(raw: unknown): string | null {
  const text = cleanText(raw);
  if (!text) return null;
  if (!/^[+\d\s().-]+$/.test(text)) return null;

  const digits = text.replace(/\D/g, "");
  let national = "";
  if (digits.length === 10) {
    national = digits;
  } else if (digits.length === 11 && digits.startsWith("0")) {
    national = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    national = digits.slice(2);
  } else {
    return null;
  }

  return /^[6-9]\d{9}$/.test(national) ? `+91${national}` : null;
}

/** Validate and lowercase an email address (FR-08). */
export function parseEmail(raw: unknown): string | null {
  const text = cleanText(raw).toLowerCase();
  if (!text) return null;
  return EMAIL_PATTERN.test(text) ? text : null;
}
