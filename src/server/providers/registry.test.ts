import { describe, expect, it } from "vitest";
import { estimateCost } from "@/server/eval/estimate";
import { mapDuration } from "./duration";
import { MODEL_KEYS, MODEL_TARGETS, getTarget, isModelKey, selectableTargets } from "./registry";

const EVAL_TARGETS = ["veo31-fast", "kling30", "seedance25", "wan27"] as const;

describe("registry", () => {
  it("has ascending, non-empty durations and non-negative prices", () => {
    for (const key of MODEL_KEYS) {
      const t = MODEL_TARGETS[key];
      expect(t.durations.length).toBeGreaterThan(0);
      expect([...t.durations]).toEqual([...t.durations].sort((a, b) => a - b));
      expect(t.pricing.usd).toBeGreaterThanOrEqual(0);
    }
  });

  it("looks up keys safely", () => {
    expect(isModelKey("veo31-fast")).toBe(true);
    expect(isModelKey("toString")).toBe(false);
    expect(() => getTarget("nope")).toThrow(/Unknown model key/);
  });

  it("hides internal targets in production", () => {
    expect(selectableTargets(false)).not.toContain("mock");
    expect(selectableTargets(true)).toContain("mock");
  });
});

describe("mapDuration", () => {
  it("keeps a duration the model supports", () => {
    expect(mapDuration(8, [4, 6, 8])).toEqual({ requestedS: 8, targetS: 8, mapped: false });
  });

  it("maps 10 s on Veo to 8 s and flags it", () => {
    expect(mapDuration(10, MODEL_TARGETS["veo31-fast"].durations)).toEqual({
      requestedS: 10,
      targetS: 8,
      mapped: true,
    });
  });

  it("breaks ties towards the longer option", () => {
    expect(mapDuration(5, [4, 6, 8]).targetS).toBe(6);
  });
});

describe("estimateCost", () => {
  it("full eval: 10 cases × 4 targets × 8 s ≈ $46.87", () => {
    const e = estimateCost(EVAL_TARGETS, 10, 8);
    expect(e.clips).toBe(40);
    expect(e.totalUsd).toBeCloseTo(46.87, 1);
  });

  it("smoke test: 2 cases ≈ $9.37", () => {
    expect(estimateCost(EVAL_TARGETS, 2, 8).totalUsd).toBeCloseTo(9.37, 1);
  });

  it("reports per-target mapped durations", () => {
    const veo = estimateCost(["veo31-fast"], 1, 10).targets[0];
    expect(veo).toMatchObject({ durationTargetS: 8, durationMapped: true, clipUsd: 1.2 });
  });

  it("mock is free", () => {
    expect(estimateCost(["mock"], 5, 8).totalUsd).toBe(0);
  });
});
