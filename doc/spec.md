# Spec: Estudio de vídeo — Fase 1 MVP (Eval harness) — V1

> Source: `doc/brief.md`. This spec records the decisions taken on top of the brief and narrows Phase 1 to an MVP.
> Where this spec and the brief disagree, **this spec wins** for V1.

## Objective

Pick the best image-to-video model **with data**, before building the Studio.

The MVP is an **internal evaluation harness**: an admin uploads real cases (start image + optional end image), launches the same compiled prompt against several *model targets* (provider + model + template version), and the agency's agents score the results **blind** from their phones. A results table picks the default model for the future Studio.

Users:
- **Admin** (us): manages cases, templates, eval runs, budget, default model.
- **Rater** (agency agent): opens a personal link, scores videos on mobile. No account.

The agency's end users **never choose a model**. Model choice exists only in the eval and in an admin setting.

### User stories

1. As admin, I upload 6–15 cases (image pairs) for the pilot property set, with validation and 16:9 crop.
2. As admin, I see the automatic image analysis and the pre-filled `VideoSpec` per case, and the compiled prompt per model target.
3. As admin, I create an eval run (cases × model targets × template versions), see the **estimated cost**, and launch it with one click — blocked if it exceeds the cap.
4. As admin, I watch the run progress (queued / running / postprocessing / done / failed with error) without manual intervention.
5. As rater, I open my link on my phone, see each case's videos side by side labelled A/B/C/D in random order, score them with the rubric, and only see which model made each after I finish.
6. As admin, I see results per model target (rubric means, publish rate, cost/s, latency, failure rate), export CSV, and mark one target as the Studio default.

## Scope

Brief milestones included in V1: **1, 2, 3, 4, 6, 7**, plus **5 partial** (logo + "Recreación virtual" overlay only).

| Module | Responsibility | Depends on |
|---|---|---|
| `data` | Postgres schema (Drizzle), migrations, seed (1 agency) | — |
| `storage` | Local media storage (cloud adapter later) | — |
| `auth` | Admin password session; rater tokens | data |
| `assets` | Upload, validate, crop to aspect ratio | storage, data |
| `analysis` | Vision LLM → `ImageAnalysis` (Zod), cached by pair hash | assets |
| `spec-prompt` | Pre-fill rules → `VideoSpec`; prompt compiler with versioned templates | analysis |
| `providers` | `VideoProvider` interface; fal, Higgsfield, mock adapters; model registry | data, storage |
| `jobs` | Submit, polling worker, finalize, cost/latency capture | providers |
| `postprocess` | ffmpeg overlay (logo + label) → final video | jobs, storage |
| `eval` | Runs, cost estimate + caps, blind rating, results, CSV, set default | jobs, postprocess, auth |

Build order: `data`, `storage` → `auth`, `assets` → `providers`, `jobs` (1 model, fal) → multi-model + Higgsfield → `analysis`, `spec-prompt` → `postprocess` → `eval`.

## Key decisions (vs. brief)

| Topic | Brief | V1 decision | Why |
|---|---|---|---|
| Where it runs | Vercel | **Local-first for the eval**: runs on the admin's Mac (`pnpm start`); raters reach it through a **Cloudflare quick tunnel** (`cloudflared`) during the rating window | No cloud dependencies or Hobby limits for an internal test. Cloud deploy comes with the Studio (V1.1). |
| DB | Supabase Postgres | **Postgres 16 in Docker** (`docker compose`) + **Drizzle ORM**. Neon later. | No Supabase seat. Same Postgres, so moving to Neon is a connection-string change. |
| Storage | Supabase Storage | **Local filesystem** (`./data/`) behind the `Storage` interface. R2 later. | Nothing to set up. Input images are uploaded to **fal storage** before each job, because providers need public URLs. |
| Auth | Supabase Auth / magic link | **Admin**: password from env → signed httpOnly cookie. **Rater**: random token per rater in URL (`/rate/[token]`), stored hashed | Simplest thing that works; raters on mobile with zero friction. |
| Video providers | fal only | **fal + Higgsfield** behind `VideoProvider` | Higgsfield is 2–4× cheaper for Kling/Seedance/Wan. Veo stays on fal. |
| Vision LLM | Claude or AI Gateway | **Claude (Anthropic SDK)** behind `VisionAnalyzer` interface | AI Gateway kept as a future adapter. |
| Completion | fal webhook/queue | **Polling only** in V1: a background worker (`pnpm worker`) checks pending jobs every ~10 s. Webhooks added with the cloud deploy. | No public URL needed for callbacks; simpler and recovers from anything. |
| ffmpeg | Worker or Vercel Function | **Local ffmpeg** (Homebrew) run by the worker, behind `PostProcessor` interface | No limits locally. Cloud option (Vercel Function or fal `ffmpeg-api`) decided with the Studio. |
| Durations | `5 \| 8 \| 10` | Requested duration is **mapped per model** to the closest supported value; the job stores `duration_target_s` and actual `duration_s`, and the UI marks when a model can't hit the target | Veo only does 4/6/8 s. |
| Hosting (later) | Vercel | **Vercel** (Hobby → Pro) when the Studio ships | Not needed for the eval. |

