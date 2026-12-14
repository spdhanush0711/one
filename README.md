# OneCliq Supplier Bulk Import

> **AI-assisted, deterministically validated `.xlsx` supplier ingestion pipeline** built with Next.js 16 (App Router, strict TypeScript), Supabase Postgres + Auth, Gmail SMTP OTP, SheetJS (`xlsx` 0.20.3), and the Google Gemini API (`@google/genai`).

![Next.js 16](https://img.shields.io/badge/Next.js-16-0f172a?style=flat-square&logo=nextdotjs)
![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict-1d4ed8?style=flat-square&logo=typescript)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-0ea5e9?style=flat-square&logo=supabase)
![Gemini API](https://img.shields.io/badge/Google-Gemini%20API-2563eb?style=flat-square&logo=google)
![Tests](https://img.shields.io/badge/Tests-43%20Unit%20%2B%20Live%20DB%2FLLM-059669?style=flat-square)

| Metadata | Value |
|---|---|
| **Author** | Dhanush _(add full surname before final email submission)_ |
| **Submission Date** | 14 December 2026 |
| **Live App** | [`https://onecliq-dev.vercel.app`](https://onecliq-dev.vercel.app) |
| **Template Authority** | `V04` (`docs/assignment/V04-target-template.xlsx`) |

---

## Quick Navigation

- [1. System Architecture & Layer Boundaries](#1-system-architecture--layer-boundaries)
- [2. End-to-End Import & Deduplication Pipeline](#2-end-to-end-import--deduplication-pipeline)
- [3. Authentication & Multi-User Isolation](#3-authentication--multi-user-isolation)
- [4. Database Schema & Entity Relationships](#4-database-schema--entity-relationships)
- [5. LLM Reasoning, Responsibilities & Rate-Limit Policy](#5-llm-reasoning-responsibilities--rate-limit-policy)
- [6. Validation Rules (`FR-01`–`FR-20`) & Allowed States](#6-validation-rules-fr-01fr-20--allowed-states)
- [7. Key Assumptions, What Works & Scaling to 100k+ Rows](#7-key-assumptions-what-works--scaling-to-100k-rows)
- [8. Security Architecture](#8-security-architecture)
- [9. Local Setup, Commands & Testing](#9-local-setup-commands--testing)
- [10. Test Sign-In Details](#10-test-sign-in-details)

---

## 1. System Architecture & Layer Boundaries

The codebase follows a strict unidirectional dependency model:

**UI / HTTP Routes (`src/app/`) → Services (`src/server/services/`) → Pure Rules (`src/lib/import/`), Excel I/O (`src/server/excel/`), Gemini LLM (`src/server/llm/`), & Postgres Repositories (`src/server/repositories/`).**

```mermaid
flowchart LR
  U["Browser (Liquid Glass UI)"] -->|"HTTPS + HttpOnly Cookie"| P["src/proxy.ts (Route Gate)"]
  P --> A["Next.js App Router & API Routes (src/app/)"]
  A --> G["Auth & Cache Guard (src/server/auth/)"]
  G -->|"Email + Password / OTP"| SA["Supabase Auth + Gmail SMTP"]
  A --> S["Orchestrator (src/server/services/importFile.ts)"]
  S --> X["Workbook Reader (src/server/excel/read.ts)"]
  S --> M["Header Mapper & State Resolver (src/server/llm/)"]
  S --> V["Pure Rule Engine FR-01..FR-20 (src/lib/import/)"]
  M -->|"Masked Preview / Distinct Values"| GEM["Gemini API (@google/genai)"]
  M -->|"SHA-256 Header Cache"| C[("llm_mapping_cache")]
  S -->|"commit_import RPC"| DB[("Supabase Postgres")]
  A --> E["String-Only Exporter (src/server/excel/export.ts)"]
  E --> DB
```

### Module Map

| Layer | Directory / Key Files | Responsibility |
|---|---|---|
| **Edge Gate** | `src/proxy.ts` | Redirects unauthenticated page requests to `/login`; lets `/login`, `/signup`, `/api/*`, and `/icon.svg` pass. |
| **HTTP & UI** | `src/app/`, `src/components/` | White & Blue Liquid Glass UI (`/login`, `/signup`, `/`, `/suppliers`) fetching all schema headings & limits dynamically from `GET /api/meta`. |
| **Auth Guard** | `src/server/auth/` (`guard.ts`, `http.ts`, `session.ts`, `supabaseAuth.ts`) | `requireSession()`, `normalizeOwnerKey()`, `assertSameOrigin()`, `privateJson()` (`Cache-Control: private, no-store, max-age=0`), HS256 JWT cookies, Supabase Auth client. |
| **Orchestration** | `src/server/services/` (`importFile.ts`, `importReport.ts`, `supabaseImportPersistence.ts`) | Executes the 9-step import pipeline and shapes DB-persisted batch/row summaries. |
| **Pure Rules** | `src/lib/import/` (`rules.ts`, `states.ts`, `gstin.ts`, `values.ts`, `dedupe.ts`, `rows.ts`, `text.ts`, `mask.ts`) | Zero-network, zero-DB text cleaning, masking, header scanning, deterministic `FR-01`–`FR-20` validation, and in-file GSTIN deduplication. |
| **Excel I/O** | `src/server/excel/` (`read.ts`, `export.ts`) | In-memory SheetJS `.xlsx` reader (`50 4B` signature, 4 MB / 5,000-row caps, 1904 dates, `>15`-digit precision check) and formula-safe string exporter. |
| **LLM Integration** | `src/server/llm/` (`mapping.ts`, `categories.ts`, `fallback.ts`, `client.ts`) | `v2` header-mapping prompt, masked preview builder, category normalization, `429` retry wrapper, and disclosed fallback. |
| **Repositories** | `src/server/repositories/` (`importRepo.ts`, `supplierRepo.ts`, `owner.ts`, `supabaseClient.ts`) | Sole `server-only` Supabase Postgres client; enforces `requireOwnerKey()` on every read, write, and clear action. |

---

## 2. End-to-End Import & Deduplication Pipeline

Every upload executes inside `importSupplierWorkbook` (`src/server/services/importFile.ts`) with **code owning every validation decision** and **atomic Postgres persistence** owning cross-batch deduplication.

```mermaid
flowchart TD
  Start(["POST /api/imports (.xlsx <= 4 MB)"]) --> Auth["requireSession() + assertSameOrigin()"]
  Auth --> Read["readWorkbook(): ZIP 50 4B check, <= 5,000 rows, 1904 flag, skip hidden/empty sheets"]
  Read --> Sig["Build SHA-256 header signature (v2)"]
  Sig --> CacheHit{"llm_mapping_cache hit?"}
  CacheHit -->|"Yes"| ValMap["Use cached ColumnMappingResult"]
  CacheHit -->|"No"| Mask["buildMaskedPreview(): up to 30 rows, PII masked"]
  Mask --> LLM1["Gemini Header Mapping (<= 1 JSON retry)"]
  LLM1 -->|"Success"| SaveCache["Save to llm_mapping_cache"] --> ValMap
  LLM1 -->|"API Error / Bad Key / Exhausted"| FB["fallbackMapColumns() + Fallback Notice"] --> ValMap
  ValMap --> Classify["classifyRow(): Row above header / Blank / Repeated header / Totals -> skipped"]
  Classify --> StateCol["Collect leftover distinct states not in states.ts"]
  StateCol --> LLM2{"Leftovers & AI active?"}
  LLM2 -->|"Yes"| CatCall["1 batched Gemini call -> canonical ALLOWED_STATE_NAMES or null"]
  LLM2 -->|"No"| Rules
  CatCall --> Rules["validateSupplierRow(): FR-01..FR-20 rules"]
  Rules --> InDedupe["applyInFileDeduplication(): 1st valid GSTIN wins; later -> not_imported"]
  InDedupe --> RPC["Supabase RPC commit_import(uploaded_by, rows)"]
  RPC --> Conflict{"(uploaded_by, dedupe_key) exists?"}
  Conflict -->|"No"| InsertSup["Insert supplier -> status = imported"]
  Conflict -->|"Yes"| MarkSkip["Skip insert -> status = skipped (Already imported)"]
  InsertSup --> RowRes["Insert import_row_results & read back DB report"]
  MarkSkip --> RowRes
  RowRes --> Out(["Return ImportReport (201) + Downloadable .xlsx"])
```

---

## 3. Authentication & Multi-User Isolation

Every user operates inside an isolated tenant boundary keyed by their verified lowercase Supabase Auth email (`uploaded_by`). No uploaded file name, batch metadata, audit log row, Excel export, deduplication key, or `Clear table` action crosses user boundaries.

```mermaid
sequenceDiagram
  autonumber
  actor U as Browser User
  participant AuthUI as /login or /signup
  participant API as Auth & App Routes (/api/*)
  participant SupAuth as Supabase Auth + Gmail SMTP
  participant DB as Supabase Postgres (service_role)

  alt Password Flow
    U->>AuthUI: Submit email + password
    AuthUI->>API: POST /api/auth/login (Same-Origin)
    API->>SupAuth: signInWithPassword()
    SupAuth-->>API: Verified user email
  else Email OTP Flow
    U->>AuthUI: Request OTP
    AuthUI->>API: POST /api/auth/otp/send
    API->>SupAuth: Sends 6-digit {{ .Token }} email via Gmail SMTP
    U->>AuthUI: Enter 6-digit OTP
    AuthUI->>API: POST /api/auth/otp/verify
    API->>SupAuth: verifyOtp()
  end

  API-->>U: Set HttpOnly HS256 "session" cookie + private no-store headers
  U->>API: GET /api/imports/latest or POST /api/imports
  API->>API: requireSession() -> normalizeOwnerKey(email)
  API->>DB: Query / commit_import strictly scoped to uploaded_by
  DB-->>API: User-only batch & supplier rows
  API-->>U: 200 / 201 JSON (Cache-Control: private, no-store, max-age=0)
```

---

## 4. Database Schema & Entity Relationships

Managed via [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and [`supabase/migrations/0002_user_isolation.sql`](supabase/migrations/0002_user_isolation.sql). All 4 tables enable Row Level Security with zero `anon`/`authenticated` policies, revoking all client-key access so only the server-side `service_role` client reads or writes via `commit_import` and `src/server/repositories/`.

```mermaid
erDiagram
  IMPORT_BATCHES {
    uuid id PK
    text file_name
    text file_sha256
    text uploaded_by "Normalized lowercase user email"
    date upload_date_ist
    text mapping_source "llm | cache | fallback"
    text model
    timestamptz created_at
  }

  SUPPLIERS {
    uuid id PK
    text uploaded_by "Unique composite key part 1"
    text dedupe_key "Unique composite key part 2 (GSTIN)"
    uuid batch_id FK
    text supplier_name
    text state
    text gstin
    text pan
    text contact_mobile
    text email
    integer credit_days "0..180"
    date registered_on
    timestamptz created_at
  }

  IMPORT_ROW_RESULTS {
    bigint id PK
    uuid batch_id FK
    text sheet_name
    integer row_number
    text status "imported | not_imported | skipped"
    text_arr reasons
    text_arr notes
    jsonb source
  }

  LLM_MAPPING_CACHE {
    text signature PK "SHA-256 header + prompt v2 + model"
    jsonb mapping
    text model
    timestamptz created_at
  }

  IMPORT_BATCHES ||--o{ SUPPLIERS : "owns"
  IMPORT_BATCHES ||--o{ IMPORT_ROW_RESULTS : "records"
```

---

## 5. LLM Reasoning, Responsibilities & Rate-Limit Policy

- **Model:** Google Gemini via `@google/genai`, configured by `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), with `responseMimeType: "application/json"` and strict `responseSchema` (and **no** deprecated sampling parameters `temperature`, `top_p`, or `top_k`).
- **Prompt Version:** `MAPPING_PROMPT_VERSION = "v2"`.
- **Two Bounded Calls Only (Never Per Row):**
  1. **Header Mapping (`resolveSheetColumnMapping`):** Runs once per unique SHA-256 header signature. Scans up to **30 rows** (trimming trailing empty columns) after `maskSample()` masks sensitive values while preserving recognisable shapes (`99AAAAA9999A9A9` → `gstin`, `AAAAA9999A` → `pan`, `A@A.AAA` → `email`). Validation rejects single-cell banner headers, empty columns, out-of-bounds indices, duplicate targets, and all-`ignore` responses, retrying once with the validation error before falling back.
  2. **State Category Resolution (`resolveUnknownStatesWithLlm`):** Runs at most once per file on leftover distinct `state` values not resolved deterministically by `src/lib/import/states.ts`. Prompt includes exact canonical allowed state names + GST codes (`07`–`37`) and explicitly returns `null` for non-allowed states (`Goa`, `Rajasthan`, `West Bengal`, etc.), cities (`Mumbai`, `Bangalore`, `Chennai`), conflicting multi-state strings, and prompt-injection text. Output is filtered through `ALLOWED_BY_LOWER`.
- **What Deterministic Code Owns:** Trimming, zero-width space/NBSP removal (`cleanText`), placeholder conversion (`NA`, `N/A`, `-`, `nil`, `none`), Excel `1900`/`1904` date math, day-first Indian date parsing, IST `"today"` checks, payment terms (`credit_days`), `+91` mobile normalization, email lowercasing, GSTIN/PAN format & cross-column checks, deduplication, row status (`imported` / `not_imported` / `skipped`), and reason text.
- **Rate Limits & Fallback Disclosure:**
  - `withRateLimitRetry` retries HTTP `429` responses up to **2 retries** honoring retry delay capped at **30 seconds** total wait; daily quota errors (`PerDay` / `requests_per_day`) fail fast without retrying.
  - Any unrecoverable LLM/schema failure triggers `fallbackMapColumns` (supporting annotated headers with `*`, `(...)`, `[...]`, `/`, `:`) and explicitly displays **`Columns were matched without AI`** in the UI banner and `.xlsx` `Import Info` sheet.
- **Privacy Notice:** At most 20 sample data rows are sent for header mapping after `maskSample` masking. Avoid uploading real sensitive production PII when running on free-tier Gemini keys.

---

## 6. Validation Rules (`FR-01`–`FR-20`) & Allowed States

| Key | Required | Rules (`FR-01`–`FR-20`) | Stored Type |
|---|---|---|---|
| `supplier_name` | Yes | Trimmed non-placeholder text (`FR-01`, `FR-19`). | `text` |
| `state` | Yes | Mapped via `states.ts` or batched Gemini call strictly to one of the 8 Allowed values (`FR-02`, `FR-03`). | `text` |
| `gstin` | Yes | Uppercase, spaces/hyphens removed; 15-char format check (`2 digits + 10-char PAN + [1-9A-Z] + Z + [0-9A-Z]`); must match `state` GST code (`FR-04`, `FR-05`, `FR-12`). | `text` |
| `pan` | No | Optional 10-char `[A-Z]{5}[0-9]{4}[A-Z]`; if given, must equal characters `3..12` of `gstin` (`FR-06`, `FR-13`). | `text` |
| `contact_mobile` | No | 10-digit Indian mobile starting `6`–`9` (strips spaces/hyphens/`+91`/`91`/leading `0`), normalized to `+91XXXXXXXXXX` (`FR-07`). | `text` |
| `email` | No | Valid email format, stored lowercase (`FR-08`). | `text` |
| `credit_days` | No | Whole number `0`–`180` (`'30 days'`, `'Net 30'` → `30`; `'Immediate'`, `'advance'`, `'cash'` → `0`) (`FR-09`). | `integer` |
| `registered_on` | No | ISO, Excel serial (`1900`/`1904`), or Indian day-first text (`DD/MM/YYYY`), stored `YYYY-MM-DD`, not after `todayIST()` (`FR-10`, `FR-11`, `FR-20`). | `date` |

**Allowed States & GST Codes:** `Delhi (07)` · `Gujarat (24)` · `Maharashtra (27)` · `Karnataka (29)` · `Kerala (32)` · `Tamil Nadu (33)` · `Telangana (36)` · `Andhra Pradesh (37)`

**Duplicates & Non-Data Rows (`FR-14`–`FR-18`):**
- In-file duplicate valid GSTIN → `not_imported` (`gstin: duplicate of row <N>...`).
- Already in user's `suppliers` table (`(uploaded_by, dedupe_key)`) → `skipped` (`Already imported: this supplier is already in the table`).
- Blank rows, rows above the detected header, repeated headers, and summary `Total` / `Grand Total` rows → `skipped` (while suppliers named e.g. `"Total Solutions Pvt Ltd"` are preserved as data rows).

---

## 7. Key Assumptions, What Works & Scaling to 100k+ Rows

### Key Assumptions
- **Format-only GSTIN validation (`Field rules R4`):** Validates the 15-character structure without rejecting synthetic test check digits.
- **Per-user supplier ownership:** Deduplication (`(uploaded_by, dedupe_key)`), batch history, audit logs, exports, and `Clear table` actions are strictly isolated per signed-in user email (`0002_user_isolation.sql`).
- **Indian conventions:** Ambiguous dates like `05/03/2026` parse as `DD/MM/YYYY`; `"today"` uses `Asia/Kolkata` (`IST`) regardless of deployment server timezone.

### What Works End to End
- **Supabase Auth + Email OTP:** Sign-up and sign-in via Email + Password or 6-digit Gmail SMTP OTP (`supabase/templates/`).
- **Per-user Tenant Isolation Gates:** Verified across live Postgres (`tests/database.integration.ts`), API routes (`/api/meta`, `/api/imports*`, `/api/suppliers`), and `Cache-Control: private, no-store, max-age=0` + `Vary: Cookie`.
- **Full Import & Audit Lifecycle:** Multi-sheet `.xlsx` ingestion, dynamic metadata-driven UI (`/`, `/suppliers`), paginated supplier browser (`1 <= pageSize <= 100`), atomic `commit_import`, `.range()` pagination past 1,000 rows, string-only `.xlsx` audit export, and guarded `Clear table` modal.
- **Hardened LLM & Fallback Engine:** `v2` header/category prompts (`13/13` on live state variant benchmark) plus annotation-tolerant deterministic fallback.

### Known Limits & Scaling Beyond 100,000 Rows
- **Synchronous caps:** Workbooks over **4 MB** or **5,000 rows** are rejected up front to stay cleanly inside Vercel route memory and 60s execution limits.
- **Scaling to 100k+ rows:** Move upload from multipart API routes to direct-to-object-storage signed URLs (`Supabase Storage` / `S3`), enqueue a background worker (e.g. `Inngest` / `Trigger.dev` / `BullMQ`) streaming worksheets in chunks, run chunked `commit_import` batches with resumable progress polling/SSE, and partition `import_row_results` by `created_at` / batch retention policies.

---

## 8. Security Architecture

- **Zero browser Supabase keys:** `SUPABASE_SECRET_KEY` and `GEMINI_API_KEY` are `server-only` (`src/config/env.ts`, `src/server/repositories/supabaseClient.ts`). Zero `NEXT_PUBLIC_*` env vars exist (enforced by `tests/ui.test.ts`).
- **RLS Lockout + Service Role Boundary:** All 4 tables enable RLS with zero policies and `revoke all ... from anon, authenticated`.
- **Session, CSRF & Security Headers:** `HttpOnly`, `SameSite=Lax`, `Secure` (in prod) HS256 JWT cookies, `assertSameOrigin` host checks on all mutating endpoints, `poweredByHeader: false`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: same-origin`.
- **Formula & Prompt Injection Defenses:** Every exported `.xlsx` cell writes explicit SheetJS type `"s"` (`buildStringSheet` in `src/server/excel/export.ts`) neutralizing `=cmd`, `+`, `-`, `@` payloads; untrusted spreadsheet text cannot override `responseSchema` + Zod validation or inject values outside `ALLOWED_STATE_NAMES`.

---

## 9. Local Setup, Commands & Testing

### Prerequisites & Setup
1. **Install dependencies** (Node.js 22+):
   ```bash
   npm install
   ```
2. **Apply Supabase SQL migrations** in order in the Supabase Dashboard → **SQL Editor**:
   - [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql)
   - [`supabase/migrations/0002_user_isolation.sql`](supabase/migrations/0002_user_isolation.sql)
3. **Configure Gmail SMTP & OTP Templates** (optional if testing Password auth with confirmed users, required for Email OTP):
   - Follow [`docs/supabase-smtp-setup.md`](docs/supabase-smtp-setup.md) using [`supabase/templates/confirm-signup-otp.html`](supabase/templates/confirm-signup-otp.html) and [`supabase/templates/magic-link-otp.html`](supabase/templates/magic-link-otp.html).
4. **Configure `.env.local`** (copy from [`.env.example`](.env.example); never commit):
   ```text
   SESSION_SECRET=       # >= 32 random characters
   SUPABASE_URL=
   SUPABASE_SECRET_KEY=
   GEMINI_API_KEY=
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
5. **Run locally:**
   ```bash
   npm run dev
   # or production build & server:
   npm run build && npm run start
   ```

### Verification Commands

| Command | Scope | Coverage |
|---|---|---|
| `npm run lint` | ESLint | Strict Next.js & TypeScript lint rules |
| `npm run typecheck` | `tsc --noEmit` | Full strict TypeScript check |
| `npm test` | `tsx --test tests/*.test.ts` | **43 tests** covering rules `FR-01`–`FR-20`, all 3 assignment sample files, Excel edge/1904 cases, export safety, LLM/fallback/retry contracts, multi-user repo/API gates, UI metadata wiring, and adversarial suites |
| `npm run build` | `next build` | Production Turbopack build (`16` routes + proxy) |
| `npm run test:db` | `tsx tests/database.integration.ts` | Live Supabase round-trip, double `commit_import` dedupe, User A vs User B isolation, `clearSuppliers` scoping, and RLS check |
| `npm run test:llm` | `tsx tests/gemini.integration.ts` | Live Gemini `v2` header/shape mapping, prompt-injection immunity, state/GST-code/city resolution, and bad-key fallback disclosure |

---

## 10. Test Sign-In Details

Use `/signup` (email + password + 6-digit Gmail OTP) or Supabase **Authentication → Users** to create/confirm a dedicated test account and include its credentials in your evaluation email. **Never commit credentials or secrets to Git.**
