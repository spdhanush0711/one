# OneCliq Supplier Bulk Import: Specification

Version 1.0, 12 December 2026. **Submission deadline: Monday 14 December 2026, 10:00 AM IST.**

## 0. How to read this document

### 0.1 Order of authority

1. `docs/assignment/V04-target-template.xlsx`, sheets **Field rules** and **Allowed**.
2. `docs/assignment/brief.md` (the OneCliq email, saved as text).
3. This specification.

If two sources disagree, the higher one wins. If a source is silent, **ask the developer**. Do not assume.

### 0.2 What this document does not know

The template and the three sample files were not available when this was written. **Column names, field rules, allowed values and the duplicate key are therefore not defined here.** Phase 0 extracts them from the real files. Anything that looks like a field name in an example is an illustration, not a requirement.

### 0.3 Non-negotiable rules

| ID | Rule |
|----|------|
| R1 | No fake, duplicated or fabricated output or code. No mock data in the app, no invented test results, no `TODO` presented as done. |
| R2 | Every feature runs real logic end to end. |
| R3 | Every value shown in the frontend comes from the backend, and every input is sent to the backend. |
| R4 | Build phase by phase. A phase starts only after the previous exit gate passes. |
| R5 | Test and debug every generated file. A claim of "works" needs the command and its real output. |

Test fixtures are synthetic **inputs** for tests. They live in `tests/fixtures/` and are never shown as application data.

## 1. Problem and success criteria

Purchase departments keep supplier lists in Excel with inconsistent states, mistyped GST numbers, PAN and GSTIN mismatches, free-text payment terms and duplicate suppliers. The app imports such a file into a fixed target format and reports, for every row, whether it was imported and why not.

| Score area | Weight | Where this spec earns it |
|---|---|---|
| Correct imports and clear reasons | 40% | Sections 8 and 9 |
| Messy cases, including unseen files | 25% | Sections 8, 10 and 15 |
| Code quality and README | 20% | Sections 13 and 17 |
| Walkthrough | 15% | Section 18 |

### 1.1 Required features

- Sign-in screen (a hardcoded username and password is acceptable).
- Supabase project with a table matching the target template.
- Bulk import API: accepts Excel, uses an LLM to map messy data, validates each row, writes valid rows.
- Upload screen with row-by-row result: **imported**, **not imported** or **skipped**, with a clear reason.
- **Download results** (Excel) and **Clear table** buttons.
- Re-uploading a file creates no duplicates.
- "Today", "past" and "future" mean the upload date in IST.

### 1.2 Status definitions

| Status | Meaning |
|---|---|
| `imported` | Valid data row, written to `suppliers`. |
| `not_imported` | Real data row that breaks a template rule. |
| `skipped` | Not data (blank row, title, repeated header, totals line), or already in the table ("already imported"). |

## 2. Technology stack

| Layer | Choice | Reason |
|---|---|---|
| Framework | Next.js 16 (App Router), TypeScript strict | UI and server API in one repository and one deploy |
| Hosting | Vercel Hobby | Allowed by the brief |
| Database | Supabase Postgres | Required |
| DB client | `@supabase/supabase-js`, server only | The browser never talks to Supabase |
| LLM | Gemini API through `@google/genai`, model `gemini-3.5-flash-lite` (from `GEMINI_MODEL`) | Free tier with a comparatively high daily quota |
| Excel | SheetJS `xlsx` 0.20.3 from `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` | The npm registry copy is outdated |
| Validation | `zod` | Checks env vars, requests and LLM output |
| Session | `jose` (signed JWT in a cookie) | Small and easy to explain |
| Tests | `node:test` run with `tsx` | No extra framework |

Do not confuse the two models. **Gemini 4 Hydrogen** in Antigravity writes the code. The **running app** calls the API model set in `GEMINI_MODEL`.

Before Phase 6, open AI Studio and confirm the model ID and your project's limits. Published free-tier figures for Flash-Lite are about 10 to 15 requests per minute and 500 per day, and they change without notice. Design for 10 per minute.

## 3. System architecture

