import { describe, expect, it } from "vitest";
import { type ImageAnalysis, normalizeAnalysis } from "./types";

const raw: ImageAnalysis = {
  roomType: "salon",
  isRender: { start: false, end: true },
  samePointOfView: true,
  povSimilarity: 1.4,
  keyElements: [" big window ", "big window", "", "sofa"],
  lighting: "día",
  warnings: [],
};

describe("normalizeAnalysis", () => {
  it("clamps similarity and dedupes elements", () => {
    const a = normalizeAnalysis(raw, true);
    expect(a.povSimilarity).toBe(1);
    expect(a.keyElements).toEqual(["big window", "sofa"]);
  });

  it("forces single-image fields when there is no end frame", () => {
    const a = normalizeAnalysis(raw, false);
    expect(a).toMatchObject({ samePointOfView: null, povSimilarity: 0, isRender: { start: false, end: null } });
  });
});
