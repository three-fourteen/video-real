import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { videoJob } from "@/server/db/schema";
import { asModelKey } from "@/server/providers/registry";
import { ProviderError, type ProviderMap } from "@/server/providers/types";
import type { Storage } from "@/server/storage/types";
import { finalizeJob } from "./finalize";
import type { JobRow } from "./submit";

export type PollDeps = {
  db: Db;
  providers: ProviderMap;
  storage: Storage;
  now?: () => Date;
  /** How long a claimed job stays locked to this worker. */
  lockMs?: number;
  /** Jobs still pending after this long since submit are failed. */
  timeoutMs?: number;
  batchSize?: number;
};

export type PollSummary = { checked: number; finalized: number; failed: number; errors: number };

const PENDING = ["queued", "running"] as const;

/**
 * Claims due jobs with FOR UPDATE SKIP LOCKED plus a lease (locked_until),
 * so two workers, or a restarted one, never process the same job at once.
 */
export async function claimDueJobs(db: Db, now: Date, lockMs: number, limit: number) {
  // Raw SQL params must be strings for postgres.js; cast explicitly.
  const at = sql`${now.toISOString()}::timestamptz`;
  const lockedUntil = sql`${new Date(now.getTime() + lockMs).toISOString()}::timestamptz`;
  return db.execute<{ id: string }>(sql`
    update ${videoJob} set locked_until = ${lockedUntil}
    where id in (
      select id from ${videoJob}
      where status in ('queued', 'running')
        and provider_request_id is not null
        and (next_poll_at is null or next_poll_at <= ${at})
        and (locked_until is null or locked_until < ${at})
      order by next_poll_at nulls first
      limit ${limit}
      for update skip locked
    )
    returning id
  `);
}

export async function pollOnce(deps: PollDeps): Promise<PollSummary> {
  const { db, providers } = deps;
  const now = deps.now ?? (() => new Date());
  const lockMs = deps.lockMs ?? 120_000;
  const timeoutMs = deps.timeoutMs ?? 30 * 60_000;
  const summary: PollSummary = { checked: 0, finalized: 0, failed: 0, errors: 0 };

  const claimed = await claimDueJobs(db, now(), lockMs, deps.batchSize ?? 10);
  if (claimed.length === 0) return summary;
  const jobs = await db
    .select()
    .from(videoJob)
    .where(inArray(videoJob.id, claimed.map((r) => r.id)));

  for (const job of jobs) {
    summary.checked++;
    try {
      const outcome = await pollJob(deps, job, now, timeoutMs);
      if (outcome === "finalized") summary.finalized++;
      if (outcome === "failed") summary.failed++;
    } catch (err) {
      if (err instanceof ProviderError && !err.retryable) {
        // Bad input, auth, or a malformed result: retrying won't help.
        await db
          .update(videoJob)
          .set({ status: "failed", error: err.message, completedAt: now(), costUsd: 0, lockedUntil: null, nextPollAt: null })
          .where(and(eq(videoJob.id, job.id), inArray(videoJob.status, PENDING)));
        summary.failed++;
        continue;
      }
      summary.errors++;
      // Transient problem (network, provider 5xx): keep the job, back off, record why.
      const provider = providers[job.provider as keyof ProviderMap];
      const backoffS = Math.min(60, (provider?.pollIntervalS ?? 10) * 2 ** Math.min(job.attempts, 4));
      await db
        .update(videoJob)
        .set({
          attempts: job.attempts + 1,
          error: `Poll error (retrying): ${err instanceof Error ? err.message : String(err)}`,
          nextPollAt: new Date(now().getTime() + backoffS * 1000),
          lockedUntil: null,
        })
        .where(and(eq(videoJob.id, job.id), inArray(videoJob.status, PENDING)));
    }
  }
  return summary;
}

async function pollJob(
  deps: PollDeps,
  job: JobRow,
  now: () => Date,
  timeoutMs: number,
): Promise<"pending" | "finalized" | "failed" | "noop"> {
  const { db, providers } = deps;
  const provider = providers[job.provider as keyof ProviderMap];
  if (!provider) throw new Error(`Provider "${job.provider}" is not configured`);
  const status = await provider.getStatus(job.providerRequestId!, asModelKey(job.modelKey));

  if (status.state === "completed") {
    return (await finalizeJob(deps, job)) ? "finalized" : "noop";
  }

  const fail = async (error: string) => {
    await db
      .update(videoJob)
      .set({ status: "failed", error, completedAt: now(), costUsd: 0, lockedUntil: null, nextPollAt: null })
      .where(and(eq(videoJob.id, job.id), inArray(videoJob.status, PENDING)));
    return "failed" as const;
  };

  if (status.state === "failed") return fail(status.error);

  const age = job.submittedAt ? now().getTime() - job.submittedAt.getTime() : 0;
  if (age > timeoutMs) {
    return fail(`Timed out after ${Math.round(age / 60_000)} min (provider still "${status.state}")`);
  }

  await db
    .update(videoJob)
    .set({
      status: status.state,
      attempts: job.attempts + 1,
      error: null,
      nextPollAt: new Date(now().getTime() + provider.pollIntervalS * 1000),
      lockedUntil: null,
    })
    .where(and(eq(videoJob.id, job.id), inArray(videoJob.status, PENDING)));
  return "pending";
}