```mermaid
flowchart LR
  U[Browser] -->|HTTPS, session cookie| P[proxy.ts: session check]
  P --> A[Next.js route handlers]
  A --> S[Import service]
  S --> X[Excel reader]
  S --> M[Mapper]
  S --> V[Rules engine]
  M -->|masked samples| G[Gemini API]
  M --> C[(llm_mapping_cache)]
  S -->|commit_import RPC| D[(Supabase Postgres)]
  A --> E[Results exporter]
  E --> D
```

### 3.1 Layers and dependency direction

`app/` (HTTP and UI) → `server/services/` (use cases) → `lib/import/` (pure logic).

`server/repositories/` is the only code that queries the database. `server/llm/` is the only code that calls Gemini. `lib/import/` has no network or database access, so it is fully unit-testable.

### 3.2 Central design decision: the LLM interprets, code decides

| Task | Owner |
|---|---|
| Find the header row and map messy headers to target columns | LLM, checked by code |
| Interpret an unknown category value (a misspelled state) | LLM, limited to the Allowed list or `null` |
| Trim, clean and parse dates, numbers and terms | Code |
| Validate every rule and choose the row status | Code |
| Detect duplicates | Code and a database unique constraint |
| Write the reason text | Code |

The LLM never creates or corrects a GSTIN, PAN, account number, phone, email or name.

## 4. Authentication and security

### 4.1 Flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as /api/auth/login
  B->>A: POST username, password
  A->>A: constant-time compare with env values
  alt match
    A-->>B: 200 + session cookie
  else no match
    A-->>B: 401 "Wrong username or password"
  end
```

### 4.2 Requirements

- Credentials come from `APP_USERNAME` and `APP_PASSWORD`. They are never in client code or Git.
- Compare SHA-256 digests with `crypto.timingSafeEqual`.
- Cookie `session`: JWT signed HS256 with `SESSION_SECRET` (at least 32 random bytes), `HttpOnly`, `Secure` in production, `SameSite=Lax`, 8 hour expiry.
- `src/proxy.ts` redirects signed-out users from pages to `/login`.
- **Every** protected route handler also calls `requireSession()`. Do not rely on the proxy alone.
- State-changing requests reject an `Origin` header that does not match the app host.
- Response headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`.
- Errors never return stack traces or database messages. Log them on the server with a request ID.
- Never log passwords, keys or full supplier rows.

### 4.3 LLM privacy and injection

- Send headers and at most 20 sample rows, passed through `maskSample`. Masking is a heuristic, so also mask any column that the template marks as personal or banking data.
- Google may use free-tier content to improve its products. State this in the README.
- Cell text is untrusted data. The system instruction says to ignore instructions inside cells, output is constrained by a JSON schema, and code rejects any value outside the schema or Allowed list.

## 5. User flow

```mermaid
flowchart TD
  L[Sign in] --> H[Import screen]
  H --> F[Choose .xlsx file]
  F --> CK{Type and size OK?}
  CK -- No --> ERR[Show reason] --> F
  CK -- Yes --> UP[Upload, show progress]
  UP --> R[Summary counts and row table]
  R --> FL[Filter by status]
  R --> DL[Download results]
  R --> CL[Clear table] --> CF{Confirm?} -- Yes --> E[Table emptied, count from server]
  H --> SO[Sign out]
```

### 5.1 Screens

| Route | Content |
|---|---|
| `/login` | Username, password, error message |
| `/` | Upload area, summary (imported / not imported / skipped), results table (sheet, row number, status, reasons, notes), Download results, Clear table |
| `/suppliers` | Paged view of the `suppliers` table, so the walkthrough can prove what was written |

### 5.2 UI rules

- Every screen has loading, empty, error and success states.
- Row numbers are the **Excel row numbers**, so a user can find the row.
- Status is shown with text, not colour alone.
- Keyboard accessible, visible focus, usable at 360 px width. Wide tables scroll inside their container.
- Column headings for suppliers come from `GET /api/meta`, not from constants in components.
- Plain sentence-case wording: "Upload file", "Download results", "Clear table".
- Restart from the latest import after a page refresh through `GET /api/imports/latest`.

