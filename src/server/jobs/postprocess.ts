import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { agency, property, videoJob } from "@/server/db/schema";
import type { PostProcessor } from "@/server/postprocess/types";
import type { Storage } from "@/server/storage/types";

export type PostprocessDeps = {
  db: Db;
  storage: Storage;
  postProcessor: PostProcessor;
  now?: () => Date;
  lockMs?: number;
};

export const finalOutputKey = (jobId: string) => `jobs/${jobId}/final.mp4`;

/** Processes one job waiting in "postprocessing". Returns its id, or null if none. */
export async function postprocessOnce(deps: PostprocessDeps): Promise<{ id: string; ok: boolean } | null> {
  const { db, storage, postProcessor } = deps;
  const now = deps.now ?? (() => new Date());
  const at = sql`${now().toISOString()}::timestamptz`;
  const until = sql`${new Date(now().getTime() + (deps.lockMs ?? 300_000)).toISOString()}::timestamptz`;

  const claimed = await db.execute<{ id: string }>(sql`
    update ${videoJob} set locked_until = ${until}
    where id = (
      select id from ${videoJob}
      where status = 'postprocessing' and (locked_until is null or locked_until < ${at})
      order by created_at
      limit 1
      for update skip locked
    )
    returning id
  `);
  const id = claimed[0]?.id;
  if (!id) return null;

  const [row] = await db
    .select({ job: videoJob, agency })
    .from(videoJob)
    .innerJoin(property, eq(property.id, videoJob.propertyId))
    .innerJoin(agency, eq(agency.id, property.agencyId))
    .where(eq(videoJob.id, id));
  const { job } = row;
  const guard = and(eq(videoJob.id, id), eq(videoJob.status, "postprocessing"));

  try {
    if (!job.rawOutputPath) throw new Error("No raw output to postprocess");
    const logoKey = job.spec.branding.logo ? row.agency.logoPath : null;
    const key = finalOutputKey(id);
    const result = await postProcessor.process({
      inputPath: storage.localPath(job.rawOutputPath),
      outputPath: storage.localPath(key),
      branding: row.agency.branding,
      logoPath: logoKey ? storage.localPath(logoKey) : null,
      showVirtualLabel: job.spec.branding.virtualLabel,
    });
    await db
      .update(videoJob)
      .set({ status: "done", outputPath: key, durationS: result.durationS, completedAt: now(), lockedUntil: null })
      .where(guard);
    return { id, ok: true };
  } catch (err) {
    await db
      .update(videoJob)
      .set({
        status: "failed",
        error: `Postprocess failed: ${err instanceof Error ? err.message : String(err)}`,
        completedAt: now(),
        lockedUntil: null,
      })
      .where(guard);
    return { id, ok: false };
  }
}
