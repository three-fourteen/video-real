import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { imageAnalysis } from "@/server/db/schema";
import type { CaseDetail } from "@/server/cases/service";
import type { Storage } from "@/server/storage/types";
import { ANALYSIS_VERSION, type ImageAnalysis, type VisionAnalyzer, imageAnalysisOutputSchema, normalizeAnalysis } from "./types";

export type AnalysisRow = typeof imageAnalysis.$inferSelect;

/** Cache key: the exact pixels of both frames, the model and the prompt version. */
export function assetPairHash(startSha: string, endSha: string | null, model: string): string {
  return createHash("sha256")
    .update([`v${ANALYSIS_VERSION}`, model, startSha, endSha ?? "-"].join("|"))
    .digest("hex");
}

/** Null when the stored row no longer matches the schema (e.g. an older format); the UI offers to re-analyse. */
export function parseStoredAnalysis(row: AnalysisRow): ImageAnalysis | null {
  const parsed = imageAnalysisOutputSchema.safeParse(row.result);
  return parsed.success ? parsed.data : null;
}

export async function findAnalysis(db: Db, c: CaseDetail, model: string): Promise<AnalysisRow | null> {
  if (!c.start) return null;
  const hash = assetPairHash(c.start.crop.meta.sha256, c.end?.crop.meta.sha256 ?? null, model);
  const [row] = await db.select().from(imageAnalysis).where(eq(imageAnalysis.assetPairHash, hash));
  return row ?? null;
}

/**
 * Returns the cached analysis for the case's current frames, or runs the
 * analyzer once and stores the result. Re-cropping changes the hash, so a new
 * crop gets a fresh analysis.
 */
export async function analyzeCase(
  deps: { db: Db; storage: Storage; analyzer: VisionAnalyzer },
  c: CaseDetail,
): Promise<{ row: AnalysisRow; cached: boolean }> {
  const { db, storage, analyzer } = deps;
  if (!c.start) throw new Error("El caso no tiene imagen de inicio.");

  const existing = await findAnalysis(db, c, analyzer.model);
  if (existing && parseStoredAnalysis(existing)) return { row: existing, cached: true };

  const start = { data: await storage.read(c.start.crop.storagePath), mime: "image/jpeg" as const };
  const end = c.end ? { data: await storage.read(c.end.crop.storagePath), mime: "image/jpeg" as const } : null;
  // Validate here too: never cache output the page can't read back.
  const raw = imageAnalysisOutputSchema.parse(await analyzer.analyze({ start, end }));
  const result = normalizeAnalysis(raw, !!c.end);

  const hash = assetPairHash(c.start.crop.meta.sha256, c.end?.crop.meta.sha256 ?? null, analyzer.model);
  await db
    .insert(imageAnalysis)
    .values({
      assetPairHash: hash,
      startAssetId: c.start.crop.id,
      endAssetId: c.end?.crop.id ?? null,
      result,
      model: analyzer.model,
    })
    // An unreadable stale row for the same pixels gets replaced.
    .onConflictDoUpdate({ target: imageAnalysis.assetPairHash, set: { result, model: analyzer.model } });
  const [row] = await db.select().from(imageAnalysis).where(eq(imageAnalysis.assetPairHash, hash));
  return { row, cached: false };
}
