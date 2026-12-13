import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TemplateColumnKey } from "../src/config/template";
import { inspectGstin } from "../src/lib/import/gstin";
import { maskSample } from "../src/lib/import/mask";
import {
  parseDate,
  parseEmail,
  parseIndianMobile,
  parsePaymentDays,
  todayIST,
} from "../src/lib/import/values";
import { applyInFileDeduplication } from "../src/lib/import/dedupe";
import {
  validateSupplierRow,
  type CellInput,
} from "../src/lib/import/rules";
import { readWorkbook } from "../src/server/excel/read";
import { classifyRow } from "../src/lib/import/rows";

function cell(
  raw: unknown,
  formatted: string | null = null,
  precisionLost = false,
): CellInput {
  return { raw, formatted, precisionLost };
}

function validRowValues(
  overrides: Partial<Record<TemplateColumnKey, CellInput>> = {},
): Partial<Record<TemplateColumnKey, CellInput>> {
  return {
    supplier_name: cell("Acme Medicals Pvt Ltd"),
    state: cell("Karnataka"),
    gstin: cell("29ABCDE1234F1Z5"),
    pan: cell("ABCDE1234F"),
    contact_mobile: cell("9876543210"),
    email: cell("Accounts@Acme.Example"),
    credit_days: cell("Net 30"),
    registered_on: cell("05/03/2026"),
    ...overrides,
  };
}

test("spec reference tests: GSTIN, payment terms, dates, maskSample", () => {
  const ok = inspectGstin("27 AAPFU0939F-1ZV");
  assert.equal(ok.formatOk, true);
  assert.equal(ok.checksumOk, true);
  assert.equal(ok.pan, "AAPFU0939F");
  assert.equal(ok.stateCode, "27");
  assert.equal(inspectGstin("27AAPFU0939F1ZA").checksumOk, false);
  assert.equal(inspectGstin("27AAPFU0939F1").formatOk, false);

  assert.equal(parsePaymentDays("Net 30"), 30);
  assert.equal(parsePaymentDays("immediate"), 0);
  assert.equal(parsePaymentDays("advance"), 0);
  assert.equal(parsePaymentDays("cash"), 0);
  assert.equal(parsePaymentDays("45 Days"), 45);
  assert.equal(parsePaymentDays("181"), null);
  assert.equal(parsePaymentDays("2/10 net 30"), null);

  assert.equal(parseDate(45658), "2025-01-01");
  assert.equal(parseDate(45658 - 1462, { date1904: true }), "2025-01-01");
  assert.equal(parseDate("05/03/2026"), "2026-03-05");
  assert.equal(parseDate("5-Mar-2026"), "2026-03-05");
  assert.equal(parseDate("31/02/2026"), null);
  assert.equal(todayIST(new Date("2026-12-12T20:00:00Z")), "2026-12-13");

  assert.equal(maskSample("27AAPFU0939F1ZV"), "99AAAAA9999A9AA");
  assert.equal(maskSample("a@b.com"), "A@A.AAA");
  assert.equal(maskSample("Net 30"), "Net 30");

  assert.equal(parseIndianMobile("099662 39146"), "+919966239146");
  assert.equal(parseIndianMobile("919974159139"), "+919974159139");
  assert.equal(parseIndianMobile("5123456789"), null);
  assert.equal(parseEmail("Sales@Supplier.EXAMPLE"), "sales@supplier.example");
});

