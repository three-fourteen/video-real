import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { asset, videoJob } from "@/server/db/schema";
import { clipCost } from "@/server/eval/estimate";
import { mapDuration } from "@/server/providers/duration";
import { getTarget, type ModelKey } from "@/server/providers/registry";
import type { InputAsset, ProviderMap } from "@/server/providers/types";
import type { VideoSpec } from "@/server/spec/types";

export type SubmitJobInput = {
  propertyId: string;
  startAssetId: string;
  endAssetId?: string | null;
  evalCaseId?: string | null;
  spec: VideoSpec;
  userIntent?: string | null;
  imageAnalysisId?: string | null;
  promptTemplateId?: string | null;
  compiledPrompt: string;
  negativePrompt?: string | null;
  modelKey: ModelKey;
  seed?: number | null;
  /** Clip length to request instead of `spec.durationS` (short test runs). */
  durationS?: number;
  /** Reuse to make a retried submit a no-op. Defaults to a fresh UUID. */
  idempotencyKey?: string;
};

export type SubmitDeps = { db: Db; providers: ProviderMap; now?: () => Date };

export type JobRow = typeof videoJob.$inferSelect;

/**
 * Creates the job row first (so nothing is ever submitted without a record),
 * then uploads inputs and submits to the provider. Provider errors mark the
 * job failed with the message; they never throw past this function.
 */
export async function submitJob(deps: SubmitDeps, input: SubmitJobInput): Promise<JobRow> {
  const { db, providers } = deps;
  const now = deps.now ?? (() => new Date());
  const target = getTarget(input.modelKey);
  const provider = providers[target.provider];
  if (!provider) throw new Error(`Provider "${target.provider}" is not configured`);

  const duration = mapDuration(input.durationS ?? input.spec.durationS, target.durations);
  const endAssetId = input.endAssetId ?? null;
  const useEndFrame = endAssetId !== null && target.supportsEndFrame;
  const seed = target.supportsSeed ? (input.seed ?? null) : null;
  const idempotencyKey = input.idempotencyKey ?? randomUUID();

  const [inserted] = await db
    .insert(videoJob)
    .values({
      propertyId: input.propertyId,
      startAssetId: input.startAssetId,
      endAssetId,
      evalCaseId: input.evalCaseId ?? null,
      spec: input.spec,
      userIntent: input.userIntent ?? null,
      imageAnalysisId: input.imageAnalysisId ?? null,
      promptTemplateId: input.promptTemplateId ?? null,
      compiledPrompt: input.compiledPrompt,
      negativePrompt: input.negativePrompt ?? null,
      provider: target.provider,
      modelKey: input.modelKey,
      model: target.endpoint,
      durationRequestedS: duration.requestedS,
      durationTargetS: duration.targetS,
      aspectRatio: input.spec.aspectRatio,
      firstFrameOnly: endAssetId !== null && !useEndFrame,
      seed,
      params: {},
      costUsd: clipCost(input.modelKey, duration.targetS),
      costEstimated: true,
      idempotencyKey,
    })
    .onConflictDoNothing({ target: videoJob.idempotencyKey })
    .returning();

  if (!inserted) {
    // Same idempotency key seen before: return the existing job untouched.
    const [existing] = await db
      .select()
      .from(videoJob)
      .where(eq(videoJob.idempotencyKey, idempotencyKey));
    return existing;
  }

  try {
    const ids = useEndFrame ? [input.startAssetId, endAssetId!] : [input.startAssetId];
    const rows = await db.select().from(asset).where(inArray(asset.id, ids));
    const byId = new Map(rows.map((r) => [r.id, r]));

    const prepare = async (id: string) => {
      const row = byId.get(id);
      if (!row) throw new Error(`Asset ${id} not found`);
      const info: InputAsset = {
        id: row.id,
        storagePath: row.storagePath,
        mime: row.meta.mime,
        remoteUrl: row.remoteUrl,
        remoteUrlExpiresAt: row.remoteUrlExpiresAt,
      };
      const prepared = await provider.prepareInput(info);
      if (prepared.uploaded) {
        await db
          .update(asset)
          .set({ remoteUrl: prepared.uploaded.url, remoteUrlExpiresAt: prepared.uploaded.expiresAt })
          .where(eq(asset.id, row.id));
      }
      return prepared.url;
    };

    const startImageUrl = await prepare(input.startAssetId);
    const endImageUrl = useEndFrame ? await prepare(endAssetId!) : null;

    const result = await provider.submit({
      modelKey: input.modelKey,
      endpoint: target.endpoint,
      prompt: input.compiledPrompt,
      negativePrompt: target.supportsNegativePrompt ? (input.negativePrompt ?? null) : null,
      startImageUrl,
      endImageUrl,
      durationS: duration.targetS,
      aspectRatio: input.spec.aspectRatio,
      seed,
      idempotencyKey,
    });

    const submittedAt = now();
    const [updated] = await db
      .update(videoJob)
      .set({
        providerRequestId: result.requestId,
        params: result.payload,
        submittedAt,
        nextPollAt: new Date(submittedAt.getTime() + provider.pollIntervalS * 1000),
      })
      .where(eq(videoJob.id, inserted.id))
      .returning();
    return updated;
  } catch (err) {
    const [failed] = await db
      .update(videoJob)
      .set({
        status: "failed",
        error: `Submit failed: ${err instanceof Error ? err.message : String(err)}`,
        completedAt: now(),
        costUsd: 0,
      })
      .where(eq(videoJob.id, inserted.id))
      .returning();
    return failed;
  }
}