## Model targets (initial eval)

Verified 2026-12-04 against provider docs (fal model schema + pricing API; Higgsfield docs + `/estimate` rate text). Prices are list rates, not yet checked against a bill.

| Key | Provider | Endpoint | Last frame | Neg. prompt | Seed | Audio off | Res. | ~8 s cost |
|---|---|---|---|---|---|---|---|---|
| `veo31-fast` | fal | `fal-ai/veo3.1/fast/first-last-frame-to-video` (falls back to `…/image-to-video` without an end frame) | `last_frame_url` | yes | yes | `generate_audio: false` | 720p | $1.20 |
| `kling30` | Higgsfield | `kling-video/v3.0/pro/image-to-video` | `last_image_url` | **no** | **no** | `sound: "off"` | 1080p (fixed) | $0.77 |
| `seedance25` | Higgsfield | `bytedance/seedance-2.5/image-to-video` | `end_image_url` | **no** | **no** | `generate_audio: false` | 720p | $2.12 |
| `wan27` | Higgsfield | `wan/v2.7/image-to-video` | `end_image_url` | yes | yes (1–2147483646) | no audio toggle | 720p | $0.60 |

- **Kling 4.0 is not on Higgsfield** (Dec 2026); Kling 3.0 Pro is its newest Kling image-to-video, so the eval uses it. Kling 3.0 Standard (720p) is $0.0714/s.
- **Seedance 2.5 at 720p is $0.2647/s**; the earlier $0.1177/s figure is its 480p rate. The eval runs every model at 720p where it can be chosen.
- Higgsfield durations are integers (Kling 3–15 s, Seedance 4–30 s, Wan 2–15 s); fal Veo takes "4s" | "6s" | "8s". None of the Higgsfield models take an aspect ratio: they follow the input image, which is already cropped to 16:9.
- Neither provider returns a per-request cost, so job cost = registry rate × clip length, flagged as an estimate.
- Inputs: each adapter uploads to its own storage (fal storage; Higgsfield `POST /files/generate-upload-url` + presigned PUT) and caches the public URL on the asset. Higgsfield accepts any public HTTPS URL, so a cached fal URL is reused.

Estimated full eval (10 cases × 4 targets × 8 s): **~$46.90** ($4.69 per case); smoke (2 cases): **~$9.40**; minimum useful (smoke + 6-case eval): **~$37.50**.

**Veo via Google direct (not in V1).** The Gemini / Google Cloud API prices Veo 3.1 Fast without audio at ~$0.08/s (720p) / $0.10/s (1080p) vs $0.15/s on fal, i.e. ~$0.64–0.80 per 8 s clip instead of $1.20 (verify the Gemini API silent rate on the live pricing page). The model is identical, so the eval runs Veo on fal and its quality scores carry over. The registry stores an optional `altPricing` per target (e.g. `{ provider: 'google', usdPerSecond: 0.08 }`) so the results table can show each model's **best available price** next to the price actually paid.

Models are described in a **code registry**, one entry per target:

```ts
// src/server/providers/registry.ts
export const MODEL_TARGETS = {
  seedance25: {
    provider: 'higgsfield',
    endpoint: 'bytedance/seedance-2.5/image-to-video',
    label: 'Seedance 2.5',
    durations: [4, 5, 6, 8, 10],        // allowed values used by mapDuration()
    supportsEndFrame: true,
    supportsNegativePrompt: false,      // compiler folds negatives into the prompt
    supportsSeed: false,                // marked "not reproducible" in results
    audio: { param: 'generate_audio', off: false },
    pricing: { kind: 'per_second', usd: 0.2647 }, // 720p list rate from /estimate
  },
  // ...
} as const satisfies Record<string, ModelTarget>
```

## Budget and caps