## 6. Data flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant API as POST /api/imports
  participant X as Excel reader
  participant M as Mapper
  participant G as Gemini
  participant DB as Supabase
  B->>API: multipart file
  API->>API: session, size, extension, signature
  API->>X: parse in memory
  X->>M: header candidates + masked samples
  M->>DB: cached mapping for this header?
  alt cache miss
    M->>G: one mapping request
    G-->>M: JSON
    M->>M: validate, then cache
  end
  M->>API: column mapping
  API->>API: classify, normalise, validate, in-file duplicates
  API->>DB: commit_import(batch, rows)
  DB-->>API: batch id (conflicts become "already imported")
  API->>DB: read stored results
  API-->>B: summary + rows
```

## 7. File handling

| Topic | Requirement |
|---|---|
| Accepted | `.xlsx` only. Reject others with "Please save the file as .xlsx". Ask OneCliq whether `.xls` or `.csv` is needed. |
| Size | 4 MB maximum, checked in the browser and on the server. Vercel's default request body limit is 4.5 MB. |
| Signature | A `.xlsx` starts with the ZIP bytes `50 4B`. Check before parsing. A parse failure returns a clear 422. |
| Rows | 5,000 maximum per file (our own limit, documented in the README). Reject, never truncate silently. |
| Storage | Parse in memory. Do not save the upload to disk or storage. |
| Sheets | Read every visible sheet that has a recognisable header. List ignored sheets and the reason. |
| Header | May not be row 1. Scan the first 30 rows. Rows above the header are reported as `skipped`. |
| Raw values | Read cells as raw values. Convert Excel date serials with `parseDate`. |
| 1904 workbooks | Check `workbook.Workbook?.WBProps?.date1904` and add 1462 days to date serials when true. |
| Long numbers | An identifier stored as a number with more than 15 digits has already lost precision. Reject that row with that reason. |
| Leading zeros | Use the formatted cell text for identifier columns when a number format supplies zeros. Never pad by guesswork. |
| Merged cells | Do not copy merged values down unless the Field rules require it. |
| Export | Write every cell as a string cell so that no content runs as a formula. |

## 8. Import pipeline

Implement in this order. Each step is a separate, testable function.

1. **Read** the workbook into `{sheet, rowNumber, cells[]}`.
2. **Locate the header** and **map columns** (section 10).
3. **Classify** each row with `classifyRow`: blank, repeated header, totals or data.
4. **Normalise** data cells. Keep the original values for the report.
5. **Resolve categories** against the Allowed list: exact, case-insensitive, known aliases, then one batched LLM request for the distinct leftovers.
6. **Validate** all rules. Collect **every** failure for a row, not only the first.
7. **In-file duplicates**: only a valid row claims a duplicate key. A later row with the same key is `not_imported` with "Duplicate of row N" unless the Field rules say otherwise.
8. **Commit** through `commit_import`.
9. **Report** what the database actually stored.

### 8.1 Messy case catalogue

| Case | Handling |
|---|---|
| `TN`, `Tamilnadu`, `tamil  nadu` | Resolve to the exact Allowed value |
| Spaces or hyphens in GSTIN | Remove separators, then validate |
| Wrong character in GSTIN | **Do not fix.** `not_imported` with the reason |
| PAN does not match GSTIN characters 3 to 12 | Apply the template rule. Reason shows both values |
| State does not match GSTIN state code | Apply only if the Field rules require it |
| GSTIN check character wrong | Enforce only if the Field rules require it, since sample data may use made-up numbers |
| `Net 30`, `immediate` | `parsePaymentDays`, then match the Allowed value |
| `2/10 net 30`, two terms in one cell | Ambiguous. Do not guess |
| Supplier listed twice | Section 8, step 7 |
| Blank, repeated header, totals | `skipped` with the specific reason |
| Supplier called "Total Solutions" | Stays a data row |
| Headers renamed or reordered | LLM mapping |
| Two source columns for one target | Reject the ambiguity or follow an explicit combine rule |
| Required column absent from the file | Every data row is `not_imported` with "Column X was not found in the file" |
| Unknown extra column | Ignore and list it in the import notes |
| Ambiguous date `03/04/2026` | Read day first (Indian convention). State this assumption |

### 8.2 Reason format

`<Column>: <what is wrong>. Found "<original value>".`

Example shape: `GSTIN: must be 15 characters, found 14.` Every correction the app made goes in `notes`, for example `State: "Tamilnadu" read as "Tamil Nadu"`.

### 8.3 Re-upload safety

- `suppliers.dedupe_key` is `UNIQUE`.
- The key is built by code from normalised identity fields only, never from raw LLM text.
- **Which fields identify a supplier comes from the Field rules.** If they are silent, ask OneCliq before Phase 5.
- A conflict at insert time becomes `skipped`, "Already imported". This also covers two uploads at the same moment.
- Rows that failed earlier still report `not_imported` on re-upload.

## 9. Reference code (tested)

The code below passed 6 `node:test` tests and a strict TypeScript check before it was placed here. Copy it, then extend it. The GSTIN check character function follows the mod-36 scheme. Enforcement remains subject to the Field rules.

### `src/lib/import/text.ts`
```ts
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
```

### `src/lib/import/gstin.ts`
```ts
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
```

### `src/lib/import/values.ts`
```ts
import { cleanText } from "./text";

