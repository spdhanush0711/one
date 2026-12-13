# Field Rules (`V04-target-template.xlsx`)

Extracted verbatim from `docs/assignment/V04-target-template.xlsx` (sheets `suppliers`, `Field rules`, and `Allowed state`).

## 1. Target Columns (`suppliers` sheet)

| Order | Column Key | Required | Type / Format (Template) | Exact Rule Text (Workbook) |
|---|---|---|---|---|
| 1 | `supplier_name` | Yes | Text | *(none)* |
| 2 | `state` | Yes | One of the allowed values (see the Allowed sheet) | State of the supplier's GST registration. Map short forms and misspellings. A state that is not allowed is not imported. |
| 3 | `gstin` | Yes | GSTIN (15 characters) | 15 characters: 2-digit state code + 10-character PAN + 1 + Z + 1 character. Upper case, spaces and hyphens removed. Only the format is checked. |
| 4 | `pan` | No | PAN (10 characters) | 5 letters, 4 digits, 1 letter. If given, it must be the same as characters 3 to 12 of the GSTIN. |
| 5 | `contact_mobile` | No | Indian mobile, stored as +91XXXXXXXXXX | Indian mobile: 10 digits starting 6-9. |
| 6 | `email` | No | Email address, stored in lower case | *(none)* |
| 7 | `credit_days` | No | Whole number 0 to 180 | Whole number 0 to 180. '30 days' and 'Net 30' = 30. 'Immediate', 'advance' and 'cash' = 0. |
| 8 | `registered_on` | No | Date (YYYY-MM-DD), not in the future | Must not be in the future. |

## 2. Allowed States (`Allowed state` sheet)

| `state` | `details` | GST State Code |
|---|---|---|
| `Tamil Nadu` | GST state code 33 | `33` |
| `Karnataka` | GST state code 29 | `29` |
| `Kerala` | GST state code 32 | `32` |
| `Maharashtra` | GST state code 27 | `27` |
| `Telangana` | GST state code 36 | `36` |
| `Andhra Pradesh` | GST state code 37 | `37` |
| `Delhi` | GST state code 07 | `07` |
| `Gujarat` | GST state code 24 | `24` |

## 3. Rules Catalog (with IDs)

Reason format per `docs/spec.md` §8.2: `<Column>: <what is wrong>. Found "<original value>".`

### Column Rules

| Rule ID | Source Row | Column | Exact Condition | Outcome | Reason Text Template |
|---|---|---|---|---|---|
| `FR-01` | Field rules R2 | `supplier_name` | Must be present after trimming and placeholder check (`FR-19`). | `not_imported` | `supplier_name: is required. Found "<original>".` |
| `FR-02` | Field rules R3 | `state` | Must be present after trimming and placeholder check (`FR-19`). | `not_imported` | `state: is required. Found "<original>".` |
| `FR-03` | Field rules R3 & Allowed state | `state` | After mapping short forms and misspellings, must equal one of the 8 allowed values (`Tamil Nadu`, `Karnataka`, `Kerala`, `Maharashtra`, `Telangana`, `Andhra Pradesh`, `Delhi`, `Gujarat`). | `not_imported` | `state: must be an allowed state. Found "<original>".` |
| `FR-04` | Field rules R4 | `gstin` | Must be present after trimming and placeholder check (`FR-19`). | `not_imported` | `gstin: is required. Found "<original>".` |
| `FR-05` | Field rules R4 | `gstin` | Uppercase with spaces and hyphens removed; must be 15 chars: 2-digit state code + 10-character PAN (`[A-Z]{5}[0-9]{4}[A-Z]`) + `1` (or entity code — see ambiguities) + `Z` + 1 character (`[0-9A-Z]`). Only format is checked (no mod-36 checksum). | `not_imported` | `gstin: must be a valid 15-character GSTIN. Found "<original>".` |
| `FR-06` | Field rules R5 | `pan` | Optional. If given (not blank/placeholder), must match 5 letters + 4 digits + 1 letter (`^[A-Z]{5}[0-9]{4}[A-Z]$`) after uppercasing/trimming. | `not_imported` | `pan: must be 10 characters (5 letters, 4 digits, 1 letter). Found "<original>".` |
| `FR-07` | Field rules R6 | `contact_mobile` | Optional. If given, must represent a 10-digit Indian mobile number starting with `6`–`9` (e.g., stripping spaces, hyphens, optional `+91`/`91`/leading `0`), stored as `+91XXXXXXXXXX`. | `not_imported` | `contact_mobile: must be a valid 10-digit Indian mobile starting with 6-9. Found "<original>".` |
| `FR-08` | Field rules R7 | `email` | Optional. If given, must be a valid email address; stored in lower case. | `not_imported` | `email: must be a valid email address. Found "<original>".` |
| `FR-09` | Field rules R8 | `credit_days` | Optional. If given, must parse to a whole number (integer) `0` to `180` inclusive. `'30 days'` / `'Net 30'` → `30`; `'Immediate'` / `'advance'` / `'cash'` → `0`. | `not_imported` | `credit_days: must be a whole number from 0 to 180. Found "<original>".` |
| `FR-10` | Field rules R9 & R21 | `registered_on` | Optional. If given, must parse to a valid calendar date (`YYYY-MM-DD`, Excel date serial, or day-first Indian format `DD/MM/YYYY`), stored as `YYYY-MM-DD`. | `not_imported` | `registered_on: must be a valid date. Found "<original>".` |
| `FR-11` | Field rules R9 & R21 | `registered_on` | If `registered_on` is valid, must not be after the upload date in IST (`registered_on <= todayIST`). | `not_imported` | `registered_on: must not be in the future (after <todayIST>). Found "<original>".` |