- **Per eval run cap: $50** (default). **Monthly cap: $150** (all spend). **Per single job cap: $5** (sanity).
- Caps live in an admin `settings` row, editable without deploy.
- Before launch the UI shows the estimate (per target and total) and a confirm step. Launch is **blocked server-side** if `estimate > run cap` or `month_spent + estimate > monthly cap`.
- Spend is computed from the real `cost_usd` of each job (provider-reported when available, otherwise registry estimate flagged as estimated).
- **No real paid call is made by tests or seeds.** A `mock` provider returns a sample video for dev.

## Generation pipeline (V1)

1. **Upload** → validate format (jpg/png/webp), min resolution (≥1280×720), max size → store original.
2. **Crop** to 16:9 (centered default, admin can adjust the crop box in a preview) with `sharp` → store cropped asset. Start and end must share the ratio after crop.
3. **Analyze** (Claude vision) → `ImageAnalysis` validated with Zod; cached by `asset_pair_hash`. On invalid JSON: one retry, then fail visibly.
4. **Pre-fill `VideoSpec`** with deterministic rules from the brief (single image → `recorrido`; same POV → `antes_despues` + `static`/slow `dolly_in`; different POV → warning + proposed `crossfade`/`wipe`; any render → `virtualLabel: true` locked; logo on if agency has logo).
5. **Compile prompt** per model target: `VideoSpec` + `ImageAnalysis` + optional intent + active `prompt_template` (by model key + mode + version) → `compiled_prompt` + `negative_prompt` (folded into the prompt when the model has no negative field). Pure function, unit-tested.
6. **Submit** via `VideoProvider.submit()`: upload the cropped inputs to fal storage (URL cached per asset), then submit with audio off, mapped duration, end frame when supported (otherwise flagged `first_frame_only`). Store `provider_request_id`, `status: queued`.
7. **Complete** via the worker's polling loop. Finalize is **idempotent** (guarded status transitions): download the raw video to local storage (provider URLs expire), record `cost_usd`, `latency_ms`, `duration_s`.
8. **Postprocess** (worker): ffmpeg overlays logo + "Recreación virtual" per agency `branding` → `output_path`. Status `done`, or `failed` with `error`.

The worker is a separate Node process (`pnpm worker`) sharing `src/server/*` with the web app. Restarting either process never loses or duplicates a job.

Out of V1 in postprocess: music, crossfade/wipe transitions, clip stitching, "rehacer postproducción" UI (the raw/final split is kept so these can be added).

## Data model changes (vs. brief)

Brief schema kept; additions:

- `video_job`: `provider`, `model_key`, `provider_request_id`, `eval_case_id NULL`, `first_frame_only BOOL`, `seed NULL`, `cost_estimated BOOL`, `submitted_at`, `completed_at`. Index on (`status`), unique on (`provider`, `provider_request_id`).
- `eval_run`: replace `prompt_template`/`camera_preset`/`models` with `base_spec JSONB`, `targets JSONB` (`[{ modelKey, templateVersion }]`), `estimated_cost_usd`, `cost_cap_usd`, `status`, `launched_at`.
- `eval_rater(id, eval_run_id, name, token_hash, completed_at NULL)`.
- `eval_rating`: `rater_id` FK instead of free-text `rater`; `scores JSONB` = `{ geometry, fidelity, transition | null, camera, publishable: boolean }`; unique (`video_job_id`, `rater_id`).
- `eval_presentation(rater_id, eval_case_id, order JSONB)` — persisted random A/B/C/D order per rater and case.
- `settings` (single row): `default_model_key`, `default_template_version`, `cap_run_usd`, `cap_month_usd`, `cap_job_usd`.
- `prompt_template.video_model` holds the **model key** from the registry.
- `music_track` table created but unused in V1.

## Screens (V1)

All UI copy in **Spanish**. Neutral, dense internal-tool look (no brand yet), Tailwind + lucide icons, mobile-first for rating.

- `/login` — admin password.
- `/admin/cases` — list + upload case (start, optional end), crop preview, analysis, pre-filled spec, warnings.
- `/admin/cases/[id]` — analysis JSON, `VideoSpec` (editable), compiled prompt per target ("Avanzado", editable for admin = creates a new template version, never a hidden one-off).
- `/admin/templates` — templates per model key + mode, versions, active flag.
- `/admin/evals` — list; `/admin/evals/new` — pick cases, targets, template versions, base spec → estimate → confirm.
- `/admin/evals/[id]` — progress grid (case × target) with status, errors, cost, latency; raters + their links; results tab (table, CSV export, "Usar como predeterminado").
- `/admin/settings` — caps, default model.
- `/rate/[token]` — rater flow: case by case, videos stacked on mobile / grid on desktop, rubric per video, progress, reveal at the end.

