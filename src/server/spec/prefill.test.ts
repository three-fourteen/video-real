import { describe, expect, it } from "vitest";
import type { ImageAnalysis } from "@/server/analysis/types";
import { checkSpec, enforceSpec, prefillSpec, specSummary, type SpecContext } from "./prefill";
import type { VideoSpec } from "./types";

const analysis = (over: Partial<ImageAnalysis> = {}): ImageAnalysis => ({
  roomType: "salon",
  isRender: { start: false, end: false },
  samePointOfView: true,
  povSimilarity: 0.9,
  keyElements: [],
  lighting: "día",
  warnings: [],
  ...over,
});

const ctx = (over: Partial<SpecContext> = {}): SpecContext => ({
  hasEnd: true,
  declared: { start: "photo", end: "photo" },
  analysis: analysis(),
  agencyHasLogo: false,
  ...over,
});

describe("prefillSpec — brief rules", () => {
  it("single image → recorrido", () => {
    const s = prefillSpec(ctx({ hasEnd: false, declared: { start: "photo", end: null }, analysis: analysis({ samePointOfView: null }) }));
    expect(s.mode).toBe("recorrido");
    expect(s.transition).toBe("ia");
  });

  it("two images, same point of view → antes_despues, static camera, slow", () => {
    const s = prefillSpec(ctx());
    expect(s).toMatchObject({ mode: "antes_despues", camera: "static", speed: "lenta", transition: "ia" });
  });

  it("two images, different point of view → antes_despues with ffmpeg crossfade + warning", () => {
    const c = ctx({ analysis: analysis({ samePointOfView: false, povSimilarity: 0.3 }) });
    const s = prefillSpec(c);
    expect(s).toMatchObject({ mode: "antes_despues", camera: "static", transition: "crossfade" });
    expect(checkSpec(s, c).warnings.join(" ")).toMatch(/puntos? de vista/i);
  });

  it("any render (declared or detected) → virtualLabel on and locked", () => {
    const declared = ctx({ declared: { start: "photo", end: "render" } });
    expect(prefillSpec(declared).branding.virtualLabel).toBe(true);
    expect(checkSpec(prefillSpec(declared), declared).locks.virtualLabel).toBe(true);

    const detected = ctx({ analysis: analysis({ isRender: { start: true, end: false } }) });
    expect(prefillSpec(detected).branding.virtualLabel).toBe(true);
    expect(checkSpec(prefillSpec(detected), detected).locks.virtualLabel).toBe(true);
  });

  it("no render → virtualLabel off and unlocked", () => {
    const s = prefillSpec(ctx());
    expect(s.branding.virtualLabel).toBe(false);
    expect(checkSpec(s, ctx()).locks.virtualLabel).toBe(false);
  });

  it("logo on by default only when the agency has a logo", () => {
    expect(prefillSpec(ctx({ agencyHasLogo: true })).branding.logo).toBe(true);
    expect(prefillSpec(ctx()).branding.logo).toBe(false);
  });

  it("without analysis, two images still prefill antes_despues and warn", () => {
    const c = ctx({ analysis: null });
    const s = prefillSpec(c);
    expect(s.mode).toBe("antes_despues");
    expect(checkSpec(s, c).warnings.join(" ")).toMatch(/analiza/i);
  });

  it("defaults: 16:9, 8 s, no music", () => {
    expect(prefillSpec(ctx())).toMatchObject({ aspectRatio: "16:9", durationS: 8, musicTrackId: null });
  });
});

describe("checkSpec", () => {
  const base = (over: Partial<VideoSpec>): VideoSpec => ({ ...prefillSpec(ctx()), ...over });

  it("warns when antes_despues is combined with a wide camera move", () => {
    for (const camera of ["pan_lr", "pan_rl", "orbit"] as const) {
      expect(checkSpec(base({ camera }), ctx()).warnings.join(" ")).toMatch(/movimiento amplio/i);
    }
    expect(checkSpec(base({ camera: "dolly_in", speed: "media" }), ctx()).warnings.join(" ")).toMatch(/movimiento amplio/i);
    expect(checkSpec(base({ camera: "dolly_in", speed: "lenta" }), ctx()).warnings).toEqual([]);
  });

  it("blocks antes_despues with a single image", () => {
    const c = ctx({ hasEnd: false, declared: { start: "photo", end: null } });
    expect(checkSpec(base({ mode: "antes_despues" }), c).errors.length).toBeGreaterThan(0);
  });

  it("warns when an AI transition is kept with different points of view", () => {
    const c = ctx({ analysis: analysis({ samePointOfView: false }) });
    expect(checkSpec(base({ transition: "ia" }), c).warnings.join(" ")).toMatch(/crossfade|wipe/);
  });

  it("warns when logo is on but the agency has no logo", () => {
    expect(checkSpec(base({ branding: { logo: true, virtualLabel: false } }), ctx()).warnings.join(" ")).toMatch(/logo/i);
  });
});

describe("enforceSpec", () => {
  it("forces virtualLabel back on when a render is present", () => {
    const c = ctx({ declared: { start: "render", end: "photo" } });
    const tampered: VideoSpec = { ...prefillSpec(c), branding: { logo: false, virtualLabel: false } };
    expect(enforceSpec(tampered, c).branding.virtualLabel).toBe(true);
  });
});

describe("specSummary", () => {
  it("reads like the brief's example", () => {
    const c = ctx({ declared: { start: "photo", end: "render" }, agencyHasLogo: true });
    expect(specSummary(prefillSpec(c))).toBe("Antes → Después · cámara estática · 8 s · 16:9 · logo + Recreación virtual");
  });
});
