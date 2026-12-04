# Tasks — Fase 1 MVP (Eval harness, local-first)

Spec: `doc/spec.md` · Plan: `tasks/plan.md`
Standard verification for every task: `pnpm typecheck && pnpm lint && pnpm test` green, plus the task-specific check.
💰 = spends real money → **ask before running**.

---

## Phase 1 — Foundation

- [x] **T1: Scaffold the app + local Postgres**
  - Next.js (App Router) + TS strict + Tailwind + lucide-react with pnpm; ESLint; Vitest; `git init` + `.gitignore` (`data/`, `.env*`); `docker-compose.yml` (Postgres 16, named volume); `src/lib/env.ts` (Zod-validated, server-only); `.env.example`; base layout `lang="es"` with design tokens (neutral palette, type scale).
  - Acceptance: `docker compose up -d && pnpm dev` serves a placeholder admin shell; missing env vars fail fast with a clear message; spec "Commands" scripts exist (stubs where later).
  - Verify: `pnpm build`; sample Vitest test passes.
  - Files: `package.json`, `docker-compose.yml`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/lib/env.ts`, `.env.example`, configs.
  - Size: M · Deps: none

- [x] **T2: Database schema, migrations, seed**
  - Drizzle schema for brief tables + spec additions (`settings`, `eval_rater`, `eval_presentation`, new `video_job`/`eval_run` columns, indexes, enums); `postgres` client; `db:generate`, `db:migrate`, `db:seed` (1 agency, settings caps 50/150/5); `pnpm backup` (pg_dump + tar of `data/`).
  - Acceptance: migrations apply on an empty DB; seed idempotent; no paid calls.
  - Verify: `pnpm db:migrate && pnpm db:seed` twice; schema test for enums/uniques.
  - Files: `src/server/db/{schema,client,seed}.ts`, `drizzle.config.ts`, migrations, `scripts/backup.sh`.
  - Size: M · Deps: T1

- [x] **T3: Local storage + authenticated media route**
  - `Storage` interface (`put`, `get`, `path`, `downloadFromUrl`) with local adapter under `data/`; `/api/media/[...key]` streams files (with HTTP range for video) only to an admin session or a rater token allowed to see that file.
  - Acceptance: put → stream round-trip; unauthorised request → 401/404; path traversal rejected.
  - Verify: unit tests (adapter, traversal, auth check).
  - Files: `src/server/storage/{index,local}.ts`, `src/app/api/media/[...key]/route.ts`, tests.
  - Size: S · Deps: T1

- [x] **T4: Admin auth**
  - `/login`, password check vs `ADMIN_PASSWORD`, signed httpOnly session cookie, middleware protecting `/admin/*` and admin APIs; logout.
  - Acceptance: unauthenticated `/admin` → `/login`; wrong password shows error; session survives reload.
  - Verify: unit tests sign/verify; manual login/logout.
  - Files: `src/server/auth/session.ts`, `src/middleware.ts`, `src/app/login/page.tsx`, `src/app/(admin)/admin/layout.tsx`.
  - Size: S · Deps: T1

### ✅ Checkpoint A — Foundation
- [x] Builds, tests green, admin shell behind login, DB seeded, media route secured. Review with you. (rater access to media lands in T19)

---

## Phase 2 — Pipeline on mock (no money)

- [x] **T5: Model registry, duration mapping, cost estimate**
  - `MODEL_TARGETS` (veo31-fast, kling30, seedance25, wan27, mock) with capabilities, durations, pricing, optional `altPricing`; `mapDuration()`; `estimateCost()`.
  - Acceptance: 10 s on Veo → 8 flagged `durationMapped`; 10×4×8 s ≈ $37.50 with registry prices (≈ $46.90 after the T9/T10 price check).
  - Verify: unit tests.
  - Files: `src/server/providers/{registry,duration}.ts`, `src/server/eval/estimate.ts`, tests.
  - Size: S · Deps: T1

- [x] **T6: VideoProvider interface, mock provider, submit service**
  - Interface (`prepareInputs`, `submit`, `getStatus`, `fetchResult`); mock provider (fixture clip after a delay, can simulate failure); `submitJob()` creates `video_job` with full spec/prompt/params and `provider_request_id`.
  - Acceptance: mock submit creates a `queued` job with all reproducibility fields.
  - Verify: integration test against a test DB.
  - Files: `src/server/providers/types.ts`, `src/server/providers/mock/*`, `src/server/jobs/submit.ts`, test.
  - Size: M · Deps: T2, T3, T5

- [x] **T7: Worker — polling + idempotent finalize**
  - `pnpm worker` loop (~10 s): poll pending jobs per provider, update status, `finalizeJob()` downloads raw output to `data/`, records cost/latency/duration with guarded transitions; graceful shutdown; picks up in-flight jobs after restart.
  - Acceptance: mock job completes; killing and restarting the worker mid-job still finalizes exactly once; failures stored with error.
  - Verify: integration tests (normal, restart, two workers racing, failure).
  - Files: `src/worker/index.ts`, `src/server/jobs/{poll,finalize}.ts`, tests.
  - Size: M · Deps: T6

- [x] **T8: Postprocess with ffmpeg (logo + "Recreación virtual")**
  - `PostProcessor` interface + ffmpeg adapter run by the worker after finalize: overlay logo and label per agency `branding`; writes `output_path`, sets `done`.
  - Acceptance: fixture 8 s clip → output with same duration/size and visible overlays; label text and position from `branding`.
  - Verify: ffprobe-based test; manual look at output.
  - Files: `src/server/postprocess/{types,ffmpeg}.ts`, worker step, test, fixtures.
  - Size: M · Deps: T7

### ✅ Checkpoint B — Pipeline
- [x] Mock job runs end-to-end (submit → worker → overlay) and survives restarts. Review with you.

---

## Phase 3 — Real providers

- [x] **T9: fal adapter (Veo 3.1 Fast) + fal storage upload** 💰
  - Done. Real 4 s job 2026-12-04: completed in 56 s, $0.60 (estimate; fal returns no per-request cost).
  - Check current fal docs/schema; `prepareInputs` uploads cropped images to fal storage (URL cached per asset); map params (first+last frame, duration, audio off, aspect); queue status/result + cost parsing; fixtures.
  - Acceptance: unit tests for mapping/parsing; **after your OK**, one real job (~$1.20) completes with real cost stored.
  - Verify: tests; manual real job.
  - Files: `src/server/providers/fal/*`, fixtures, tests.
  - Size: M · Deps: T7

- [x] **T10: Higgsfield adapter (Kling 3.0 Pro, Seedance 2.5, Wan 2.7)** 💰
  - Done; Kling 4.0 isn't on Higgsfield → Kling 3.0 Pro. Prices from `/estimate` rate text (it returns text, not a number). Real 4 s jobs 2026-12-04: Kling 193 s/$0.38, Seedance 226 s/$1.06, Wan 99 s/$0.30 (estimates; compare with the Higgsfield dashboard). Higgsfield accepted fal-hosted input URLs.
  - Verify per-model fields (end frame, negative prompt, seed, audio), that fal storage URLs are accepted as inputs, auth (key id + secret), `Idempotency-Key`, status polling, `/estimate`; update registry capabilities.
  - Acceptance: unit tests per model; **after your OK**, one real job per model (~$2.55) completes with cost stored; registry prices refreshed from `/estimate`.
  - Verify: tests; manual real jobs.
  - Files: `src/server/providers/higgsfield/*`, `registry.ts`, fixtures, tests.
  - Size: M · Deps: T9 (fal storage upload)

### ✅ Checkpoint C — Providers
- [ ] 4 real clips generated and overlaid ✅ (case f0b482da, `pnpm run-case`); real vs estimated cost: check provider dashboards. Review with you.

---

## Phase 4 — Cases and guided generation

- [x] **T11: Case upload, validation, crop**
  - `/admin/cases`: create case (property + start + optional end); validate format/min resolution/size; crop preview with adjustable 16:9 box; `sharp` crop stored as new asset.
  - Acceptance: invalid files rejected clearly; both frames 16:9; loading/empty/error states.
  - Verify: unit tests (validation, crop math); manual at desktop + mobile widths.
  - Files: `src/server/assets/{validate,crop}.ts`, `src/app/(admin)/admin/cases/*`, components.
  - Size: M · Deps: T3, T4

- [x] **T12: Image analysis with Claude** _(code + tests done; manual real-pair check pending ANTHROPIC_API_KEY)_
  - `VisionAnalyzer` + Claude adapter; `ImageAnalysis` Zod schema; cache by `asset_pair_hash`; one retry on invalid JSON; shown on case page.
  - Acceptance: same pair hits cache; invalid output fails visibly; tests use a fake analyzer.
  - Verify: unit tests; manual analysis of 1 real pair (<$0.10).
  - Files: `src/server/analysis/*`, case page section.
  - Size: M · Deps: T11

- [x] **T13: Prefill rules + VideoSpec editor**
  - `prefillSpec(analysis, agency)` per brief rules; spec editor with warnings (different POV → crossfade/wipe proposal) and `virtualLabel` locked when a render is present.
  - Acceptance: every brief rule covered by tests; warnings visible before generation.
  - Verify: unit tests; manual.
  - Files: `src/server/spec/{types,prefill}.ts`, case page components.
  - Size: S · Deps: T12

- [x] **T14: Prompt compiler + versioned templates**
  - `compilePrompt()` (pure) with fixed negatives per mode, folded into the prompt for models without negative field; seed v1 templates per model × mode; `/admin/templates` (list, new version, activate); "Avanzado" panel per target (admin edit = new version).
  - Acceptance: spec + analysis → expected prompt per model (snapshot tests); `antes_despues` never with wide camera moves.
  - Verify: unit tests; manual.
  - Files: `src/server/prompt/*`, `src/server/db/seed.ts`, `src/app/(admin)/admin/templates/*`.
  - Size: M · Deps: T13

- [ ] **T15: Single generation from a case (smoke path)** 💰
  - From a case: pick targets → estimate → confirm → submit; job cards with live status (page polls DB), video player, cost, latency, error.
  - Acceptance: end-to-end with mock; per-job cap enforced.
  - Verify: integration test with mock; manual.
  - Files: case page job panel, `src/server/jobs/*`.
  - Size: M · Deps: T8, T14 (T9/T10 for real runs)

### ✅ Checkpoint D — Smoke test 💰
- [ ] With your OK: 2 cases × 4 targets (~$9.40). Review results, prompts and real costs; tweak templates.

---

## Phase 5 — Eval

- [ ] **T16: Caps and spend**
  - `/admin/settings` (caps, default model/template, `PUBLIC_BASE_URL`); `monthSpend()`; `assertWithinCaps(estimate)` used by every paid submit.
  - Acceptance: launch refused over run cap or remaining monthly budget, with a clear message.
  - Verify: unit tests.
  - Files: `src/server/eval/caps.ts`, `src/app/(admin)/admin/settings/*`.
  - Size: S · Deps: T5

- [ ] **T17: Create and launch an eval run**
  - `/admin/evals/new`: cases, targets, template versions, base spec → estimate per target + total → confirm → launch N×M jobs (idempotent launch key).
  - Acceptance: double-click/retry launches once; jobs carry `eval_case_id`; caps enforced.
  - Verify: integration test with mock.
  - Files: `src/server/eval/launch.ts`, `src/app/(admin)/admin/evals/new/*`.
  - Size: M · Deps: T15, T16

- [ ] **T18: Run progress view**
  - `/admin/evals/[id]`: grid case × target with status, error, cost, latency, video; retry failed job.
  - Acceptance: mock run finishes without manual action; failed cells show provider error.
  - Verify: manual with mock run incl. simulated failures.
  - Files: `src/app/(admin)/admin/evals/[id]/*`.
  - Size: S · Deps: T17

- [ ] **T19: Raters and links**
  - Add raters (name) to a run; token stored hashed; link = `PUBLIC_BASE_URL/rate/<token>`; copy link; completion status; revoke.
  - Acceptance: link opens rater flow; revoked/unknown token → friendly error.
  - Verify: unit tests (token hashing); manual.
  - Files: `src/server/auth/rater.ts`, evals page raters section.
  - Size: S · Deps: T17

- [ ] **T20: Blind rating flow (mobile-first)**
  - `/rate/[token]`: case by case, videos A–D in persisted random order, rubric (geometry, fidelity, transition or N/A, camera, publishable), saved per video, progress, reveal at end.
  - Acceptance: model names never sent before completion; order stable on reload; usable at 320–390 px; accessible labels.
  - Verify: Playwright e2e (390 px, 2-case mock run); manual on a real phone.
  - Files: `src/app/rate/[token]/*`, components, `src/server/eval/rating.ts`, `e2e/rating.spec.ts`.
  - Size: M · Deps: T19

- [ ] **T21: Results, CSV, set default**
  - Aggregation (pure): means per criterion, % publishable, cost/s paid + best available (`altPricing`), cost per publishable clip, mean latency, failure rate; results tab; CSV; "Usar como predeterminado".
  - Acceptance: CSV matches table; aggregation tests with fixtures.
  - Verify: unit tests; manual.
  - Files: `src/server/eval/results.ts`, `src/app/api/evals/[id]/csv/route.ts`, results components.
  - Size: M · Deps: T20

- [ ] **T22: Rating window — tunnel script**
  - `pnpm tunnel` (cloudflared quick tunnel) and `pnpm rating` (build + start + worker + tunnel under `caffeinate`), printing the public URL to set as `PUBLIC_BASE_URL`; short runbook in README.
  - Acceptance: a phone on mobile data opens a rater link through the tunnel and completes a mock case; `/admin` still requires login; `data/` not reachable directly.
  - Verify: manual on a real phone.
  - Files: `package.json` scripts, `scripts/rating.sh`, `README.md`.
  - Size: S · Deps: T20

- [ ] **T23: Final pass**
  - Accessibility check (axe) on rating + admin pages; no secrets in client bundle; walk through spec success criteria; README (setup, env, commands, backup).
  - Acceptance: every spec success criterion checked or explicitly noted.
  - Verify: `pnpm build && pnpm test && pnpm test:e2e`.
  - Files: `README.md`, small fixes.
  - Size: S · Deps: T21, T22

### ✅ Checkpoint E — Eval 💰
- [ ] With your OK: 6-case eval (~$22.50), raters score via tunnel, review results, pick the default model.
