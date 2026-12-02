/**
 * Background worker: polls providers for pending jobs, downloads finished
 * videos and runs the postprocess step. Start with `pnpm worker`.
 * Safe to stop (Ctrl+C) and restart at any time: job claims are leases in the
 * database, so nothing is lost or processed twice.
 */
import { db } from "@/server/db/client";
import { pollOnce } from "@/server/jobs/poll";
import { postprocessOnce } from "@/server/jobs/postprocess";
import { createFfmpegPostProcessor } from "@/server/postprocess/ffmpeg";
import { createProviders } from "@/server/providers";
import { storage } from "@/server/storage";

const TICK_MS = Number(process.env.WORKER_TICK_MS ?? 2000);

export type WorkerStep = { name: string; run: () => Promise<string | null> };

export function buildSteps(): WorkerStep[] {
  const deps = {
    db: db(),
    providers: createProviders(),
    storage: storage(),
    postProcessor: createFfmpegPostProcessor(),
  };
  return [
    {
      name: "poll",
      async run() {
        const s = await pollOnce(deps);
        return s.checked ? `checked ${s.checked}, finalized ${s.finalized}, failed ${s.failed}, errors ${s.errors}` : null;
      },
    },
    {
      name: "postprocess",
      async run() {
        // Drain the queue: one job per call, ffmpeg runs sequentially.
        const done: string[] = [];
        for (let r = await postprocessOnce(deps); r; r = await postprocessOnce(deps)) {
          done.push(`${r.id.slice(0, 8)} ${r.ok ? "done" : "failed"}`);
        }
        return done.length ? done.join(", ") : null;
      },
    },
  ];
}

async function main() {
  const steps = buildSteps();
  let stopping = false;
  const stop = () => {
    if (stopping) process.exit(1); // second Ctrl+C forces exit
    stopping = true;
    console.log("worker: stopping after the current tick…");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  console.log(`worker: started (tick ${TICK_MS} ms, steps: ${steps.map((s) => s.name).join(", ")})`);
  while (!stopping) {
    for (const step of steps) {
      try {
        const msg = await step.run();
        if (msg) console.log(`worker: ${step.name}: ${msg}`);
      } catch (err) {
        console.error(`worker: ${step.name} failed:`, err);
      }
    }
    await new Promise((r) => setTimeout(r, TICK_MS));
  }
  await db().$client.end();
  console.log("worker: stopped");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
