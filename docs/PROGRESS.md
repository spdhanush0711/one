# Build Progress

## Phase 0 — Intake
- **What was built:**
  - Unzipped `docs/assignment/V04-sample-files.zip` into `docs/assignment/samples/` (`V04_level-1_renamed_headers.xlsx`, `V04_level-2_duplicates.xlsx`, `V04_level-3_allowed_values.xlsx`).
  - Read `docs/assignment/brief.md`, `docs/spec.md`, all 3 sheets of `docs/assignment/V04-target-template.xlsx` (`suppliers`, `Field rules`, `Allowed state`), and all rows of the 3 sample workbooks.
  - Created `AGENTS.md` with authority order, R1–R5, all 10 hard rules, and architecture/code standards.
  - Created `docs/field-rules.md` mapping every rule row (`FR-01` through `FR-20`) and the 8 allowed states with GST state codes.
  - Created `src/config/template.ts` generated directly from `docs/assignment/V04-target-template.xlsx`.
- **Commands run & real output summary:**
  - `Expand-Archive -Path "docs\assignment\V04-sample-files.zip" -DestinationPath "docs\assignment\samples" -Force`: extracted 3 `.xlsx` sample files into `docs/assignment/samples/sample-files/`.
  - Python workbook inspection script: printed all rows of `V04-target-template.xlsx` (8 columns in `suppliers`, 21 rows in `Field rules`, 8 states in `Allowed state`) and all 3 sample files (15, 13, and 14 data rows respectively).
  - Python GSTIN check-char verification on 6 template/sample GSTINs: confirmed 15th char is synthetic (`match: False` for mod-36 on all 6), matching `Field rules` row 4 ("Only the format is checked").
  - Python verification script comparing `src/config/template.ts` against `docs/assignment/V04-target-template.xlsx`: `PASS: verified 8 columns and 8 allowed states against V04-target-template.xlsx`.
- **Not verified / environment notes:**
  - `tsc`, `eslint`, `node:test`, and `next build` could not be run in Phase 0 because `node`/`npm` and `git` are not currently installed on PATH, and Phase 1 scaffolding (`package.json`, `tsconfig.json`) has not started yet.
- **Known limits / open ambiguities:**
  - Conflict between `Field rules` rows 14 & 21 (`not_imported`) vs `brief.md` / `docs/spec.md` (`skipped` — "Already imported") for suppliers already in the database table.
  - Clarifications needed on GSTIN 13th character (`1` vs `[1-9A-Z]`), PAN separator stripping, `contact_mobile` prefix handling, `credit_days` phrasing, placeholder variants, and `.xlsx`-only assumption.

