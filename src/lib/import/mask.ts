import { cleanText } from "./text";

/** Keep a value's shape but hide its contents before showing samples to the LLM. */
export function maskSample(value: unknown): string {
  const text = cleanText(value);
  const sensitive =
    /\d{6,}/.test(text) ||
    /@/.test(text) ||
    /[A-Za-z]{5}\d{4}[A-Za-z]/.test(text.replace(/\s/g, ""));
  return sensitive
    ? text.replace(/[A-Za-z]/g, "A").replace(/\d/g, "9")
    : text;
}
