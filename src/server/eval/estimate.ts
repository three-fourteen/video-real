import { mapDuration } from "@/server/providers/duration";
import { getTarget, type ModelKey } from "@/server/providers/registry";

export type TargetEstimate = {
  modelKey: ModelKey;
  label: string;
  durationTargetS: number;
  durationMapped: boolean;
  clipUsd: number;
  clips: number;
  totalUsd: number;
};

export type Estimate = { targets: TargetEstimate[]; clips: number; totalUsd: number };

const round = (usd: number) => Math.round(usd * 10000) / 10000;

export function clipCost(modelKey: ModelKey, durationS: number): number {
  const target = getTarget(modelKey);
  return round(target.pricing.usd * durationS);
}

/** Cost of running `caseCount` cases on each target at the requested duration. */
export function estimateCost(
  modelKeys: readonly ModelKey[],
  caseCount: number,
  requestedDurationS: number,
): Estimate {
  if (!Number.isInteger(caseCount) || caseCount < 0) throw new Error("caseCount must be ≥ 0");
  const targets = modelKeys.map((modelKey) => {
    const target = getTarget(modelKey);
    const d = mapDuration(requestedDurationS, target.durations);
    const clipUsd = clipCost(modelKey, d.targetS);
    return {
      modelKey,
      label: target.label,
      durationTargetS: d.targetS,
      durationMapped: d.mapped,
      clipUsd,
      clips: caseCount,
      totalUsd: round(clipUsd * caseCount),
    };
  });
  return {
    targets,
    clips: targets.reduce((n, t) => n + t.clips, 0),
    totalUsd: round(targets.reduce((sum, t) => sum + t.totalUsd, 0)),
  };
}