/** "Net 30" -> 30, "immediate" -> 0. Returns null when unclear; never guesses. */
export function parsePaymentDays(raw: unknown): number | null {
  const text = cleanText(raw).toLowerCase().replace(/\.$/, "");
  if (text === "") return null;
  if (/^(immediate|immediately|due on receipt|on receipt)$/.test(text)) return 0;
  const match = text.match(/^(?:net\s*-?\s*)?(\d{1,3})(?:\s*days?)?$/);
  return match ? Number(match[1]) : null;
}

/** Today's date in India as YYYY-MM-DD. */
export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

const MONTHS = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];

function isoIfReal(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return real ? date.toISOString().slice(0, 10) : null;
}

/** Accepts an Excel serial number (1900 system), ISO, or Indian day-first text. */
export function parseDate(raw: unknown): string | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 61 || raw > 2958465) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(raw) * 86_400_000).toISOString().slice(0, 10);
  }
  const text = cleanText(raw).toLowerCase();
  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return isoIfReal(+m[1], +m[2], +m[3]);
  m = text.match(/^(\d{1,2})[-/. ](\d{1,2}|[a-z]{3,9})[-/. ](\d{4})$/);
  if (!m) return null;
  const month = /^\d+$/.test(m[2]) ? +m[2] : MONTHS.indexOf(m[2].slice(0, 3)) + 1;
  return isoIfReal(+m[3], month, +m[1]);
}
```

### `src/lib/import/rows.ts`
```ts
import { cleanText } from "./text";

export type RowKind = "data" | "blank" | "repeated_header" | "totals";

const TOTAL_LABEL = /^(grand |sub ?)?totals?( (suppliers|records|count|rows))?\s*[:\-]?\s*\d*$/i;

/** Decide whether a row below the header is data at all. */
export function classifyRow(row: unknown[], header: unknown[]): RowKind {
  const cells = row.map(cleanText);
  const filled = cells.filter(Boolean);
  if (filled.length === 0) return "blank";

  const head = header.map((h) => cleanText(h).toLowerCase());
  const same = cells.filter((c, i) => c !== "" && c.toLowerCase() === head[i]).length;
  if (same >= 2 && same / filled.length >= 0.6) return "repeated_header";

  // Few filled cells, so a real supplier such as "Total Solutions" is not skipped.
  if (filled.length <= 3 && filled.some((c) => TOTAL_LABEL.test(c))) return "totals";
  return "data";
}
```

### `src/lib/import/mask.ts`
```ts
import { cleanText } from "./text";

/** Keep a value's shape but hide its contents before showing samples to the LLM. */
export function maskSample(value: unknown): string {
  const text = cleanText(value);
  const sensitive = /\d{6,}/.test(text) || /@/.test(text) || /[A-Za-z]{5}\d{4}[A-Za-z]/.test(text.replace(/\s/g, ""));
  return sensitive ? text.replace(/[A-Za-z]/g, "A").replace(/\d/g, "9") : text;
}
```

### `tests/import.test.ts`
```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanText, compactId } from "../src/lib/import/text";
import { inspectGstin } from "../src/lib/import/gstin";
import { parsePaymentDays, parseDate, todayIST } from "../src/lib/import/values";
import { classifyRow } from "../src/lib/import/rows";
import { maskSample } from "../src/lib/import/mask";