### Cross-Column Rules

| Rule ID | Source Row | Columns | Exact Condition | Outcome | Reason Text Template |
|---|---|---|---|---|---|
| `FR-12` | Field rules R12 | `gstin`, `state` | When both `state` (allowed) and `gstin` (valid 15-char format) are present, the first 2 digits of `gstin` must equal the allowed state's GST code. | `not_imported` | `gstin: state code "<gstinCode>" does not match state "<state>" (expected "<expectedCode>"). Found "<originalGstin>".` |
| `FR-13` | Field rules R13 (and R5) | `pan`, `gstin` | When `pan` is given (valid 10-char PAN) and `gstin` is valid 15-char format, `pan` must equal characters 3 to 12 (`slice(2, 12)`) of `gstin`. | `not_imported` | `pan: does not match characters 3 to 12 of GSTIN ("<gstinPan>"). Found "<originalPan>".` |

### Duplicate Rules

| Rule ID | Source Row | Key | Exact Condition | Outcome | Reason Text Template |
|---|---|---|---|---|---|
| `FR-14` | Field rules R14 & R21 | `gstin` (normalised) | Same normalised GSTIN (case-insensitive, spaces/hyphens removed) as an earlier valid row in the same file. | `not_imported` | `gstin: duplicate of row <N> on sheet "<sheet>". Found "<originalGstin>".` |
| `FR-15` | Field rules R14 & R21 vs `brief.md` / `spec.md` | `gstin` (normalised) | Same normalised GSTIN as a row already stored in `suppliers`. *(Resolved in Phase 0: `brief.md` & `spec.md` win for UX/re-upload safety; DB conflicts become `skipped`.)* | `skipped` | `Already imported: this supplier is already in the table` |

### Row Classification & General Rules

| Rule ID | Source Row | Scope | Exact Condition | Outcome | Reason Text Template |
|---|---|---|---|---|---|
| `FR-16` | Field rules R17 | Row result | Row passes all applicable rules and is not a duplicate. | `imported` | *(none)* |
| `FR-17` | Field rules R18 | Row result | Row breaks one or more rules; collect all failures; do not save a partly corrected row. | `not_imported` | *(all failing rule reasons)* |
| `FR-18` | Field rules R19 (and `spec.md` §7) | Non-data rows | Blank rows, repeated header rows, Total / Sub total rows, and rows above the detected header row. | `skipped` | `Blank row` / `Row above header` / `Repeated header row` / `Totals / subtotal row` |
| `FR-19` | Field rules R21 | General | Blank cells and placeholders (`NA`, `N/A`, `-`, `nil`, `none`, case-insensitive) mean the value is not given (`null`). | Normalisation | *(none — triggers required-field error only if column is required)* |
| `FR-20` | Field rules R21 | General | Dates in source files are day-first (Indian format, e.g., `05/03/2021` = `2021-03-05`). `'Today'` means the upload date in IST (`Asia/Kolkata`). | Normalisation | *(none)* |
