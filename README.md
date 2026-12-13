# OneCliq Supplier Bulk Import

Bulk Excel (`.xlsx`) supplier import tool built with Next.js 16 (App Router, strict TypeScript), Supabase Postgres, SheetJS (`xlsx` 0.20.3), and the Google Gemini API (`@google/genai`).

- **Author:** Dhanush _(add full surname before final email submission)_
- **Submission Date:** 14 December 2026

---

## 1. Architecture

```mermaid
flowchart LR
  U[Browser] -->|HTTPS + HttpOnly session cookie| P[src/proxy.ts]
  P --> A[Next.js App Router & API Routes]
  A --> S[src/server/services/importFile.ts]
  S --> X[src/server/excel/read.ts]
  S --> M[src/server/llm/mapping.ts & categories.ts]
  S --> V[src/lib/import/rules.ts & dedupe.ts]
  M -->|masked samples| G[Gemini API]
  M --> C[(llm_mapping_cache)]
  S -->|commit_import RPC| D[(Supabase Postgres)]
  A --> E[src/server/excel/export.ts]
  E --> D
```

### Layer Boundaries
- `src/app/` — UI pages (`/login`, `/signup`, `/`, `/suppliers`) and HTTP route handlers (`POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/otp/send`, `POST /api/auth/otp/verify`, `POST /api/auth/logout`, `GET /api/meta`, `POST /api/imports`, `GET /api/imports/latest`, `GET /api/imports/[id]`, `GET /api/imports/[id]/export`, `GET /api/suppliers`, `DELETE /api/suppliers`).
- `src/server/services/` — Import orchestration and report building.
- `src/lib/import/` — Pure, network-free, database-free cleaning, normalisation, validation (`FR-01`–`FR-20`), and in-file deduplication.
- `src/server/repositories/` — Sole database layer (`server-only` Supabase client).
- `src/server/llm/` — Sole Gemini integration, mapping cache lookup, rate-limit retry logic, and deterministic fallback.

---

## 2. LLM Model, Responsibilities, and Rate-Limit Handling

- **Model:** Google Gemini via `@google/genai`, configured by `GEMINI_MODEL` (default `gemini-3.5-flash-lite`).
- **What the LLM decides:**
  1. Locating the header row (within the first 30 rows) and mapping messy/renamed headers to `src/config/template.ts` keys (`once` per unique header signature).
  2. Resolving distinct unknown `state` strings left over after deterministic alias matching (`at most once` per file), strictly constrained to the 8 values in `Allowed state` or `null`.
- **What deterministic code decides:**
  - All trimming, placeholder handling (`NA`, `N/A`, `-`, `nil`, `none`), date parsing, payment terms (`credit_days`), mobile normalisation (`+91XXXXXXXXXX`), email lowercasing, GSTIN/PAN format & cross-column checks, duplicate detection (`dedupe_key`), row status (`imported` / `not_imported` / `skipped`), and error reason text.
  - The LLM never invents or edits a GSTIN, PAN, mobile number, email, or supplier name.
- **Rate limits & fallback:**
  - Validated column mappings are cached in `llm_mapping_cache` by SHA-256 of the normalised header signature, model ID, prompt version, and template version.
  - HTTP `429` responses honour the server retry delay up to **2 retries** and **30 seconds** total wait; daily-quota errors are not retried.
  - Invalid JSON/schema output is retried once with the validation error, then falls back to `src/server/llm/fallback.ts`.
  - Whenever fallback is used, both the UI and exported Excel (`Import Info` sheet) explicitly state: **`Columns were matched without AI`**.
- **Privacy note:** At most 20 sample data rows are sent for header mapping after `maskSample` masking. Google may use free-tier Gemini API inputs to improve its products; avoid uploading real sensitive production PII on the free tier.

---

## 3. Key Assumptions