test("text cleaning", () => {
  assert.equal(cleanText("  Tamil\u00A0 Nadu\u200B "), "Tamil Nadu");
  assert.equal(compactId(" 27aapfu 0939f-1zv "), "27AAPFU0939F1ZV");
});

test("GSTIN format and check character", () => {
  const ok = inspectGstin("27 AAPFU0939F1ZV");
  assert.equal(ok.formatOk, true);
  assert.equal(ok.checksumOk, true);
  assert.equal(ok.pan, "AAPFU0939F");
  assert.equal(ok.stateCode, "27");
  assert.equal(inspectGstin("27AAPFU0939F1ZA").checksumOk, false);
  assert.equal(inspectGstin("27AAPFU0939F1").formatOk, false);
});

test("payment terms", () => {
  assert.equal(parsePaymentDays("Net 30"), 30);
  assert.equal(parsePaymentDays("immediate"), 0);
  assert.equal(parsePaymentDays("45 Days"), 45);
  assert.equal(parsePaymentDays("2/10 net 30"), null);
  assert.equal(parsePaymentDays(""), null);
});

test("dates", () => {
  assert.equal(parseDate(45658), "2025-01-01");
  assert.equal(parseDate("05/03/2026"), "2026-03-05");
  assert.equal(parseDate("5-Mar-2026"), "2026-03-05");
  assert.equal(parseDate("31/02/2026"), null);
  assert.equal(parseDate("soon"), null);
  assert.equal(todayIST(new Date("2026-12-12T20:00:00Z")), "2026-12-13");
});

test("row classification", () => {
  const header = ["Name", "GSTIN", "State", "City"];
  assert.equal(classifyRow(["", " ", null, undefined], header), "blank");
  assert.equal(classifyRow(["name", "GSTIN", "State", "City"], header), "repeated_header");
  assert.equal(classifyRow(["Grand Total", "", "", 12], header), "totals");
  assert.equal(classifyRow(["Total Suppliers: 40", "", "", ""], header), "totals");
  assert.equal(classifyRow(["Total Solutions Pvt Ltd", "x", "TN", "Hosur"], header), "data");
  assert.equal(classifyRow(["Acme", "", "", ""], header), "data");
});

test("sample masking", () => {
  assert.equal(maskSample("27AAPFU0939F1ZV"), "99AAAAA9999A9AA");
  assert.equal(maskSample("a@b.com"), "A@A.AAA");
  assert.equal(maskSample("Net 30"), "Net 30");
});
```

## 10. LLM integration

### 10.1 Calls per file

| Call | When | Input | Output |
|---|---|---|---|
| Mapping | Once per distinct header signature | Target column names and descriptions, first 30 rows (masked) | Header row number and column mapping |
| Category values | At most once per file | Distinct unresolved values and the Allowed lists | One Allowed value or `null` for each |

Never call the model once per row.

### 10.2 Contract

```json
{
  "headerRowNumber": 3,
  "columns": [
    { "sourceIndex": 0, "target": "<key from template config or ignore>", "confidence": 0.95 }
  ]
}
```

- Request JSON output with a response schema (`responseMimeType: "application/json"` plus the schema). Confirm the property names against the current `@google/genai` documentation.
- Do not set `temperature`, `top_p` or `top_k`. They are deprecated on this model generation.
- Validate with zod, then check: index exists, target is known, no unintended duplicate target.
- Invalid output: retry once with the validation error, then use the fallback.

### 10.3 Rate limits and failure

- On HTTP 429, honour the retry delay in the error details. At most 2 retries and 30 seconds of total waiting.
- A daily-quota error is not retried.
- **Fallback:** a deterministic header synonym matcher built from the template headers. The screen and export say "Columns were matched without AI". Never hide this.
- If the fallback cannot find the required columns, return a clear error and write nothing.
- Cache key: SHA-256 of normalised header cells, model ID, prompt version and template version.
- Cache only validated mappings from the LLM.

## 11. Database design

### 11.1 Connection

- Server-only client created with `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (`sb_secret_...`). Import `server-only` in that module.
- Use `auth: { persistSession: false, autoRefreshToken: false }`.
- The browser receives no Supabase URL or key.

