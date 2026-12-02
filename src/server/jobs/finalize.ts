import { fileURLToPath } from "node:url";
import { createReadStream } from "node:fs";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { videoJob } from "@/server/db/schema";
import { asModelKey } from "@/server/providers/registry";
import type { ProviderMap } from "@/server/providers/types";
import type { Storage } from "@/server/storage/types";
import type { JobRow } from "./submit";

export type FinalizeDeps = { db: Db; providers: ProviderMap; storage: Storage; now?: () => Date };

export const rawOutputKey = (jobId: string) => `jobs/${jobId}/raw.mp4`;

/**
 * Downloads a completed job's video into storage and moves it to
 * "postprocessing". Safe to call more than once: the status update is guarded,
 * so only the first caller wins and the rest are no-ops.
 * Returns true if this call performed the transition.
 */
export async function finalizeJob(deps: FinalizeDeps, job: JobRow): Promise<boolean> {
  const { db, providers, storage } = deps;
  const now = deps.now ?? (() => new Date());
  const provider = providers[job.provider as keyof ProviderMap];
  if (!provider) throw new Error(`Provider "${job.provider}" is not configured`);
  if (!job.providerRequestId) throw new Error(`Job ${job.id} has no provider request id`);

  const result = await provider.fetchResult(job.providerRequestId, asModelKey(job.modelKey));
  const key = rawOutputKey(job.id);

  if (result.videoUrl.startsWith("file:")) {
    // Only the local mock provider may hand back a local file.
    if (job.provider !== "mock") throw new Error("Refusing a file:// result from a remote provider");
    await storage.put(key, createReadStream(fileURLToPath(result.videoUrl)));
  } else {
    await storage.downloadFromUrl(result.videoUrl, key);
  }

  const finishedAt = now();
  const providerCost = result.costUsd;
  const updated = await db
    .update(videoJob)
    .set({
      status: "postprocessing",
      rawOutputPath: key,
      costUsd: providerCost ?? job.costUsd,
      costEstimated: providerCost === undefined,
      durationS: result.durationS ?? job.durationTargetS,
      latencyMs: job.submittedAt ? finishedAt.getTime() - job.submittedAt.getTime() : null,
      error: null,
      lockedUntil: null,
      nextPollAt: null,
    })
    .where(and(eq(videoJob.id, job.id), inArray(videoJob.status, ["queued", "running"])))
    .returning({ id: videoJob.id });
  return updated.length === 1;
}