- **Format-only GSTIN check (`Field rules` R4):** Validates the 15-character structure (`2-digit state + 10-char PAN + entity + Z + check char`) after uppercasing and stripping spaces/hyphens, without rejecting synthetic mod-36 check characters.
- **Duplicate supplier identity (`FR-14` / `FR-15`):** Normalised `gstin` (uppercase, spaces/hyphens removed) is the unique `dedupe_key`. In-file duplicates become `not_imported`; suppliers already stored in `suppliers` become `skipped` (`Already imported: this supplier is already in the table`).
- **Dates & Timezone (`FR-10`, `FR-11`, `FR-20`):** Ambiguous text dates such as `05/03/2026` use Indian day-first convention (`DD/MM/YYYY`). `"Today"` is computed in `Asia/Kolkata` (IST), independent of server timezone. `1904` workbooks add `1462` days to Excel serials.
- **File boundaries:** `.xlsx` only, max **4 MB** (below Vercel's 4.5 MB limit) and max **5,000 rows** per workbook (rejects rather than truncating).

---

## 4. What Works & Current Limits

### Works
- End-to-end authentication (`timingSafeEqual` + HS256 JWT `HttpOnly` cookie + `src/proxy.ts` + per-route `requireSession()`).
- In-memory `.xlsx` parsing with ZIP `50 4B` signature check, 1904 date support, leading-zero formatted cell text, `> 15`-digit precision-loss rejection, hidden/empty sheet reporting, and 1-based Excel row numbers.
- Full `FR-01`–`FR-20` rule engine, multi-sheet processing, in-file & DB-level atomic deduplication via Postgres `commit_import`, string-only `.xlsx` export (`=cmd` safe), and `Clear table` confirmation flow.
- Responsive UI (`/login`, `/`, `/suppliers`) fetching all column headings and limits dynamically from `GET /api/meta`.

### Known Limits & Scaling Beyond 100k Rows
- Workbooks over 4 MB or 5,000 rows are rejected synchronously (to keep Vercel Hobby route handlers within memory and 60s timeout limits). For 100,000+ rows, uploads should move to direct-to-object-storage signed URLs processed by a background queue worker with chunked `commit_import` batches and partitioned `import_row_results`.
- Authentication uses Supabase Auth (email + password + 6-digit email OTP) with a shared `suppliers` workspace table (per-tenant row ownership is not enabled).

---

## 5. Security Notes

- **Zero Supabase keys in browser:** `src/server/repositories/supabaseClient.ts` imports `server-only` and uses `SUPABASE_SECRET_KEY`. All 4 tables enable RLS with zero `anon`/`authenticated` policies.
- **CSRF & Header hardening:** Mutating requests validate `Origin` against host (`assertSameOrigin`). `next.config.ts` disables `X-Powered-By` and sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: same-origin`.
- **Formula injection defense:** `src/server/excel/export.ts` writes every cell with explicit SheetJS type `"s"` so strings starting with `=`, `+`, `-`, or `@` never execute as formulas.
- **Prompt injection defense:** Cell text is marked untrusted in system instructions, constrained by `responseSchema` + Zod, and checked against `ALLOWED_STATE_NAMES`.

---

## 6. How to Run Locally

1. **Prerequisites:** Node.js 22+ and a Supabase project + Google AI Studio API key.
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Database & Email OTP setup:**
   - Run [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql) in the Supabase SQL Editor.
   - Follow [docs/supabase-smtp-setup.md](docs/supabase-smtp-setup.md) to configure Gmail SMTP and paste the `{{ .Token }}` templates from `supabase/templates/` into Supabase Auth.
4. **Configure environment variables:** Copy `.env.example` to `.env.local` and fill in values (never commit `.env.local`):
   ```text
   SESSION_SECRET=       # >= 32 random characters
   SUPABASE_URL=
   SUPABASE_SECRET_KEY=
   GEMINI_API_KEY=
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
5. **Run dev or production server:**
   ```bash
   npm run dev
   # or:
   npm run build && npm run start
   ```

---

## 7. Test Instructions

Run the offline verification suite (lint, strict typecheck, 36 unit/contract/sample/adversarial tests, production build):

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

With `.env.local` configured against live Supabase and Gemini:

```bash
npm run test:db    # Round-trip all template columns, double commit_import, RLS check
npm run test:llm   # Live Gemini mapping/state call + bad-key fallback disclosure
```

---

## 8. Test Sign-In Details

Create a verified account on `/signup` (using email + password + Gmail-delivered 6-digit OTP) or register a test account in Supabase Authentication → Users, and share those test sign-in credentials in the submission email (never commit credentials to Git).