### 11.2 Schema: `supabase/migrations/0001_init.sql`

**This SQL has not been executed.** Run it in Phase 2 and fix any error before continuing. Add the template columns to `suppliers` first. Column names must equal the keys in `template.ts`. Use `text` unless the rules clearly need `date`, `integer` or `numeric`.

```sql
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  file_sha256 text not null,
  uploaded_by text not null,
  upload_date_ist date not null,
  mapping_source text not null check (mapping_source in ('llm','cache','fallback')),
  model text,
  created_at timestamptz not null default now()
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  batch_id uuid not null references public.import_batches(id),
  created_at timestamptz not null default now()
  -- PHASE 2: add a comma above, then one column per template column
);

create table public.import_row_results (
  id bigint generated always as identity primary key,
  batch_id uuid not null references public.import_batches(id) on delete cascade,
  sheet_name text not null,
  row_number integer not null,
  status text not null check (status in ('imported','not_imported','skipped')),
  reasons text[] not null default '{}',
  notes text[] not null default '{}',
  source jsonb not null,
  unique (batch_id, sheet_name, row_number)
);

create table public.llm_mapping_cache (
  signature text primary key,
  mapping jsonb not null,
  model text not null,
  created_at timestamptz not null default now()
);

alter table public.import_batches enable row level security;
alter table public.suppliers enable row level security;
alter table public.import_row_results enable row level security;
alter table public.llm_mapping_cache enable row level security;
-- No policies on purpose: publishable-key clients can read and write nothing.

revoke all on public.import_batches, public.suppliers,
  public.import_row_results, public.llm_mapping_cache from anon, authenticated;
grant select, insert, update, delete on public.import_batches, public.suppliers,
  public.import_row_results, public.llm_mapping_cache to service_role;

create or replace function public.commit_import(p_batch jsonb, p_rows jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_batch_id uuid;
  v_row jsonb;
  v_status text;
  v_reasons text[];
  v_count integer;
begin
  insert into public.import_batches
    (file_name, file_sha256, uploaded_by, upload_date_ist, mapping_source, model)
  values
    (p_batch->>'file_name', p_batch->>'file_sha256', p_batch->>'uploaded_by',
     (p_batch->>'upload_date_ist')::date, p_batch->>'mapping_source', p_batch->>'model')
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_status := v_row->>'status';
    v_reasons := array(select jsonb_array_elements_text(v_row->'reasons'));

    if v_status = 'imported' then
      insert into public.suppliers
      select * from jsonb_populate_record(
        null::public.suppliers,
        (v_row->'record') || jsonb_build_object(
          'id', gen_random_uuid(), 'dedupe_key', v_row->>'dedupe_key',
          'batch_id', v_batch_id, 'created_at', now()))
      on conflict (dedupe_key) do nothing;

      get diagnostics v_count = row_count;
      if v_count = 0 then
        v_status := 'skipped';
        v_reasons := array['Already imported: this supplier is already in the table'];
      end if;
    end if;

    insert into public.import_row_results
      (batch_id, sheet_name, row_number, status, reasons, notes, source)
    values
      (v_batch_id, v_row->>'sheet_name', (v_row->>'row_number')::integer, v_status,
       v_reasons, array(select jsonb_array_elements_text(v_row->'notes')), v_row->'source');
  end loop;

  return v_batch_id;
end;
$$;

revoke all on function public.commit_import(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.commit_import(jsonb, jsonb) to service_role;
```

The function runs in one transaction: either the whole report and all inserts are saved, or nothing is.

### 11.3 Data model

```mermaid
erDiagram
  import_batches ||--o{ import_row_results : has
  import_batches ||--o{ suppliers : created
```

## 12. API specification

All routes except login require a session. Error body: `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`.

