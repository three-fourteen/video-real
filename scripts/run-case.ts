/**
 * Dev helper until the case page can launch jobs (T15): analyses a case with
 * Claude, compiles each model's prompt from its active template, prints the
 * estimate and, with --yes, submits one job per model. Start `pnpm worker` to
 * poll, download and post-process them.
 *
 * Usage: pnpm run-case <caseId> [--models veo31-fast,kling30] [--duration 4] [--yes]
 * Without --yes it is a dry run (the Claude analysis still runs if not cached).
 */
import { analyzeCase, findAnalysis, parseStoredAnalysis } from "@/server/analysis/service";
import { getAnalyzer } from "@/server/analysis";
import { getCase } from "@/server/cases/service";
import { getCaseSpecState } from "@/server/cases/spec";
import { db } from "@/server/db/client";
import { settings } from "@/server/db/schema";
import { clipCost } from "@/server/eval/estimate";
import { submitJob } from "@/server/jobs/submit";
import { compilePrompt } from "@/server/prompt/compile";
import { getActiveTemplate } from "@/server/prompt/templates";
import { createProviders } from "@/server/providers";
import { mapDuration } from "@/server/providers/duration";
import { asModelKey, getTarget } from "@/server/providers/registry";
import { storage } from "@/server/storage";

const DEFAULT_MODELS = ["veo31-fast", "kling30", "seedance25", "wan27"];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const caseId = process.argv[2];
  if (!caseId || caseId.startsWith("--")) throw new Error("Usage: pnpm run-case <caseId> [--models a,b] [--duration 4] [--yes]");
  const models = (arg("models")?.split(",") ?? DEFAULT_MODELS).map(asModelKey);
  const durationS = arg("duration") ? Number(arg("duration")) : undefined;
  const confirmed = process.argv.includes("--yes");

  const database = db();
  const c = await getCase(database, caseId);
  if (!c?.start) throw new Error(`Case ${caseId} not found or has no start image`);

  const analyzer = getAnalyzer();
  let analysis = null;
  let analysisId: string | null = null;
  if (analyzer) {
    const { row, cached } = await analyzeCase({ db: database, storage: storage(), analyzer }, c);
    analysis = parseStoredAnalysis(row);
    analysisId = row.id;
    console.log(`analysis (${cached ? "cached" : "new"}, ${analyzer.model}):`, JSON.stringify(analysis, null, 2));
  } else {
    const row = await findAnalysis(database, c, "none");
    analysis = row ? parseStoredAnalysis(row) : null;
    console.log("analysis: skipped (no ANTHROPIC_API_KEY)");
  }

  const { spec, check } = await getCaseSpecState(database, c, analysis);
  console.log("spec:", JSON.stringify(spec), check.warnings.length ? `\nwarnings: ${check.warnings.join(" | ")}` : "");
  if (check.errors.length) throw new Error(`Spec errors: ${check.errors.join(" | ")}`);

  const [cfg] = await database.select().from(settings).limit(1);
  const capJob = cfg?.capJobUsd ?? 5;
  const providers = createProviders();

  const plan = [];
  for (const modelKey of models) {
    const target = getTarget(modelKey);
    if (!providers[target.provider]) throw new Error(`${target.label}: provider "${target.provider}" not configured`);
    const tpl = await getActiveTemplate(database, modelKey, spec.mode);
    if (!tpl) throw new Error(`${target.label}: no active template for mode ${spec.mode}`);
    const compiled = compilePrompt({ modelKey, template: tpl, spec, analysis, hasEnd: c.end !== null });
    const d = mapDuration(durationS ?? spec.durationS, target.durations);
    const usd = clipCost(modelKey, d.targetS);
    if (usd > capJob) throw new Error(`${target.label}: $${usd} is over the per-job cap of $${capJob}`);
    plan.push({ modelKey, tpl, compiled, seconds: d.targetS, usd });
    console.log(`\n── ${target.label} · ${d.targetS} s · $${usd.toFixed(2)} (template v${tpl.version})`);
    console.log(`prompt: ${compiled.prompt}`);
    if (compiled.negativePrompt) console.log(`negative: ${compiled.negativePrompt}`);
    if (compiled.adjustments.length) console.log(`adjustments: ${compiled.adjustments.join(" | ")}`);
  }
  const total = plan.reduce((s, p) => s + p.usd, 0);
  console.log(`\nTotal estimate: $${total.toFixed(2)} for ${plan.length} clip(s)`);

  if (!confirmed) {
    console.log("Dry run: add --yes to submit.");
  } else {
    for (const p of plan) {
      const job = await submitJob(
        { db: database, providers },
        {
          propertyId: c.id,
          startAssetId: c.start.crop.id,
          endAssetId: c.end?.crop.id ?? null,
          spec: p.compiled.spec,
          imageAnalysisId: analysisId,
          promptTemplateId: p.tpl.id,
          compiledPrompt: p.compiled.prompt,
          negativePrompt: p.compiled.negativePrompt,
          modelKey: p.modelKey,
          durationS: durationS,
        },
      );
      console.log(`${getTarget(p.modelKey).label}: job ${job.id} → ${job.status}${job.error ? ` (${job.error})` : ""}`);
    }
  }
  await database.$client.end();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await db().$client.end().catch(() => {});
  process.exit(1);
});
