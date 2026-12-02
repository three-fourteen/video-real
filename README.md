# Estudio de vídeo — Fase 1 (eval harness)

Internal tool to compare video models on real property cases. Runs locally.
Spec: `doc/spec.md` · Plan: `tasks/plan.md` · Tasks: `tasks/todo.md`.

## Setup

Requirements: Node 22+, pnpm, Docker.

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
| `pnpm db:seed` | Pilot agency + settings (idempotent) |
| `pnpm db:studio` | Browse the DB |
| `pnpm backup` | Dump DB + archive `data/` into `backups/` |

`pnpm test` needs Docker running: it recreates a `video_real_test` database.
More commands (`worker`, `tunnel`, `rating`) arrive with their tasks.
