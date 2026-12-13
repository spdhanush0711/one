import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { cleanText, compactId } from "../src/lib/import/text";
import { classifyRow, findHeaderRowIndex } from "../src/lib/import/rows";
import { ExcelReadError, readWorkbook } from "../src/server/excel/read";

function makeXlsxBuffer(
  sheets: Array<{ name: string; rows: unknown[][]; hidden?: 0 | 1 | 2 }>,
  date1904 = false,
): Buffer {
  const wb = XLSX.utils.book_new();
  wb.Workbook = { WBProps: { date1904 }, Sheets: [] };
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name);
    wb.Workbook.Sheets?.push({ Hidden: s.hidden ?? 0 });
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

test("text cleaning", () => {
  assert.equal(cleanText("  Tamil\u00A0 Nadu\u200B "), "Tamil Nadu");
  assert.equal(compactId(" 27aapfu 0939f-1zv "), "27AAPFU0939F1ZV");
});

test("row classification", () => {
  const header = ["Name", "GSTIN", "State", "City"];
  assert.equal(classifyRow(["", " ", null, undefined], header), "blank");
  assert.equal(classifyRow(["name", "GSTIN", "State", "City"], header), "repeated_header");
  assert.equal(classifyRow(["Grand Total", "", "", 12], header), "totals");
  assert.equal(classifyRow(["Sub-total", "", "", ""], header), "totals");
  assert.equal(classifyRow(["Total Suppliers: 40", "", "", ""], header), "totals");
  assert.equal(classifyRow(["Total Solutions Pvt Ltd", "x", "TN", "Hosur"], header), "data");
  assert.equal(classifyRow(["Acme", "", "", ""], header), "data");
});

test("findHeaderRowIndex locates header on row 4 after title rows", () => {
  const rows = [
    ["Supplier Master Export"],
    ["Generated Dec 2026"],
    [],
    ["Supplier Name", "State", "GSTIN", "PAN", "Email"],
    ["Acme Corp", "Karnataka", "29ABCDE1234F1Z5", "ABCDE1234F", "a@b.com"],
  ];
  assert.equal(findHeaderRowIndex(rows), 3);
});

test("readWorkbook rejects non-xlsx, oversized, and non-ZIP payloads", () => {
  assert.throws(
    () => readWorkbook(Buffer.from("a,b\n1,2"), "suppliers.csv"),
    (err: unknown) =>
      err instanceof ExcelReadError && err.code === "INVALID_EXTENSION",
  );
  assert.throws(
    () => readWorkbook(Buffer.alloc(4 * 1024 * 1024 + 1, 0x50), "big.xlsx"),
    (err: unknown) =>
      err instanceof ExcelReadError && err.code === "FILE_TOO_LARGE",
  );
  assert.throws(
    () => readWorkbook(Buffer.from("%PDF-1.4 fake"), "renamed.xlsx"),
    (err: unknown) =>
      err instanceof ExcelReadError && err.code === "INVALID_SIGNATURE",
  );
});

test("readWorkbook skips hidden sheets, flags 1904 mode, and catches >15 digit precision loss", () => {
  const wb = XLSX.utils.book_new();
  wb.Workbook = {
    WBProps: { date1904: true },
    Sheets: [{ Hidden: 0 }, { Hidden: 1 }],
  };
  const ws1 = XLSX.utils.aoa_to_sheet([
    ["Supplier", "GSTIN", "BigId", "LeadingZero"],
    ["Acme", "29ABCDE1234F1Z5", 1234567890123456, 71234],
  ]);
  ws1["D2"].z = "000000";
  ws1["D2"].w = "071234";
  const ws2 = XLSX.utils.aoa_to_sheet([["Hidden", "Data"]]);
  XLSX.utils.book_append_sheet(wb, ws1, "Main");
  XLSX.utils.book_append_sheet(wb, ws2, "Secret");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

  const parsed = readWorkbook(buf, "test.xlsx");
  assert.equal(parsed.date1904, true);
  assert.equal(parsed.sheets.length, 1);
  assert.equal(parsed.ignoredSheets[0]?.name, "Secret");
  assert.equal(parsed.sheets[0].rows[1].cells[2].precisionLost, true);
  assert.equal(parsed.sheets[0].rows[1].cells[3].formatted, "071234");
});

test("readWorkbook rejects workbooks exceeding 5,000 rows", () => {
  const rows: unknown[][] = [["Supplier", "State", "GSTIN"]];
  for (let i = 0; i < 5000; i++) {
    rows.push([`Supplier ${i}`, "Karnataka", "29ABCDE1234F1Z5"]);
  }
  const buf = makeXlsxBuffer([{ name: "Sheet1", rows }]);
  assert.throws(
    () => readWorkbook(buf, "5001rows.xlsx"),
    (err: unknown) =>
      err instanceof ExcelReadError && err.code === "TOO_MANY_ROWS",
  );
});

test("readWorkbook lists all sample files with exact Excel row numbers", () => {
  const sampleDir = join(
    process.cwd(),
    "docs",
    "assignment",
    "samples",
    "sample-files",
  );
  const expected = [
    { file: "V04_level-1_renamed_headers.xlsx", sheet: "Sheet1", dataRows: 15 },
    { file: "V04_level-2_duplicates.xlsx", sheet: "Register", dataRows: 13 },
    { file: "V04_level-3_allowed_values.xlsx", sheet: "Data", dataRows: 14 },
  ];

  for (const item of expected) {
    const buf = readFileSync(join(sampleDir, item.file));
    const parsed = readWorkbook(buf, item.file);
    assert.equal(parsed.sheets.length, 1);
    const sheet = parsed.sheets[0];
    assert.equal(sheet.name, item.sheet);

    const headerIdx = findHeaderRowIndex(sheet.rows.map((r) => [...r.rawValues]));
    assert.equal(headerIdx, 0);
    assert.equal(sheet.rows[headerIdx].rowNumber, 1);

    const header = [...sheet.rows[headerIdx].rawValues];
    const dataRows = sheet.rows
      .slice(headerIdx + 1)
      .filter((r) => classifyRow([...r.rawValues], header) === "data");

    assert.equal(dataRows.length, item.dataRows);
    assert.equal(dataRows[0].rowNumber, 2);
    assert.equal(dataRows[dataRows.length - 1].rowNumber, item.dataRows + 1);
  }
});