States required on every screen: loading (skeleton), empty, error with retry, and for jobs: queued/running/postprocessing/done/failed.

## Tech Stack

- Next.js (App Router, latest stable at scaffold time) + TypeScript (strict) + Tailwind CSS + lucide-react
- pnpm
- Docker (Postgres 16 via `docker-compose.yml`), Drizzle ORM + drizzle-kit, `postgres` driver
- Zod (all external I/O: LLM output, provider responses, forms)
- `sharp` (crop/validate); local filesystem storage; fal storage for provider inputs
- `cloudflared` (Homebrew) for the rater tunnel
- `@fal-ai/client`; Higgsfield via REST (`fetch`) or `@higgsfield/client` if it fits
- `@anthropic-ai/sdk` (model chosen at implementation; current Sonnet-class with vision)
- ffmpeg (Homebrew) for postprocess. Homebrew's build has no `drawtext`, so the label is rendered to PNG with `sharp` and overlaid.
- Vitest (unit/integration), Playwright (one smoke e2e for the rating flow)

## Commands

```
pnpm install
docker compose up -d     # local Postgres
pnpm dev                 # Next dev server (mock provider by default)
pnpm worker              # polling + finalize + postprocess loop
pnpm tunnel              # cloudflared quick tunnel → public URL for raters
pnpm build && pnpm start # production mode for the rating window
pnpm lint
pnpm typecheck           # tsc --noEmit
pnpm test                # vitest run
pnpm test:e2e            # playwright (rating flow, mock data)
pnpm db:generate         # drizzle-kit generate
pnpm db:migrate          # drizzle-kit migrate
pnpm db:seed             # agency + templates v1 + settings (no paid calls)
```

## Project Structure

```
src/
  app/
    (admin)/admin/...        → admin pages
    login/                   → admin login
    rate/[token]/            → rater flow (mobile-first)
    api/                     → media streaming, CSV export
  components/                → UI components (colocated tests)
  worker/                    → polling loop entry point (pnpm worker)
  server/
    db/                      → schema.ts, client.ts, migrations/
    storage/                 → Storage interface + local adapter (r2 later)
    auth/                    → admin session, rater tokens
    assets/                  → validate, crop
    analysis/                → VisionAnalyzer + claude adapter, Zod schema
    spec/                    → VideoSpec types, prefill rules
    prompt/                  → compiler, template rendering
    providers/               → VideoProvider, registry, fal/, higgsfield/, mock/
    jobs/                    → submit, finalize, sync
    postprocess/             → PostProcessor + ffmpeg adapter
    eval/                    → runs, estimate, caps, results, csv
  lib/                       → shared utils (no server secrets)
tests/fixtures/              → sample images, sample provider payloads
e2e/                         → playwright
doc/                         → brief, spec, ADRs
data/                        → local media (gitignored)
docker-compose.yml           → Postgres
```

Server-only modules import `server-only`. No secret is readable from client components.

## Code Style

- TypeScript strict, no `any`; types derived from Zod schemas (`z.infer`).
- Domain logic is **pure functions** in `src/server/*`, framework-free and unit-tested; route handlers / server actions are thin.
- External services only through interfaces (`VideoProvider`, `VisionAnalyzer`, `Storage`, `PostProcessor`).
- Files kebab-case, components PascalCase, ≤200 lines per component.

```ts
// src/server/prompt/compile.ts
export function compilePrompt(input: CompileInput): CompiledPrompt {
  const target = MODEL_TARGETS[input.modelKey]
  const negatives = NEGATIVES_BY_MODE[input.spec.mode]
  const body = renderTemplate(input.template.template, {
    room: input.analysis.roomType,
    keep: input.analysis.keyElements.join(', '),
    camera: CAMERA_PHRASES[input.spec.camera][input.spec.speed],
  })
  return target.supportsNegativePrompt
    ? { prompt: body, negativePrompt: negatives.join(', ') }
    : { prompt: `${body} Avoid: ${negatives.join(', ')}.`, negativePrompt: null }
}
```

## Testing Strategy

- **Unit (Vitest)**, required: prefill rules, prompt compiler (spec + analysis → expected prompt, per model), duration mapping, cost estimate + cap checks, provider request mapping (input → provider payload), provider status/result parsing, rating aggregation + CSV.
- **Integration**: job lifecycle with the mock provider (submit → poll → finalize → postprocess) against a test DB; idempotent finalize (two workers / repeated polls racing).
- **Postprocess**: ffmpeg on a fixture clip produces a video with the expected duration/dimensions.
- **E2E (Playwright)**: rater completes a 2-case run on a 390 px viewport.
- **No test hits a paid API.** Real-provider checks are manual, admin-launched, and confirmed first.

