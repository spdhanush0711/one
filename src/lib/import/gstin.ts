import { compactId } from "./text";

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Check character for the first 14 characters of a GSTIN (mod-36 scheme). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/**
 * Inspect GSTIN format (FR-05).
 * Field rules R4 specifies format-only validation (no mod-36 checksum failure).
 */
export function inspectGstin(raw: unknown) {
  const gstin = compactId(raw);
  const formatOk = GSTIN_PATTERN.test(gstin);
  return {
    gstin,
    formatOk,
    checksumOk: formatOk && gstinCheckChar(gstin.slice(0, 14)) === gstin[14],
    stateCode: formatOk ? gstin.slice(0, 2) : null,
    pan: formatOk ? gstin.slice(2, 12) : null,
  };
}

/** Normalise and validate PAN format (FR-06). */
export function inspectPan(raw: unknown) {
  const pan = compactId(raw);
  return {
    pan,
    formatOk: PAN_PATTERN.test(pan),
  };
}