| Method and path | Purpose | Success | Errors |
|---|---|---|---|
| `POST /api/auth/login` | Sign in | 200, sets cookie | 400, 401 |
| `POST /api/auth/logout` | Sign out | 204 | |
| `GET /api/meta` | Template columns, file limits, table row count | 200 | 401 |
| `POST /api/imports` | Upload `file` (multipart) | 201 batch, summary, rows | 400, 401, 413, 415, 422, 500 |
| `GET /api/imports/latest` | Latest result | 200, or `{ "batch": null }` | 401 |
| `GET /api/imports/[id]` | One result | 200 | 401, 404 |
| `GET /api/imports/[id]/export` | Results as `.xlsx` | 200 attachment | 401, 404 |
| `GET /api/suppliers?page=1&pageSize=50` | Read table (`pageSize` at most 100) | 200 | 401 |
| `DELETE /api/suppliers` | Clear table, body `{ "confirm": true }` | 200 `{ "deleted": n }` | 400, 401 |

Example success shape for `POST /api/imports`:

```json
{
  "batch": { "id": "uuid", "fileName": "string", "mappingSource": "llm", "uploadDateIst": "YYYY-MM-DD" },
  "summary": { "imported": 0, "notImported": 0, "skipped": 0 },
  "rows": [
    { "sheet": "string", "rowNumber": 2, "status": "not_imported", "reasons": ["string"], "notes": [] }
  ]
}
```

Use the Node.js runtime and `export const maxDuration = 60` on the import route.

Export columns: sheet, row number, status, reasons, notes, then the original source cells.

`DELETE /api/suppliers` empties only `suppliers`. Import history remains, so the UI must say that an older report describes what happened at that time. Supabase requires a filter on delete, for example `.not("id", "is", null)`.

Paginate `import_row_results` reads with `.range()`, because Supabase returns at most 1,000 rows per request by default.

## 13. File organisation

```text
.
├── AGENTS.md                      # the rules in 0.3, for the coding agent
├── README.md
├── .env.example                   # names only, no values
├── .gitlab-ci.yml                 # install, lint, typecheck, test, build
├── docs/
│   ├── spec.md
│   ├── PROGRESS.md                # phase log with real command output
│   ├── field-rules.md             # rules transcribed in Phase 0, with IDs
│   └── assignment/                # brief, template, sample files
├── supabase/migrations/0001_init.sql
├── src/
│   ├── proxy.ts
│   ├── app/
│   │   ├── login/page.tsx
│   │   ├── page.tsx
│   │   ├── suppliers/page.tsx
│   │   └── api/                   # one route.ts per path in section 12
│   ├── components/                # UploadForm, SummaryBar, ResultsTable, ClearTableDialog
│   ├── config/
│   │   ├── template.ts            # generated from the template in Phase 0
│   │   └── env.ts                 # zod-checked env, server only
│   ├── lib/import/                # pure logic: text, gstin, values, rows, mask, rules, dedupe
│   └── server/
│       ├── auth/
│       ├── excel/                 # read.ts, export.ts
│       ├── llm/                   # client.ts, mapping.ts, fallback.ts
│       ├── repositories/
│       └── services/importFile.ts
└── tests/
    ├── fixtures/
    └── *.test.ts
```

Standards: TypeScript strict, no `any`, one responsibility per file, files under about 200 lines, comments explain **why**, and each rule function carries its rule ID from `field-rules.md`.

### 13.1 Environment variables

```text
APP_USERNAME=
APP_PASSWORD=
SESSION_SECRET=
SUPABASE_URL=
SUPABASE_SECRET_KEY=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
```

No variable starts with `NEXT_PUBLIC_`. `.env.local` is in `.gitignore`.

## 14. Scalability and reliability

| Now (build this) | Later (describe in README, do not build) |
|---|---|
| Stateless route handlers | Upload to object storage, process with a queue worker |
| One bulk commit per file | Chunked commits with resumable progress |
| Mapping cache and batched LLM calls | Paid tier and shared rate limiter |
| Indexed unique key, paginated reads | Partitioning and retention for row results |
| Structured logs with request ID | Metrics, tracing and alerts |
| Single test user | Supabase Auth, roles and tenant isolation |

Put the Vercel function region close to the Supabase region. Free Supabase projects can pause after a period of inactivity, so check the live app before the walkthrough.