## Boundaries

- **Always**: validate external data with Zod; keep API keys server-side (`FAL_KEY`, `HIGGSFIELD_KEY_ID`/`HIGGSFIELD_KEY_SECRET`, `ANTHROPIC_API_KEY`, `ADMIN_PASSWORD`, `SESSION_SECRET`); expose only rater and admin routes through the tunnel, admin always behind login; store every job's spec + compiled prompt + template version + model + params; run typecheck, lint and tests before commits.
- **Ask first**: any action that spends real money (first test job per provider, any eval launch); adding dependencies beyond this spec; schema changes beyond this spec; changing caps defaults.
- **Never**: commit secrets; let raters see model names before finishing; let a user write the final prompt outside the admin "Avanzado" path; call paid APIs from tests or seeds; block a request waiting for a video.

## Success Criteria

1. An eval of 10 cases × 4 targets launches with one click after an estimate/confirm step and finishes without manual intervention; failures are recorded with the provider error.
2. Launch is refused when the estimate exceeds the run cap or the remaining monthly budget.
3. Every job stores provider, model key, endpoint, params, compiled prompt, negative prompt, template version, `cost_usd`, `duration_s`, `latency_ms`, and whether it was first-frame-only or duration-mapped.
4. A job finishes correctly even if the worker or web app restarts mid-job, and is finalized exactly once.
5. A rater scores 10 cases on a phone in under 15 minutes; model identity is hidden until they finish; order is random per rater and stable on reload.
6. Results table shows per target: mean of each criterion, % publishable, cost per second (paid, and best available via `altPricing` when set), cost per publishable clip (cost per clip ÷ publish rate), mean latency, failure rate; CSV export matches the table; admin can set the default model + template.
7. Every video whose inputs include a render carries the "Recreación virtual" overlay; the agency logo is added when present.
8. When start and end frames have different points of view, the case shows the warning and proposed alternative before any job is launched.
9. Any job can be re-submitted from its stored spec + compiled prompt + model (marked "not exactly reproducible" for models without seed).
10. `pnpm typecheck`, `pnpm lint`, `pnpm test` pass; no secret appears in the client bundle.

## Out of Scope (Deferred)

- **Studio v0 UI** (upload → pre-filled options → summary/cost → generate → history) — V1.1, after the eval picks a model.
- Music library and audio track — V1.1 (Pixabay curation + licence records).
- **Cloud deploy** (Vercel + Neon + R2 + provider webhooks) — V1.1 with the Studio; adapters/interfaces already in place.
- Crossfade/wipe transitions and clip stitching (30–60 s) — V1.1; in the cloud may need fal ffmpeg or a worker beyond Hobby limits.
- "Rehacer postproducción" button — V1.1 (raw/final split already stored).
- Optional user intent field in the Studio — V1.1 (compiler already accepts it; eval uses none).
- 9:16 output — future (`aspect_ratio` already a job parameter).
- Auto-eval with Claude vision — future, calibrated against human scores.
- Public API for the CMS (`GET /api/properties/:id/videos`) — V1.1; route shapes kept in mind.
- Billing, plans, multi-tenant — future (`agency_id` present).
- AI Gateway / OpenRouter adapters — future (interfaces in place).
- **Google (Gemini API / Vertex) adapter for Veo** — only if Veo wins the eval; add before the Studio (~half fal's price for Veo 3.1 Fast). Polling only (long-running operations, no webhooks); needs a Google Cloud billing account.
- Phases 2–3 (LiDAR, floor plans, 360 tour) — out of Phase 1.

## Open Questions

1. **Higgsfield commercial-use terms** — not stated in the pages reviewed; you need to confirm before production use.
2. ~~Higgsfield field names~~ — resolved 2026-12-04 (see Model targets). Kling 4.0 isn't offered; using Kling 3.0 Pro.
3. **Veo 3.1 Fast price with audio off** on fal — confirm with the first real test job.
4. **Rater identity**: assumed a name per link is enough (no grouping by office).
5. **Higgsfield inputs**: docs say any public HTTPS URL works and it has its own upload endpoint (used when no cached URL exists). Confirm fal URLs work on the first real job.
6. **Dataset**: confirm 6–15 pilot cases and the agency logo (PNG with transparency) will be available at milestone 4.
