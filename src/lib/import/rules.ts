import {
  STATE_CODE_BY_NAME,
  type TemplateColumnKey,
} from "../../config/template";
import type { SupplierRecord } from "../../server/repositories/types";
import { buildDedupeKey, type ValidatedDataRow } from "./dedupe";
import { inspectGstin, inspectPan } from "./gstin";
import { resolveStateDeterministic } from "./states";
import { cleanText } from "./text";
import {
  nullIfBlank,
  parseDate,
  parseEmail,
  parseIndianMobile,
  parsePaymentDays,
} from "./values";

export interface CellInput {
  readonly raw: unknown;
  readonly formatted: string | null;
  readonly precisionLost: boolean;
}

export interface ValidateRowInput {
  readonly sheet: string;
  readonly rowNumber: number;
  readonly values: Partial<Record<TemplateColumnKey, CellInput>>;
  readonly missingRequiredColumns: readonly TemplateColumnKey[];
  readonly resolvedStates?: ReadonlyMap<string, string | null>;
  readonly uploadDateIst: string;
  readonly date1904: boolean;
}

function originalText(cell: CellInput | undefined): string {
  if (!cell) return "";
  if (cell.formatted !== null && typeof cell.raw === "number") {
    return cleanText(cell.formatted);
  }
  return cleanText(cell.raw);
}

function identifierValue(
  column: TemplateColumnKey,
  cell: CellInput | undefined,
  reasons: string[],
): unknown {
  if (!cell) return null;
  if (cell.precisionLost) {
    reasons.push(
      `${column}: numeric value exceeds 15 digits and lost precision. Found "${originalText(cell)}".`,
    );
    return null;
  }
  if (typeof cell.raw === "number" && cell.formatted !== null) {
    return cell.formatted;
  }
  return cell.raw;
}

/**
 * Validate and normalise one supplier data row against rules FR-01 through FR-20.
 * Collects every failing rule for the row; never saves a partly valid row (FR-17).
 */
