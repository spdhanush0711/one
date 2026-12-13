/**
 * Generated from docs/assignment/V04-target-template.xlsx (Phase 0).
 * Authority: sheets `suppliers`, `Field rules`, and `Allowed state`.
 */

export const TEMPLATE_VERSION = "V04" as const;
export const TEMPLATE_SHEET_NAME = "suppliers" as const;

export type DbColumnType = "text" | "integer" | "date";

export interface TemplateColumn {
  readonly key:
    | "supplier_name"
    | "state"
    | "gstin"
    | "pan"
    | "contact_mobile"
    | "email"
    | "credit_days"
    | "registered_on";
  readonly required: boolean;
  readonly typeFormat: string;
  readonly rules: string | null;
  readonly dbType: DbColumnType;
  readonly sensitive: boolean;
}

export const TEMPLATE_COLUMNS: readonly TemplateColumn[] = [
  {
    key: "supplier_name",
    required: true,
    typeFormat: "Text",
    rules: null,
    dbType: "text",
    sensitive: false,
  },
  {
    key: "state",
    required: true,
    typeFormat: "One of the allowed values (see the Allowed sheet)",
    rules:
      "State of the supplier's GST registration. Map short forms and misspellings. A state that is not allowed is not imported.",
    dbType: "text",
    sensitive: false,
  },
  {
    key: "gstin",
    required: true,
    typeFormat: "GSTIN (15 characters)",
    rules:
      "15 characters: 2-digit state code + 10-character PAN + 1 + Z + 1 character. Upper case, spaces and hyphens removed. Only the format is checked.",
    dbType: "text",
    sensitive: true,
  },
  {
    key: "pan",
    required: false,
    typeFormat: "PAN (10 characters)",
    rules:
      "5 letters, 4 digits, 1 letter. If given, it must be the same as characters 3 to 12 of the GSTIN.",
    dbType: "text",
    sensitive: true,
  },
  {
    key: "contact_mobile",
    required: false,
    typeFormat: "Indian mobile, stored as +91XXXXXXXXXX",
    rules: "Indian mobile: 10 digits starting 6-9.",
    dbType: "text",
    sensitive: true,
  },
  {
    key: "email",
    required: false,
    typeFormat: "Email address, stored in lower case",
    rules: null,
    dbType: "text",
    sensitive: true,
  },
  {
    key: "credit_days",
    required: false,
    typeFormat: "Whole number 0 to 180",
    rules:
      "Whole number 0 to 180. '30 days' and 'Net 30' = 30. 'Immediate', 'advance' and 'cash' = 0.",
    dbType: "integer",
    sensitive: false,
  },
  {
    key: "registered_on",
    required: false,
    typeFormat: "Date (YYYY-MM-DD), not in the future",
    rules: "Must not be in the future.",
    dbType: "date",
    sensitive: false,
  },
] as const;

export type TemplateColumnKey = (typeof TEMPLATE_COLUMNS)[number]["key"];

export interface AllowedState {
  readonly name: string;
  readonly gstStateCode: string;
}

export const ALLOWED_STATES: readonly AllowedState[] = [
  { name: "Tamil Nadu", gstStateCode: "33" },
  { name: "Karnataka", gstStateCode: "29" },
  { name: "Kerala", gstStateCode: "32" },
  { name: "Maharashtra", gstStateCode: "27" },
  { name: "Telangana", gstStateCode: "36" },
  { name: "Andhra Pradesh", gstStateCode: "37" },
  { name: "Delhi", gstStateCode: "07" },
  { name: "Gujarat", gstStateCode: "24" },
] as const;

export const ALLOWED_STATE_NAMES: readonly string[] = ALLOWED_STATES.map(
  (s) => s.name,
);

export const STATE_CODE_BY_NAME: Readonly<Record<string, string>> =
  Object.fromEntries(ALLOWED_STATES.map((s) => [s.name, s.gstStateCode]));

/** General rule (Field rules row 21): values treated as not given. */
export const PLACEHOLDER_VALUES: readonly string[] = [
  "na",
  "n/a",
  "-",
  "nil",
  "none",
] as const;

/** Duplicate identity field (Field rules row 14): normalised GSTIN. */
export const DEDUPE_FIELDS = ["gstin"] as const;