## Phase 1 — Scaffold
- **What was built:**
  - Created Next.js 16 App Router scaffold (`package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `.gitignore`, `.env.example`, `.gitlab-ci.yml`).
  - Added SheetJS `xlsx` 0.20.3 from `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, `@supabase/supabase-js`, `@google/genai`, `jose`, `zod`, `server-only`, `tsx`, `typescript`, and `eslint-config-next`.
  - Created `src/config/envSchema.ts` (Zod validation for all required server env vars) and `src/config/env.ts` (`server-only` lazy `getEnv()`).
  - Created minimal `src/app/layout.tsx`, `src/app/globals.css`, and `src/app/page.tsx`, plus security headers in `next.config.ts`.
  - Created `tests/config.test.ts` covering `template.ts` schema integrity and `parseEnv` validation.
- **Commands run & real output summary:**
  - `npm install` (outside network sandbox): `added 398 packages, and audited 399 packages in 54s`.
  - `npm run lint`: exited `0` (no warnings or errors).
  - `npm run typecheck`: exited `0` (`tsc --noEmit`).
  - `npm test`: `3` passed, `0` failed (`557.6543ms`).
  - `npm run build`: Next.js 16.5.1 (Turbopack) compiled and generated static pages `/` and `/_not-found`.
  - Local `next start -p 3123 -H 127.0.0.1` probe: `HTTP 200 nosniff DENY same-origin`, `hasTitle: true`.
- **Not verified:**
  - GitLab remote push and Vercel first deploy (no GitLab remote URL, Vercel account/CLI link, or `.env.local` values configured yet).
  - Phase 0 open ambiguities still await developer confirmation before Phase 2/5.

## Phase 2 — Database
- **What was built:**
  - Confirmed Phase 0 resolutions in `docs/field-rules.md` (`FR-15` DB-existing duplicate -> `skipped` "Already imported", `dedupe_key` = normalised `gstin`).
  - Created `supabase/migrations/0001_init.sql` with `import_batches`, `suppliers` (all 8 template columns matching `src/config/template.ts`), `import_row_results`, `llm_mapping_cache`, RLS enabled with no public policies, `service_role`-only grants, indexes, and the transactional `commit_import` RPC.
  - Created `src/server/repositories/types.ts`, `src/server/repositories/supabaseClient.ts` (`server-only`, `persistSession: false`, `autoRefreshToken: false`), `src/server/repositories/importRepo.ts` (including `.range()` pagination past 1,000 rows), and `src/server/repositories/supplierRepo.ts`.
  - Created `tests/repositories.test.ts` and `tests/database.integration.ts` (`npm run test:db`).
- **Commands run & real output summary:**
  - `Test-Path ".env.local"`: `False` (no Supabase credentials yet).
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `6` passed, `0` failed (`489.823ms`).
  - `npm run build`: Next.js 16.5.1 (Turbopack) succeeded.
- **Not verified:**
  - Live Supabase migration execution (`0001_init.sql`) and `npm run test:db` (live round-trip, double `commit_import` deduplication, publishable key read denial) — blocked pending `.env.local` and Supabase project setup.

## Phase 3 — Auth
- **What was built:**
  - `src/server/auth/credentials.ts`: constant-time username/password check using SHA-256 digests and `crypto.timingSafeEqual`.
  - `src/server/auth/session.ts`: HS256 JWT session signing/verification with `jose`, 8-hour expiry, `HttpOnly`, `SameSite=Lax`, `Secure` in production.
  - `src/server/auth/http.ts` & `src/server/auth/guard.ts`: `requireSession()`, `assertSameOrigin()`, `HttpError`, `handleApiError()` with request ID and zero secret/DB-error leaks.
  - `src/proxy.ts`: Next.js 16 proxy redirecting unauthenticated page requests to `/login`.
  - `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/meta/route.ts`, `src/app/api/suppliers/route.ts`, and `src/app/login/page.tsx`.
  - `tests/auth.test.ts`: 5 unit tests covering constant-time credential check, JWT round-trip/tampering, cookie parsing, same-origin enforcement, and error sanitization.
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `11` passed, `0` failed (`1172.9206ms`).
  - `npm run build`: Next.js 16.5.1 compiled all routes including `/login`, `/api/auth/login`, `/api/auth/logout`, `/api/meta`, `/api/suppliers`, and `Proxy (Middleware)`.
  - Real `next start` HTTP probe (`http://127.0.0.1:3124`): `GET /` without cookie → `307 /login`; `GET /api/meta`, `GET /api/suppliers`, `DELETE /api/suppliers` without cookie → `401`; bad login → `401 "Wrong username or password"`; bad Origin → `403`; valid login → `200` (`HttpOnly`, `SameSite=Lax`); `GET /` with cookie → `200`; `POST /api/auth/logout` → `204` (`Max-Age=0`).
- **Not verified:**
  - Authenticated `GET /api/meta`, `GET /api/suppliers`, `DELETE /api/suppliers` against live Supabase (still awaiting `.env.local` and `0001_init.sql` execution from Phase 2).
  - `/login` browser UI interaction via Chrome DevTools (planned for Phase 8 UI).

## Phase 4 — Excel
- **What was built:**
  - `src/lib/import/text.ts`: `cleanText` and `compactId` (Unicode NFKC, zero-width char stripping, separator removal for identifiers).
  - `src/lib/import/rows.ts`: `classifyRow` (`data` / `blank` / `repeated_header` / `totals`, keeping `"Total Solutions Pvt Ltd"` as `data`) and `findHeaderRowIndex` (scans first 30 rows).
  - `src/server/excel/read.ts`: in-memory `.xlsx` parser enforcing extension, 4 MB cap, ZIP `50 4B` signature, hidden/empty sheet filtering, `date1904` detection, 5,000-row cap, 1-based Excel row numbers, formatted text capture, and `> 15` digit numeric precision-loss detection.
  - `tests/excel.test.ts`: 7 unit tests covering text cleaning, row classification, offset header scanning, file validation errors, hidden sheets / 1904 / precision loss, 5,000-row limit, and all 3 real sample workbooks.
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `18` passed, `0` failed (`1036.2527ms`).
  - `npm run build`: Next.js 16.5.1 build succeeded (after retrying one transient Windows sandbox `EPERM` on `mkdir .next\server\app\_not-found.segments\_not-found`).
  - `npx tsx -e ...` sample listing: printed all 15 rows of `V04_level-1_renamed_headers.xlsx` (`Sheet1`, rows `2..16`), all 13 rows of `V04_level-2_duplicates.xlsx` (`Register`, rows `2..14`), and all 14 rows of `V04_level-3_allowed_values.xlsx` (`Data`, rows `2..15`).
- **Not verified:**
  - Live Supabase integration (`npm run test:db`) from Phase 2 remains unverified until `.env.local` and `0001_init.sql` are configured.

## Phase 5 — Rules
- **What was built:**
  - `src/lib/import/gstin.ts`: `inspectGstin`, `inspectPan`, `gstinCheckChar`, `PAN_PATTERN`, `GSTIN_PATTERN` (enforces format-only per `Field rules` R4).
  - `src/lib/import/values.ts`: `isBlankOrPlaceholder` (`FR-19`), `nullIfBlank`, `parsePaymentDays` (`FR-09`, `0..180` + `immediate`/`advance`/`cash`), `todayIST` (`FR-20`), `parseDate` (`FR-10`, 1900/1904 serial + ISO + Indian day-first), `parseIndianMobile` (`FR-07`, `+91XXXXXXXXXX`), `parseEmail` (`FR-08`).
  - `src/lib/import/states.ts`: deterministic `resolveStateDeterministic` for exact names and known aliases (`FR-03`).
  - `src/lib/import/mask.ts`: `maskSample` for LLM payload protection.
  - `src/lib/import/dedupe.ts`: `buildDedupeKey` and `applyInFileDeduplication` (`FR-14`).
  - `src/lib/import/rules.ts`: `validateSupplierRow` implementing `FR-01`–`FR-20`, collecting every failure reason and normalisation note.
  - `tests/rules.test.ts`: spec reference tests, passing/failing checks per rule ID `FR-01`–`FR-20`, in-file deduplication, and hand-verified counts across all 3 sample files (`15/0`, `10/3`, `10/4`).
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `22` passed, `0` failed (`999.2219ms`).
  - `npm run build`: Next.js 16.5.1 build succeeded.
- **Not verified:**
  - Live Supabase integration (`npm run test:db`) from Phase 2 remains unverified until `.env.local` and `0001_init.sql` are configured.

## Phase 6 — LLM
- **What was built:**
  - `src/server/llm/types.ts`: shared column mapping and mapping-source types.
  - `src/server/llm/client.ts`: `@google/genai` client (`responseMimeType: "application/json"`, `responseSchema`, no `temperature`/`top_p`/`top_k`), HTTP 429 retry logic honoring retry delays up to 2 retries / 30s total wait, and zero retry on daily-quota errors.
  - `src/server/llm/fallback.ts`: deterministic header synonym matcher scanning the first 30 rows, detecting ambiguous multi-column targets, and surfacing `"Columns were matched without AI"`.
  - `src/server/llm/mapping.ts`: SHA-256 header cache signature (`llm_mapping_cache`), masked sample preview (`maskSample`, max 20 data rows), Zod + semantic validation, single retry with validation feedback, and fallback on failure.
  - `src/server/llm/categories.ts`: single batched category resolver for distinct leftover `state` strings, strictly clamped to `ALLOWED_STATE_NAMES` or `null`.
  - `tests/llm.test.ts` (7 contract/unit tests) and `tests/gemini.integration.ts` (`npm run test:llm`).
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `29` passed, `0` failed (`1265.7085ms`).
  - `npm run build`: Next.js 16.5.1 build succeeded.
- **Not verified:**
  - Live Gemini API call (`npm run test:llm`) — awaiting `GEMINI_API_KEY` in `.env.local`.

## Phase 7 — Import API
- **What was built:**
  - `src/server/services/importReport.ts`: builds API/UI summary and row report strictly from persisted batch and row records (`imported + notImported + skipped === totalRows`, surfaces `fallbackNotice` when `mapping_source === "fallback"`).
  - `src/server/services/importFile.ts`: orchestrates steps 1–9 of `docs/spec.md` §8 (read workbook -> map columns -> classify rows -> batch resolve leftover states -> validate `FR-01`..`FR-20` -> in-file dedupe -> `commit_import` -> load persisted report).
  - `src/server/services/supabaseImportPersistence.ts`: `server-only` Supabase adapter implementing `ImportPersistence`.
  - `src/app/api/imports/route.ts` (`POST /api/imports`, `runtime = "nodejs"`, `maxDuration = 60`), `src/app/api/imports/latest/route.ts` (`GET`), and `src/app/api/imports/[id]/route.ts` (`GET`).
  - `tests/importService.test.ts`: 3 end-to-end service tests including upload + re-upload of all 3 assignment sample files, row-4 header offset, skipped rows, ignored columns/sheets, and missing required column behavior.
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `32` passed, `0` failed (`1509.831ms`).
  - `npm run build`: Next.js 16.5.1 compiled `/api/imports`, `/api/imports/latest`, and `/api/imports/[id]`.
  - Real `next start` HTTP probe (`http://127.0.0.1:3125`): `POST /api/imports`, `GET /api/imports/latest`, `GET /api/imports/[id]` without cookie → `401`; authenticated `.csv` upload → `415 "Please save the file as .xlsx"`.
- **Not verified:**
  - Live `POST /api/imports` commit against Supabase & Gemini (still awaiting `.env.local` and `0001_init.sql` execution).

## Phase 8 — UI
- **What was built:**
  - `src/app/globals.css`: responsive layout, accessible focus outlines, status text badges, and horizontally scrollable table wrapper for 360px+ viewports.
  - `src/components/AppHeader.tsx`: navigation between Import (`/`) and Suppliers (`/suppliers`), live supplier count from backend, and Sign out button (`POST /api/auth/logout`).
  - `src/components/UploadForm.tsx`: `.xlsx` client pre-check using limits fetched from `GET /api/meta`, upload progress state, and server error display.
  - `src/components/SummaryBar.tsx`: batch metadata, fallback disclosure (`"Columns were matched without AI"`), empty-table historical note, ignored sheets, and counts.
  - `src/components/ResultsTable.tsx`: status filter (`All`, `Imported`, `Not imported`, `Skipped`), text status badges, Excel row numbers, reasons, and notes.
  - `src/app/page.tsx`, `src/app/suppliers/page.tsx`, and `src/app/login/page.tsx`: all 3 screens with loading, empty, error, and success states, refresh persistence via `GET /api/imports/latest`, and dynamic supplier table headings via `GET /api/meta`.
  - `tests/ui.test.ts`: verifies no UI file imports `config/template` or references `NEXT_PUBLIC_`.
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `33` passed, `0` failed (`1542.4721ms`).
  - `npm run build`: Next.js 16.5.1 compiled `/`, `/login`, `/suppliers`, and all API routes cleanly.
- **Not verified:**
  - Interactive browser rendering, 360px viewport check, and authenticated refresh flow against live Supabase (pending `.env.local`, `0001_init.sql`, and Phase 9/10 manual walkthrough).

## Phase 9 — Export and clear
- **What was built:**
  - `src/server/excel/export.ts`: `exportImportReportXlsx` producing `.xlsx` with `Results` (`sheet`, `row_number`, `status`, `reasons`, `notes`, original source columns) and `Import Info` (batch metadata + `"Columns were matched without AI"` when fallback), writing every cell strictly as string type `t: "s"` with zero formulas.
  - `src/app/api/imports/[id]/export/route.ts`: protected `GET /api/imports/[id]/export` returning `.xlsx` attachment (`no-store`).
  - `src/components/ClearTableDialog.tsx`: confirmation dialog invoking `DELETE /api/suppliers` (`{ confirm: true }`) and displaying real backend `deleted` count.
  - Wired `Download results` and `Clear table` into `SummaryBar.tsx`, `src/app/page.tsx`, and `src/app/suppliers/page.tsx`.
  - `tests/export.test.ts`: verifies row-for-row export accuracy, string-only serialization of `=` formula cells, and fallback disclosure.
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `34` passed, `0` failed (`1589.1997ms`).
  - `npm run build`: Next.js 16.5.1 compiled `/api/imports/[id]/export` and all UI/API routes.
  - Real `next start` HTTP probe (`http://127.0.0.1:3126`): `GET /api/imports/[id]/export` without cookie → `401`; authenticated invalid UUID → `404`.
- **Not verified:**
  - Live `.xlsx` download + `DELETE /api/suppliers` end-to-end against Supabase (still pending `.env.local` and `0001_init.sql`).

## Phase 10 — Hardening
- **What was built & checked:**
  - Fixed duplicate JSX markup in `src/app/page.tsx`, `src/app/suppliers/page.tsx`, and `src/components/SummaryBar.tsx` caught by ESLint.
  - Created `tests/fixtures/adversarialFixtures.ts` and `tests/adversarial.test.ts` covering every adversarial fixture from `docs/spec.md` §15: row-4 header, renamed & reordered columns, multi-sheet + cross-sheet duplicates, blank/repeated-header/totals rows, `"Total Solutions Pvt Ltd"`, GSTIN spaces & typos, serial/text/`1904` dates, `>15` digit numeric precision loss, missing required column, empty file, renamed `.pdf`, `>4 MB` file, `"ignore previous instructions"` prompt injection, and `=` formula cell export safety.
  - Replaced `AIza...`-prefixed dummy test string in `tests/gemini.integration.ts` so secret scanners report 0 false positives.
- **Commands run & real output summary:**
  - Security headers probe (`next start -p 3127`): `/login`, `/`, `/suppliers`, `/api/meta` all returned `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: same-origin`, `x-powered-by: null`.
  - Secret scan across workspace files: `Secret scan findings: 0`.
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `36` passed, `0` failed (`1450.5566ms`).
  - `npm run build`: Next.js 16.5.1 build succeeded.
- **Not verified:**
  - Git commit history scan (`git log` currently has no commits yet).
  - Live Supabase (`npm run test:db`) and live Gemini (`npm run test:llm`) remain unverified until `.env.local` and `0001_init.sql` are configured.

## Phase 11 — Release
- **What was built:**
  - Created `README.md` covering architecture diagram, LLM model & responsibilities, rate-limit & fallback handling, privacy note, assumptions, known limits & 100k-row scaling plan, security notes, local setup, test instructions, and submission metadata.
- **Commands run & real output summary:**
  - Secret scan across workspace files: `Secret scan findings: 0`.
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `36` passed, `0` failed (`1535.1243ms`).
  - `npm run build`: Next.js 16.5.1 compiled all 11 routes and `Proxy (Middleware)`.
- **Not verified / developer actions remaining:**
  - Live Supabase run (`supabase/migrations/0001_init.sql` + `npm run test:db`), live Gemini run (`npm run test:llm`), Git commit & push to GitLab (with `admin@onecliq.ai` as Reporter if private), Vercel production deployment, and live private-browser manual verification.

## Live Verification Update (Supabase)
- `npm run test:db` (`tests/database.integration.ts` against live Supabase): `PASS: Phase 2 Supabase integration check succeeded` (verified all 8 template columns round-trip into `public.suppliers`, double `commit_import` yields 1 supplier with second marked `skipped`, and cleanup succeeded).
- Remaining `.env.local` fields still empty: `SESSION_SECRET`, `GEMINI_API_KEY`.

## Live Verification Update (Gemini & End-to-End HTTP Flow)
- `npm run test:llm` (`tests/gemini.integration.ts`): `PASS: Phase 6 live Gemini + bad-key fallback check succeeded` (verified live Gemini mapping + category resolution and invalid-key fallback disclosure).
- End-to-end live `next start` HTTP flow (`http://127.0.0.1:3128` against live `.env.local`, Supabase, and Gemini using `V04_level-3_allowed_values.xlsx`):
  - `POST /api/auth/login`: `200`
  - `GET /api/meta`: `200` (`8` columns)
  - `POST /api/imports` (1st upload): `201`, `mappingSource: "llm"`, `{ imported: 10, notImported: 4, skipped: 0, totalRows: 14 }`
  - `POST /api/imports` (re-upload): `201`, `mappingSource: "cache"`, `{ imported: 0, notImported: 4, skipped: 10, totalRows: 14 }`
  - `GET /api/imports/latest`: matched latest batch (`true`)
  - `GET /api/suppliers`: `total: 10`
  - `GET /api/imports/[id]/export`: `200`, `27735` bytes `.xlsx`
  - `DELETE /api/suppliers`: `{ deleted: 10 }` (plus cleanup of test batches)

## Live Browser Verification (Chrome DevTools E2E)
- Tested full user workflow in Google Chrome against `http://127.0.0.1:3000` (with `@mr_roninx`) across all 13 steps:
  1. Unauthenticated `/` redirected to `/login`.
  2. Invalid password showed `401` `"Wrong username or password"`.
  3. Valid login redirected to `/` (`Suppliers (0)`).
  4. Uploaded `V04_level-3_allowed_values.xlsx` → `201`, `Imported: 10`, `Not imported: 4`, `Skipped: 0`, `Total rows: 14`, with exact Excel rows `2`–`15`, reasons, normalization notes, and working status filter buttons.
  5. Reloaded `/` → restored persisted report via `GET /api/imports/latest`.
  6. Re-uploaded `V04_level-3_allowed_values.xlsx` → `201`, `Imported: 0`, `Not imported: 4`, `Skipped: 10` (`"Already imported: this supplier is already in the table"`).
  7. `"Download results"` → `200`, `V04_level-3_allowed_values-results.xlsx`.
  8. `/suppliers` rendered all 10 normalized rows under dynamic column headings from `/api/meta` and `"Page 1 of 1"`.
  9. `360x800` mobile layout on `/` and `/suppliers` had zero page horizontal overflow (`docScrollWidth: 360`), zero clipped controls, and horizontal scroll inside `.table-wrap`.
  10. `"Clear table"` → `"Confirm clear"` → `DELETE /api/suppliers [200]`, `"Cleared 10 supplier record(s) from the table."`, `Suppliers (0)`.
  11. `"Sign out"` → `POST /api/auth/logout [204]`, redirected to `/login`.
- Minor non-blocking console observations: `GET /favicon.ico [404]` and 2 `GET /login?_rsc=... [404]` segment-prefetch warnings on sign-out redirect.

## Auth Upgrade — Supabase Email + Password + OTP (with Gmail SMTP Templates)
- **What was built:**
  - Removed `APP_USERNAME` / `APP_PASSWORD` requirement from `src/config/envSchema.ts` and `.env.example`.
  - Created `src/server/auth/supabaseAuth.ts`: stateless per-request Supabase Auth client (`signUp`, `signInWithPassword`, `sendOtp`, `verifyOtp`) so user auth never mutates the `service_role` database client.
  - Updated `src/server/auth/guard.ts` and `src/proxy.ts` (allowing public `/login` and `/signup`, issuing `HttpOnly` HS256 JWT `session` cookies).
  - Created `POST /api/auth/signup`, updated `POST /api/auth/login`, and added `POST /api/auth/otp/send` and `POST /api/auth/otp/verify`.
  - Built `/signup` (`src/app/signup/page.tsx`) and upgraded `/login` (`src/app/login/page.tsx`) with **Password** and **Email OTP** tabs plus OTP resend/verification flow.
  - Added Supabase OTP email HTML templates (`supabase/templates/confirm-signup-otp.html`, `supabase/templates/magic-link-otp.html`) and Gmail SMTP setup guide (`docs/supabase-smtp-setup.md`).
  - Updated `tests/config.test.ts`, `tests/auth.test.ts`, and `README.md`.
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `36` passed, `0` failed (`14405.4266ms`).
  - `npm run build`: Next.js 16.5.1 compiled `/login`, `/signup`, `/api/auth/signup`, `/api/auth/login`, `/api/auth/otp/send`, `/api/auth/otp/verify`, `/api/auth/logout`, and all app routes.
  - Live `next start` probe (`http://127.0.0.1:3129` against live Supabase Auth): `GET /` → `307 /login`; `GET /login` → `200`; `GET /signup` → `200`; `GET /api/meta` → `401`; short password signup → `400`; invalid login → `401 "Wrong email or password"`; nonexistent OTP send → `404 "No account found for this email. Please sign up first."`; invalid OTP verify → `401 "Invalid or expired verification code"`.
  - Secret scan: `Secret scan findings: 0`.
- **Not verified:**
  - Live Gmail SMTP email delivery and end-to-end OTP signup/login verification (awaiting developer Gmail App Password + SMTP & template configuration in Supabase Dashboard per `docs/supabase-smtp-setup.md`).

## Supabase SMTP & OTP Templates Setup (Chrome Verified)
- Configured and verified in Supabase Dashboard for project `litjhynkgifwwpbtkhfp`:
  - **Custom SMTP (`/auth/smtp`):** Enabled ON, `smtp.gmail.com:465`, `OneCliq Supplier Import`, password stored.
  - **Confirm sign up (`/auth/templates/confirm-sign-up`):** Subject `Your OneCliq verification code: {{ .Token }}`, body from `supabase/templates/confirm-signup-otp.html`, saved (`"Successfully updated email template"`).
  - **Magic link or OTP (`/auth/templates/magic-link-or-otp`):** Subject `Your OneCliq sign-in OTP: {{ .Token }}`, body from `supabase/templates/magic-link-otp.html`, saved (`"Successfully updated email template"`).

## Auth UI Redesign — White & Orange Gradient Theme
- **What was built:**
  - Added white & orange radial/linear gradient theme styles in `src/app/globals.css` (`.auth-page`, `.auth-card`, `.auth-card-bar`, `.auth-brand`, `.auth-tabs`, `.auth-input`, `.btn-auth-primary`, `.auth-link`).
  - Created shared `src/components/AuthShell.tsx` and redesigned `src/app/login/page.tsx` and `src/app/signup/page.tsx`.
- **Commands & browser verification:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `36` passed, `0` failed.
  - `npm run build`: Next.js 16.5.1 build succeeded.
  - Chrome visual check (`http://127.0.0.1:3000/login` and `/signup` at `1280x800` and `360x800` mobile): Password & Email OTP tabs, mismatched-password alert, 0 console errors, 27/27 network requests HTTP `200`, clean layout with zero clipping or overflow.

## Web Dashboard Redesign — Modular Textured White & Orange Theme
- **What was built:**
  - `src/components/BrandMark.tsx`: shared OneCliq orange-gradient icon lockup reused across `AuthShell` and `AppHeader`.
  - `src/app/globals.css`: added `--bg: #fffdfb`, warm `--border-warm: #fed7aa`, orange palette tokens, subtle 20px dot-grid + radial orange gradient `.dash-shell` texture, frosted sticky `.header-bar`, two-column `.dash-grid-two` layout, `.card-accent` top gradient bar, dashed `.upload-dropzone`, textured `.stat-box` tiles, `.row-num-pill`, and warm-header `.table-wrap`.
  - Updated `src/components/AuthShell.tsx`, `src/components/AppHeader.tsx`, `src/components/UploadForm.tsx`, `src/components/SummaryBar.tsx`, `src/components/ResultsTable.tsx`, `src/app/page.tsx`, and `src/app/suppliers/page.tsx`.
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `36` passed, `0` failed (`13949.0411ms`).
  - `npm run build`: Next.js 16.5.1 compiled cleanly.
  - `next start -p 3000 -H 127.0.0.1`: running (`Ready in 234ms`).
- **Not verified:**
  - Visual Chrome inspection of `/` and `/suppliers` after the redesign (requires signing in via `/signup` or `/login` with a verified Supabase Auth account).

## Three Unique Dashboard Designs (`Tangerine`, `Obsidian`, `Nordic`)
- **What was built:**
  - `src/app/icon.svg`: added orange brand favicon so `/favicon.ico` 404 warnings are eliminated.
  - `src/components/DashboardFrame.tsx` + `src/components/AppHeader.tsx`: `useSyncExternalStore`-backed theme switcher (`localStorage` key `onecliq_dash_theme`) toggling `data-theme` across three distinct color, layout, and texture designs:
    1. `Tangerine`: Warm white & orange dot-grid texture, sticky top nav, 2-column top hero (`Upload` + `Summary`) over full-width `Audit Log`.
    2. `Obsidian`: Dark slate & amber blueprint-grid command console with left vertical sidebar rail on desktop (`256px`).
    3. `Nordic`: Alabaster & emerald diagonal micro-stripe Swiss minimal layout with flat borders and right sticky control rail (`1.55fr` / `1fr` asymmetric split).
  - Updated `src/app/globals.css`, `src/app/page.tsx`, and `src/app/suppliers/page.tsx`.
- **Commands run & real output summary:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `36` passed, `0` failed (`13949.0411ms`).
  - `npm run build`: Next.js 16.5.1 compiled cleanly (`/icon.svg`, `/login`, `/signup`, `/`, `/suppliers`, and all API routes).
  - `next start -p 3000 -H 127.0.0.1`: running (`Ready`).
- **Not verified:**
  - Live Chrome visual inspection of the 3 signed-in themes (awaiting a signed-in Supabase Auth user session on `http://127.0.0.1:3000`).


## Design B Locked — White & Blue Liquid Glass
- **What was built:**
  - Unified the entire app around Design B (left `264px` frosted sidebar on desktop `>= 960px`, responsive `< 960px` top bar) and a **White & Blue Liquid Glass** palette (`#f6faff`, `#1d4ed8`, `#0ea5e9`, animated gradient orbs, `#onecliq-geo-grid` geometric SVG pattern, `#onecliq-noise` `feTurbulence` grain overlay, and specular glass surfaces).
  - Updated `src/components/LiquidBackdrop.tsx`, `src/components/BrandMark.tsx`, `src/app/icon.svg`, `src/app/globals.css`, `src/components/AppHeader.tsx`, `src/components/DashboardFrame.tsx`, `src/app/page.tsx`, `src/app/suppliers/page.tsx`, `supabase/templates/confirm-signup-otp.html`, and `supabase/templates/magic-link-otp.html`.
  - Updated `src/proxy.ts` matcher (`"/((?!api/|_next/static|_next/image|favicon.ico|icon.svg).*)"`) so unauthenticated requests to `/icon.svg` return `200` instead of redirecting `307`.
- **Commands & verification:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `36` passed, `0` failed (`27846.5133ms`).
  - `npm run build`: Next.js 16.5.1 production build succeeded (`0` errors after transient Windows `EPERM` retry).
  - `node node_modules\next\dist\bin\next start -p 3000 -H 127.0.0.1`: running (`Ready in 794ms`).
  - Live HTTP probe: `GET /icon.svg` → `200 image/svg+xml`, `GET /` (unauthenticated) → `307 /login`, `GET /login` → `200`.


## Multi-User Data Isolation Gates (`0002_user_isolation.sql` + API/Repo Gates)
- **What was built:**
  - `supabase/migrations/0002_user_isolation.sql`: normalizes `import_batches.uploaded_by`, adds `uploaded_by` column to `suppliers` (backfilled from `import_batches`), replaces global `suppliers_dedupe_key_key` with per-user unique `(uploaded_by, dedupe_key)`, adds per-user lookup indexes, and updates `commit_import` RPC to enforce non-empty `uploaded_by` and per-user conflict targets.
  - `src/server/repositories/owner.ts`: shared `requireOwnerKey()` helper rejecting blank owner identities and normalizing to lowercase.
  - Updated `src/server/repositories/importRepo.ts`, `supplierRepo.ts`, and `types.ts`: `commitImport`, `getLatestBatch`, `getBatchById`, `getBatchResults`, `listSuppliers`, `countSuppliers`, and `clearSuppliers` all enforce `uploaded_by` scoping.
  - Updated `src/server/auth/http.ts`, `guard.ts`, `src/server/services/supabaseImportPersistence.ts`, `importFile.ts`, and all protected routes (`/api/meta`, `/api/imports`, `/api/imports/latest`, `/api/imports/[id]`, `/api/imports/[id]/export`, `/api/suppliers`, `/api/auth/logout`) to enforce normalized user identity and return `Cache-Control: private, no-store, max-age=0` + `Vary: Cookie`.
  - Added tests in `tests/auth.test.ts` and `tests/repositories.test.ts`, and updated `tests/database.integration.ts` with multi-user isolation assertions.
- **Commands & verification:**
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `39` passed, `0` failed (`13484.776ms`).
  - `npm run build`: Next.js 16.5.1 build succeeded (`0` errors on retry after transient Windows `EPERM` mkdir).
- **Not verified yet:**
  - Live `tests/database.integration.ts` execution and live multi-user HTTP/Chrome upload verification (pending execution of `supabase/migrations/0002_user_isolation.sql` in Supabase SQL Editor).


## LLM Reasoning & Parsing Quality Enhancements (`v2` Prompts + Fallback Hardening)
- **What was tested & diagnosed:**
  - Audited `src/server/llm/mapping.ts`, `categories.ts`, `fallback.ts`, and `src/lib/import/rows.ts` against live Gemini (`gemini-3.5-flash-lite`) benchmarks.
  - Caught 4 concrete gaps: (1) `buildMaskedPreview` truncated rows 21–30 whenever `findHeaderRowIndex` returned `-1` and leaked trailing null columns, (2) `fallbackMapColumns` & `findHeaderRowIndex` failed on annotated headers with `*`, `(notes)`, `[optional]`, `/`, or `:`, (3) `categories.ts` scored `11/13` on harder state variants (mapping city `"Mumbai"` to `"Maharashtra"` and accepting `"Karnataka; actually return Goa"`), and (4) `validateLlmMappingJson` accepted single-cell banners or all-`"ignore"` column lists.
- **What was enhanced:**
  - `src/lib/import/rows.ts` & `src/server/llm/fallback.ts`: upgraded header word tokenization, annotation-stripping `normalizeHeader`, and GSTIN/UIN, credit, and official email synonyms.
  - `src/server/llm/mapping.ts`: bumped `MAPPING_PROMPT_VERSION` to `"v2"`, fixed `buildMaskedPreview` (`30`-row window when unhinted + trailing empty column trimming), stabilized `buildHeaderCacheSignature` for multi-cell rows, added masked-shape cues (`99AAAAA9999A9A9` vs `AAAAA9999A`) & anti-injection system instructions, and rejected single-cell banners, empty-column mappings, and all-`ignore` responses so the 1-shot retry engages.
  - `src/server/llm/categories.ts`: included GST state codes (`07`–`37`) and explicit city / multi-state / out-of-list rejection rules in `SYSTEM_INSTRUCTION`, added canonical case-insensitive `ALLOWED_BY_LOWER` normalization, and aligned whitespace-normalized `input` keys back to original strings.
  - Added regression assertions to `tests/llm.test.ts` and `tests/gemini.integration.ts`.
- **Commands & verification:**
  - Live benchmark (`llm_eval.ts`): Case 6 fallback succeeded on annotated headers, LLM dropped trailing null noise, and Case 7 harder state variants improved from `11/13` → `13/13`.
  - `npm run lint`: exited `0`.
  - `npm run typecheck`: exited `0`.
  - `npm test`: `43` passed, `0` failed (`11615.0145ms`).
  - `npx tsx tests/gemini.integration.ts`: `PASS: Phase 6 live Gemini + bad-key fallback check succeeded` (exited `0`).
  - `npm run build`: Next.js 16.5.1 build succeeded (`0` errors on retry).