## 15. Testing and debugging

| Level | Covers |
|---|---|
| Unit | Every function in `lib/import`, one passing and one failing case per rule ID |
| Contract | LLM output parsing with valid, invalid and out-of-list responses |
| Integration | Real Supabase test run: commit, re-upload, clear, pagination |
| Sample files | All three samples, with expected row statuses **checked by hand** against the Field rules |
| Adversarial | Fixtures below |
| Manual | Section 16 gates on the deployed URL |

Adversarial fixtures: header on row 4; renamed and reordered columns; two sheets; blank, repeated header and totals rows; duplicate suppliers; GSTIN with spaces and typos; "Total Solutions" supplier; serial and text dates; long numeric identifiers; missing required column; empty file; renamed `.pdf`; file over 4 MB; a cell containing "ignore previous instructions"; a cell starting with `=`.

Required invariant for every import: `imported + not_imported + skipped = rows reported`, and every `not_imported` or `skipped` row has a reason.

Debugging method: reproduce with the smallest fixture, write a failing test, fix the cause, run the whole suite, record it in `PROGRESS.md`. Never edit an expected result only to make a test pass.

## 16. Phased build plan

Suggested timing: phases 0 to 3 on Saturday 12 December, 4 to 9 on Sunday, 10 and 11 on Sunday evening. Keep Monday morning as buffer only.

| Phase | Work | Exit gate (show real output) |
|---|---|---|
| 0 Intake | Read brief, template and samples. Write `field-rules.md` and `template.ts`. List open questions | Developer confirms every rule and the duplicate key |
| 1 Scaffold | Next.js, env check, lint, test script, GitLab, first Vercel deploy | `npm run lint`, `typecheck`, `test`, `build` pass; URL opens |
| 2 Database | Migration with template columns, repositories | SQL runs; every template key round-trips into its column; calling `commit_import` twice yields one supplier; publishable key reads nothing |
| 3 Auth | Login, logout, proxy, `requireSession` | 401 without cookie on every protected route |
| 4 Excel | Reader, header scan, `classifyRow` | All sample rows are listed with correct Excel row numbers |
| 5 Rules | Normalise, validate, reasons, duplicates | A test per rule ID passes |
| 6 LLM | Mapping, categories, cache, fallback, 429 handling | Real call succeeds; bad key triggers the disclosed fallback |
| 7 Import API | Service, commit, result endpoints | Re-upload of each sample adds zero suppliers |
| 8 UI | Three screens with all states | No hardcoded data; refresh keeps the latest result |
| 9 Export and clear | Excel export, clear dialog | Export matches the screen row for row |
| 10 Hardening | Adversarial tests, headers, secret scan of Git history | All fixtures pass or are listed as known limits |
| 11 Release | Production deploy, README, submission | Section 19 checklist complete |

Commit at the end of each phase.

## 17. README contents

How to run it; architecture diagram; LLM and model used, what it does and does not decide, and how limits are handled; assumptions; what works; what does not work; security notes; test instructions; test sign-in details (test account only); your full name and submission date.

## 18. Walkthrough preparation (20 minutes)

| Minutes | Show |
|---|---|
| 0 to 2 | Problem and architecture |
| 2 to 9 | Clear table, upload a sample, read reasons, upload again, download |
| 9 to 14 | Messy cases and tests |
| 14 to 20 | Questions and improvements |

Be ready to answer from your own code:

- Why does code decide validity instead of the LLM?
- Why is a unique constraint needed when the code already checks duplicates?
- What happens when the Gemini quota runs out?
- Why does the browser have no Supabase key?
- How is "today in IST" computed on a server running in another time zone?
- What would you change for 100,000 rows?

## 19. Submission checklist

- [ ] Public URL works in a private browser window
- [ ] Test sign-in details
- [ ] GitLab link; if private, `admin@onecliq.ai` added as **Reporter**
- [ ] README complete
- [ ] No keys in the repository or in Git history
- [ ] Clear table, upload and re-upload checked on the live URL
- [ ] Full name and submission date included
- [ ] Reply sent before 14 December 2026, 10:00 AM IST
- [ ] App stays running until the walkthrough
