# Estudio de vídeo — Fase 1 (eval harness)

Internal tool to compare video models on real property cases. Runs locally.
Spec: `doc/spec.md` · Plan: `tasks/plan.md` · Tasks: `tasks/todo.md`.

## Setup

Requirements: Node 22+, pnpm, Docker, ffmpeg (`brew install ffmpeg`).

```bash
pnpm install
cp .env.example .env.local   # then fill in values
pnpm db:up                   # Postgres 16 on 127.0.0.1:5433
pnpm db:migrate && pnpm db:seed
pnpm dev                     # http://localhost:3000
```

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Quality checks |
| `pnpm db:up` | Start local Postgres (Docker, port 5433) |
| `pnpm db:generate` / `pnpm db:migrate` | Create / apply migrations |
| `pnpm db:seed` | Pilot agency, settings and v1 prompt templates (idempotent) |
| `pnpm db:studio` | Browse the DB |
| `pnpm backup` | Dump DB + archive `data/` into `backups/` |

| `pnpm worker` | Background loop: polls providers, saves videos, adds overlays |
| `pnpm mock-job [--fail]` | Creates a free mock job to watch the worker process it |
| `pnpm preview-overlay` | Renders logo + label on a sample clip → `data/preview/` |

`pnpm test` needs Docker running: it recreates a `video_real_test` database.
More commands (`tunnel`, `rating`) arrive with their tasks.

## How a job runs

1. The app creates the `video_job` row, uploads inputs and submits to the provider.
2. `pnpm worker` polls pending jobs, downloads the finished video to `data/jobs/<id>/raw.mp4`.
3. The worker adds the logo and the "Recreación virtual" label with ffmpeg → `final.mp4`.

Stopping or restarting the worker at any point is safe.
