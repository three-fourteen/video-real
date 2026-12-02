import { z } from "zod";

/**
 * What the vision model returns (brief §2). Kept to JSON-schema features that
 * structured outputs support: no numeric bounds or optional keys here — bounds
 * are enforced afterwards by normalizeAnalysis().
 */
export const imageAnalysisOutputSchema = z.object({
  roomType: z.enum(["salon", "cocina", "dormitorio", "baño", "terraza", "exterior", "otro"]),
  isRender: z.object({ start: z.boolean(), end: z.boolean().nullable() }),
  /** null when there is only one image. */
  samePointOfView: z.boolean().nullable(),
  /** 0–1; 0 when there is only one image. */
  povSimilarity: z.number(),
  /** Short English noun phrases to preserve, used verbatim in video prompts. */
  keyElements: z.array(z.string()),
  lighting: z.enum(["día", "atardecer", "noche", "interior"]),
  /** Short Spanish notes for the admin (e.g. "puntos de vista muy distintos"). */
  warnings: z.array(z.string()),
});

export type ImageAnalysis = z.infer<typeof imageAnalysisOutputSchema>;

/** Domain rules on top of the model output: clamp, dedupe, keep it consistent. */
export function normalizeAnalysis(raw: ImageAnalysis, hasEnd: boolean): ImageAnalysis {
  const clean = (items: string[], max: number) =>
    [...new Set(items.map((s) => s.trim()).filter(Boolean))].slice(0, max);
  return {
    ...raw,
    isRender: { start: raw.isRender.start, end: hasEnd ? (raw.isRender.end ?? false) : null },
    samePointOfView: hasEnd ? (raw.samePointOfView ?? false) : null,
    povSimilarity: hasEnd ? Math.min(1, Math.max(0, raw.povSimilarity)) : 0,
    keyElements: clean(raw.keyElements, 8),
    warnings: clean(raw.warnings, 6),
  };
}

export type AnalyzerImage = { data: Buffer; mime: "image/jpeg" };

export interface VisionAnalyzer {
  /** Model id, stored with the analysis and part of the cache key. */
  readonly model: string;
  analyze(images: { start: AnalyzerImage; end: AnalyzerImage | null }): Promise<ImageAnalysis>;
}

/** Bump when the prompt or schema changes, so cached analyses are recomputed. */
export const ANALYSIS_VERSION = 1;
