import { eq } from "drizzle-orm";
import type { ImageAnalysis } from "@/server/analysis/types";
import type { Db } from "@/server/db/client";
import { agency, property } from "@/server/db/schema";
import { checkSpec, enforceSpec, prefillSpec, type SpecCheck, type SpecContext } from "@/server/spec/prefill";
import { type VideoSpec, videoSpecSchema } from "@/server/spec/types";
import type { CaseDetail } from "./service";

export type CaseSpecState = {
  context: SpecContext;
  prefill: VideoSpec;
  /** The spec generation will use: the saved one (locks re-applied) or the prefill. */
  spec: VideoSpec;
  isCustom: boolean;
  check: SpecCheck;
};

export async function specContext(db: Db, c: CaseDetail, analysis: ImageAnalysis | null): Promise<SpecContext> {
  const [ag] = await db.select({ logoPath: agency.logoPath }).from(agency).where(eq(agency.id, c.agencyId));
  return {
    hasEnd: c.end !== null,
    declared: { start: c.start?.crop.kind ?? null, end: c.end?.crop.kind ?? null },
    analysis,
    agencyHasLogo: !!ag?.logoPath,
  };
}

export async function getCaseSpecState(db: Db, c: CaseDetail, analysis: ImageAnalysis | null): Promise<CaseSpecState> {
  const context = await specContext(db, c, analysis);
  const prefill = prefillSpec(context);
  const saved = c.spec ? videoSpecSchema.safeParse(c.spec) : null;
  const spec = saved?.success ? enforceSpec(saved.data, context) : prefill;
  return { context, prefill, spec, isCustom: !!saved?.success, check: checkSpec(spec, context) };
}

/** Validates, re-applies locks and stores. Throws ZodError on malformed input. */
export async function saveCaseSpec(db: Db, c: CaseDetail, analysis: ImageAnalysis | null, input: unknown) {
  const context = await specContext(db, c, analysis);
  const spec = enforceSpec(videoSpecSchema.parse(input), context);
  await db.update(property).set({ spec }).where(eq(property.id, c.id));
  return { spec, check: checkSpec(spec, context) };
}

export async function resetCaseSpec(db: Db, propertyId: string) {
  await db.update(property).set({ spec: null }).where(eq(property.id, propertyId));
}