export function validateSupplierRow(input: ValidateRowInput): ValidatedDataRow {
  const reasons: string[] = [];
  const notes: string[] = [];
  const missingSet = new Set(input.missingRequiredColumns);

  for (const col of input.missingRequiredColumns) {
    reasons.push(`Column ${col} was not found in the file.`);
  }

  // FR-01: supplier_name (required text)
  let supplierName: string | null = null;
  if (!missingSet.has("supplier_name")) {
    const cell = input.values.supplier_name;
    supplierName = nullIfBlank(cell?.raw);
    if (!supplierName) {
      reasons.push(`supplier_name: is required. Found "${originalText(cell)}".`);
    }
  }

  // FR-02 & FR-03: state (required, must be in Allowed state)
  let resolvedState: string | null = null;
  if (!missingSet.has("state")) {
    const cell = input.values.state;
    const cleaned = nullIfBlank(cell?.raw);
    if (!cleaned) {
      reasons.push(`state: is required. Found "${originalText(cell)}".`);
    } else {
      const candidate =
        resolveStateDeterministic(cleaned) ??
        input.resolvedStates?.get(cleaned) ??
        null;
      if (!candidate || !STATE_CODE_BY_NAME[candidate]) {
        reasons.push(`state: must be an allowed state. Found "${cleaned}".`);
      } else {
        resolvedState = candidate;
        if (candidate !== cleaned) {
          notes.push(`state: "${cleaned}" read as "${candidate}"`);
        }
      }
    }
  }

  // FR-04 & FR-05: gstin (required, 15-char format check only)
  const gstinCell = input.values.gstin;
  const rawGstin = originalText(gstinCell);
  let gstinInfo: ReturnType<typeof inspectGstin> | null = null;
  if (!missingSet.has("gstin")) {
    const idRaw = identifierValue("gstin", gstinCell, reasons);
    if (!gstinCell?.precisionLost) {
      const cleaned = nullIfBlank(idRaw);
      if (!cleaned) {
        reasons.push(`gstin: is required. Found "${rawGstin}".`);
      } else {
        const inspected = inspectGstin(cleaned);
        if (!inspected.formatOk) {
          reasons.push(
            `gstin: must be a valid 15-character GSTIN. Found "${rawGstin}".`,
          );
        } else {
          gstinInfo = inspected;
          if (inspected.gstin !== cleaned) {
            notes.push(`gstin: "${cleaned}" normalised to "${inspected.gstin}"`);
          }
        }
      }
    }
  }

  // FR-06: pan (optional, 10 chars)
  const panCell = input.values.pan;
  let panInfo: ReturnType<typeof inspectPan> | null = null;
  const panIdRaw = identifierValue("pan", panCell, reasons);
  if (!panCell?.precisionLost) {
    const cleaned = nullIfBlank(panIdRaw);
    if (cleaned) {
      const inspected = inspectPan(cleaned);
      if (!inspected.formatOk) {
        reasons.push(
          `pan: must be 10 characters (5 letters, 4 digits, 1 letter). Found "${originalText(panCell)}".`,
        );
      } else {
        panInfo = inspected;
        if (inspected.pan !== cleaned) {
          notes.push(`pan: "${cleaned}" normalised to "${inspected.pan}"`);
        }
      }
    }
  }

  // FR-07: contact_mobile (optional, +91XXXXXXXXXX starting 6-9)
  const mobileCell = input.values.contact_mobile;
  let contactMobile: string | null = null;
  const mobileIdRaw = identifierValue("contact_mobile", mobileCell, reasons);
  if (!mobileCell?.precisionLost) {
    const cleaned = nullIfBlank(mobileIdRaw);
    if (cleaned) {
      const parsed = parseIndianMobile(cleaned);
      if (!parsed) {
        reasons.push(
          `contact_mobile: must be a valid 10-digit Indian mobile starting with 6-9. Found "${originalText(mobileCell)}".`,
        );
      } else {
        contactMobile = parsed;
        if (parsed !== cleaned) {
          notes.push(`contact_mobile: "${cleaned}" normalised to "${parsed}"`);
        }
      }
    }
  }

  // FR-08: email (optional, lowercase)
  const emailCell = input.values.email;
  let email: string | null = null;
  const cleanedEmail = nullIfBlank(emailCell?.raw);
  if (cleanedEmail) {
    const parsed = parseEmail(cleanedEmail);
    if (!parsed) {
      reasons.push(
        `email: must be a valid email address. Found "${originalText(emailCell)}".`,
      );
    } else {
      email = parsed;
      if (parsed !== cleanedEmail) {
        notes.push(`email: "${cleanedEmail}" normalised to "${parsed}"`);
      }
    }
  }

  // FR-09: credit_days (optional, whole number 0..180)
  const creditCell = input.values.credit_days;
  let creditDays: number | null = null;
  const cleanedCredit = nullIfBlank(creditCell?.raw);
  if (cleanedCredit !== null) {
    const parsed = parsePaymentDays(creditCell?.raw);
    if (parsed === null) {
      reasons.push(
        `credit_days: must be a whole number from 0 to 180. Found "${originalText(creditCell)}".`,
      );
    } else {
      creditDays = parsed;
      if (String(parsed) !== cleanedCredit) {
        notes.push(`credit_days: "${cleanedCredit}" read as ${parsed}`);
      }
    }
  }

  // FR-10 & FR-11 & FR-20: registered_on (optional, valid date, <= uploadDateIst)
  const regCell = input.values.registered_on;
  let registeredOn: string | null = null;
  const cleanedReg = nullIfBlank(regCell?.raw);
  if (cleanedReg !== null) {
    const parsed = parseDate(regCell?.raw, { date1904: input.date1904 });
    if (!parsed) {
      reasons.push(
        `registered_on: must be a valid date. Found "${originalText(regCell)}".`,
      );
    } else if (parsed > input.uploadDateIst) {
      reasons.push(
        `registered_on: must not be in the future (after ${input.uploadDateIst}). Found "${originalText(regCell)}".`,
      );
    } else {
      registeredOn = parsed;
      if (typeof regCell?.raw !== "number" && parsed !== cleanedReg) {
        notes.push(`registered_on: "${cleanedReg}" read as "${parsed}"`);
      }
    }
  }

  // FR-12: Cross-column check — GSTIN first 2 digits must match state's GST code
  if (resolvedState && gstinInfo?.formatOk) {
    const expectedCode = STATE_CODE_BY_NAME[resolvedState];
    if (gstinInfo.stateCode !== expectedCode) {
      reasons.push(
        `gstin: state code "${gstinInfo.stateCode}" does not match state "${resolvedState}" (expected "${expectedCode}"). Found "${rawGstin}".`,
      );
    }
  }

  // FR-13: Cross-column check — PAN must match characters 3 to 12 of GSTIN
  if (panInfo?.formatOk && gstinInfo?.formatOk && panInfo.pan !== gstinInfo.pan) {
    reasons.push(
      `pan: does not match characters 3 to 12 of GSTIN ("${gstinInfo.pan}"). Found "${originalText(panCell)}".`,
    );
  }

  if (reasons.length > 0 || !supplierName || !resolvedState || !gstinInfo) {
    return {
      sheet: input.sheet,
      rowNumber: input.rowNumber,
      status: "not_imported",
      reasons,
      notes,
      dedupeKey: null,
      record: null,
      rawGstin,
    };
  }

  const record: SupplierRecord = {
    supplier_name: supplierName,
    state: resolvedState,
    gstin: gstinInfo.gstin,
    pan: panInfo?.pan ?? null,
    contact_mobile: contactMobile,
    email,
    credit_days: creditDays,
    registered_on: registeredOn,
  };

  return {
    sheet: input.sheet,
    rowNumber: input.rowNumber,
    status: "imported",
    reasons: [],
    notes,
    dedupeKey: buildDedupeKey(gstinInfo.gstin),
    record,
    rawGstin,
  };
}
