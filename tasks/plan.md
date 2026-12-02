# Implementation Plan: Estudio de vídeo — Fase 1 MVP (Eval harness)

Source spec: `doc/spec.md` (V1, local-first). Background: `doc/brief.md`.
Tasks: `tasks/todo.md`.

## Overview

Build an internal eval harness that runs **on the admin's Mac**: Next.js web app + a background worker + Postgres in Docker + local file storage. It runs the same compiled prompt against several video model targets (fal: Veo 3.1 Fast; Higgsfield: Kling 4.0, Seedance 2.5, Wan 2.7), overlays logo + "Recreación virtual" with local ffmpeg, and lets agency raters score blind on their phones through a Cloudflare quick tunnel. Output: a results table that picks the default model for the Studio (V1.1, cloud).

## Architecture Decisions

- **Pure core, thin edges.** Registry, duration mapping, cost estimate, prefill rules, prompt compiler, caps and result aggregation are pure functions in `src/server/*` with unit tests.
- **Interfaces for every external service:** `VideoProvider` (fal, higgsfield, mock), `VisionAnalyzer` (claude), `Storage` (local now, R2 later), `PostProcessor` (ffmpeg). Moving to the cloud later swaps adapters, not logic.
- **Two processes, one codebase:** `pnpm dev`/`start` (web) and `pnpm worker` (polling → finalize → postprocess), both importing `src/server/*`. The DB is the only shared state.
- **Job state machine** `queued → running → postprocessing → done | failed`, with guarded transitions (`UPDATE … WHERE status = …`) so restarts and repeated polls never duplicate work.
- **Provider inputs via fal storage:** cropped images are uploaded to fal storage (URL cached per asset) because providers can't read local files.
- **Media served by the app** through an authenticated route (admin session or valid rater token), so the tunnel never exposes the `data/` folder directly.
- **Money guard on the server:** every paid submit passes `assertWithinCaps()`; the UI estimate is informative only.

## Dependency Graph

```
scaffold+docker ─┬─ db schema ─┬─ auth
                 └─ storage ───┤
                               ├─ registry/estimate ─ provider iface + mock ─ worker/finalize ─ postprocess
                               │                                    │
                               │                         fal adapter, higgsfield adapter
                               │                                    │
                               └─ case upload ─ analysis ─ prefill ─ compiler/templates ─ single generation (smoke)
                                                                                              │
                                           caps ─ eval launch ─ progress ─ raters ─ rating flow ─ results/CSV ─ tunnel
```

## Phases

1. **Foundation** (T1–T4): scaffold + Docker Postgres, DB schema, local storage + media route, admin auth.
2. **Pipeline on mock** (T5–T8): registry/estimate, provider interface + mock, worker + finalize, ffmpeg postprocess. No money.
3. **Real providers** (T9–T10): fal (incl. fal storage upload), Higgsfield. One real job per model **after your OK** (~$3.75).
4. **Cases + guided generation** (T11–T15): upload/crop, Claude analysis, prefill, compiler + templates, single generation from a case → **smoke test** (~$7.50, your OK).
5. **Eval** (T16–T23): caps, launch, progress, raters, blind rating, results + CSV, tunnel, final pass → **6-case eval** (~$22.50, your OK).

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Mac asleep/offline during the rating window | Med | `pnpm rating` script runs `start` + worker + tunnel with `caffeinate`; ratings saved per video, so raters can resume |
| Quick-tunnel URL changes on restart | Low | Rater links are built from a `PUBLIC_BASE_URL` setting; re-share if restarted (or use a named tunnel later) |
| Exposing the app publicly via tunnel | Med | Admin behind login; media only via authenticated route; rater tokens hashed, revocable |
| Higgsfield doesn't accept fal storage URLs / field names differ | Med | Verify in T10; fallback to Higgsfield upload if it has one; registry capability flags |
| Provider output URLs expire | Med | Worker downloads raw output to `data/` on finalize |
| Real cost differs from estimate | Med | Store provider-reported cost; first real job per model before any batch |
| Claude returns invalid JSON | Low | Zod validation, one retry, visible failure; cached per pair hash |
| Double launch spending money | High | Idempotent launch key, unique (`provider`, `provider_request_id`), server-side caps |
| Local data loss | Low | `data/` + DB dump script (`pnpm backup`) before the eval |

## Open Questions (carried from spec)

1. Higgsfield commercial-use terms — you confirm.
2. Raters identified by name only (assumed).
3. Pilot dataset (6–15 cases) + logo PNG available by T11.

## Accounts / secrets needed (by task)

| Task | Needs |
|---|---|
| T1 | Docker running (Postgres container) |
| T4 | `ADMIN_PASSWORD`, `SESSION_SECRET` (generated) |
| T8 | `brew install ffmpeg` |
| T9 | `FAL_KEY` + ~$15 credit |
| T10 | `HIGGSFIELD_KEY_ID`, `HIGGSFIELD_KEY_SECRET` + ~$15–30 balance |
| T12 | `ANTHROPIC_API_KEY` + $5 credit |
| T22 | `brew install cloudflared` |