test("FR-01..FR-20 passing and failing cases per rule ID", () => {
  const baseInput = {
    sheet: "Sheet1",
    rowNumber: 2,
    missingRequiredColumns: [] as TemplateColumnKey[],
    uploadDateIst: "2026-12-12",
    date1904: false,
  };

  // FR-16 passing row + FR-07/FR-08/FR-09/FR-10/FR-20 normalisation
  const passRes = validateSupplierRow({
    ...baseInput,
    values: validRowValues(),
  });
  assert.equal(passRes.status, "imported");
  assert.equal(passRes.record?.contact_mobile, "+919876543210");
  assert.equal(passRes.record?.email, "accounts@acme.example");
  assert.equal(passRes.record?.credit_days, 30);
  assert.equal(passRes.record?.registered_on, "2026-03-05");

  // FR-01: supplier_name required
  const fr01 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ supplier_name: cell("") }),
  });
  assert.equal(fr01.status, "not_imported");
  assert.match(fr01.reasons[0], /^supplier_name:/);

  // FR-02 & FR-19: placeholder "NA" in required state -> missing
  const fr02 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ state: cell("NA") }),
  });
  assert.equal(fr02.status, "not_imported");
  assert.match(fr02.reasons[0], /^state: is required/);

  // FR-03: disallowed state
  const fr03 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ state: cell("Goa") }),
  });
  assert.equal(fr03.status, "not_imported");
  assert.match(fr03.reasons[0], /^state: must be an allowed state/);

  // FR-04: gstin required
  const fr04 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ gstin: cell("-") }),
  });
  assert.equal(fr04.status, "not_imported");
  assert.match(fr04.reasons[0], /^gstin: is required/);

  // FR-05: gstin format (bad check char still passes per Field rules R4!)
  const fr05Pass = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ gstin: cell("29abcde 1234f-1za") }),
  });
  assert.equal(fr05Pass.status, "imported");

  const fr05Fail = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ gstin: cell("29ABCDE1234F1Z") }),
  });
  assert.equal(fr05Fail.status, "not_imported");
  assert.match(fr05Fail.reasons[0], /^gstin: must be a valid 15-character GSTIN/);

  // FR-06: optional PAN invalid format
  const fr06 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ pan: cell("BADPAN") }),
  });
  assert.equal(fr06.status, "not_imported");
  assert.match(fr06.reasons[0], /^pan: must be 10 characters/);

  // FR-07: invalid mobile
  const fr07 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ contact_mobile: cell("1234567890") }),
  });
  assert.equal(fr07.status, "not_imported");
  assert.match(fr07.reasons[0], /^contact_mobile:/);

  // FR-08: invalid email
  const fr08 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ email: cell("not-an-email") }),
  });
  assert.equal(fr08.status, "not_imported");
  assert.match(fr08.reasons[0], /^email:/);

  // FR-09: credit_days > 180 or compound
  const fr09 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ credit_days: cell("2/10 net 30") }),
  });
  assert.equal(fr09.status, "not_imported");
  assert.match(fr09.reasons[0], /^credit_days:/);

  // FR-10: invalid calendar date
  const fr10 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ registered_on: cell("31/02/2026") }),
  });
  assert.equal(fr10.status, "not_imported");
  assert.match(fr10.reasons[0], /^registered_on: must be a valid date/);

  // FR-11: future date in IST (today is allowed, tomorrow fails)
  const fr11Today = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ registered_on: cell("12/12/2026") }),
  });
  assert.equal(fr11Today.status, "imported");

  const fr11Future = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ registered_on: cell("13/12/2026") }),
  });
  assert.equal(fr11Future.status, "not_imported");
  assert.match(fr11Future.reasons[0], /^registered_on: must not be in the future/);

  // FR-12: GSTIN state code mismatch
  const fr12 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ state: cell("Tamil Nadu") }),
  });
  assert.equal(fr12.status, "not_imported");
  assert.match(fr12.reasons[0], /^gstin: state code "29" does not match/);

  // FR-13: PAN mismatch with GSTIN
  const fr13 = validateSupplierRow({
    ...baseInput,
    values: validRowValues({ pan: cell("ZZZZZ9999Z") }),
  });
  assert.equal(fr13.status, "not_imported");
  assert.match(fr13.reasons[0], /^pan: does not match characters 3 to 12/);

  // FR-17: multiple failures collected together + precision loss
  const multi = validateSupplierRow({
    ...baseInput,
    values: validRowValues({
      supplier_name: cell("nil"),
      contact_mobile: cell(1234567890123456, "1234567890123456", true),
      email: cell("bad"),
    }),
  });
  assert.equal(multi.status, "not_imported");
  assert.equal(multi.reasons.length, 3);
});

test("FR-14 in-file duplicates only claim key when earlier row is valid", () => {
  const row2Invalid = validateSupplierRow({
    sheet: "Sheet1",
    rowNumber: 2,
    missingRequiredColumns: [],
    uploadDateIst: "2026-12-12",
    date1904: false,
    values: validRowValues({ supplier_name: cell("") }),
  });
  const row3Valid = validateSupplierRow({
    sheet: "Sheet1",
    rowNumber: 3,
    missingRequiredColumns: [],
    uploadDateIst: "2026-12-12",
    date1904: false,
    values: validRowValues(),
  });
  const row4Dup = validateSupplierRow({
    sheet: "Sheet1",
    rowNumber: 4,
    missingRequiredColumns: [],
    uploadDateIst: "2026-12-12",
    date1904: false,
    values: validRowValues({ gstin: cell("29abcde 1234f1z5") }),
  });

  const deduped = applyInFileDeduplication([row2Invalid, row3Valid, row4Dup]);
  assert.equal(deduped[0].status, "not_imported");
  assert.equal(deduped[1].status, "imported");
  assert.equal(deduped[2].status, "not_imported");
  assert.match(deduped[2].reasons[0], /duplicate of row 3/i);
});

test("hand-verified outcomes for all 3 assignment sample workbooks", () => {
  const sampleDir = join(
    process.cwd(),
    "docs",
    "assignment",
    "samples",
    "sample-files",
  );
  const colOrder: TemplateColumnKey[] = [
    "supplier_name",
    "state",
    "gstin",
    "pan",
    "contact_mobile",
    "email",
    "credit_days",
    "registered_on",
  ];

  const cases = [
    { file: "V04_level-1_renamed_headers.xlsx", imported: 15, notImported: 0 },
    { file: "V04_level-2_duplicates.xlsx", imported: 10, notImported: 3 },
    { file: "V04_level-3_allowed_values.xlsx", imported: 10, notImported: 4 },
  ];

  for (const c of cases) {
    const wb = readWorkbook(readFileSync(join(sampleDir, c.file)), c.file);
    const sheet = wb.sheets[0];
    const header = [...sheet.rows[0].rawValues];
    const validated = sheet.rows
      .slice(1)
      .filter((r) => classifyRow([...r.rawValues], header) === "data")
      .map((r) => {
        const values: Partial<Record<TemplateColumnKey, CellInput>> = {};
        colOrder.forEach((key, idx) => {
          values[key] = r.cells[idx];
        });
        return validateSupplierRow({
          sheet: sheet.name,
          rowNumber: r.rowNumber,
          values,
          missingRequiredColumns: [],
          uploadDateIst: "2026-12-12",
          date1904: wb.date1904,
        });
      });

    const finalRows = applyInFileDeduplication(validated);
    const imp = finalRows.filter((r) => r.status === "imported").length;
    const bad = finalRows.filter((r) => r.status === "not_imported").length;
    assert.equal(imp, c.imported, `${c.file} imported count`);
    assert.equal(bad, c.notImported, `${c.file} not_imported count`);
  }
});
