import { describe, expect, it } from "vitest";
import type { ImageAnalysis } from "@/server/analysis/types";
import { MODEL_KEYS } from "@/server/providers/registry";
import { patchTarget } from "@/server/providers/testing";
import type { VideoSpec } from "@/server/spec/types";
import { compilePrompt, safeCamera } from "./compile";
import { DEFAULT_TEMPLATES } from "./defaults";
import { NEGATIVES_BY_MODE } from "./phrases";
import { renderTemplate, TEMPLATE_VARS, unknownPlaceholders } from "./render";

const analysis: ImageAnalysis = {
  roomType: "salon",
  isRender: { start: false, end: true },
  samePointOfView: true,
  povSimilarity: 0.9,
  keyElements: ["large window", "oak floor"],
  lighting: "día",
  warnings: [],
};

const spec = (over: Partial<VideoSpec> = {}): VideoSpec => ({
  mode: "antes_despues",
  camera: "static",
  speed: "lenta",
  aspectRatio: "16:9",
  durationS: 8,
  transition: "ia",
  branding: { logo: false, virtualLabel: true },
  musicTrackId: null,
  ...over,
});

const tpl = (modelKey: string, mode: VideoSpec["mode"]) => ({ version: 1, ...DEFAULT_TEMPLATES[modelKey][mode], negativePrompt: DEFAULT_TEMPLATES[modelKey][mode].negativePrompt ?? "" });

describe("renderTemplate", () => {
  const vars = Object.fromEntries(TEMPLATE_VARS.map((v) => [v, v.toUpperCase()])) as Record<(typeof TEMPLATE_VARS)[number], string>;
  it("fills placeholders and tidies empty clauses", () => {
    expect(renderTemplate("A {{room}}. {{ camera }}  {{keep}} .", { ...vars, keep: "" })).toBe("A ROOM. CAMERA.");
  });
  it("rejects unknown placeholders", () => {
    expect(unknownPlaceholders("{{room}} {{mood}} {{mood}}")).toEqual(["mood"]);
    expect(() => renderTemplate("{{mood}}", vars)).toThrow(/mood/);
  });
});

describe("compilePrompt — snapshots per model", () => {
  for (const modelKey of MODEL_KEYS) {
    for (const mode of ["recorrido", "antes_despues", "todo_virtual"] as const) {
      it(`${modelKey} · ${mode}`, () => {
        const out = compilePrompt({
          modelKey,
          template: tpl(modelKey, mode),
          spec: spec({ mode, camera: mode === "recorrido" ? "dolly_in" : "static" }),
          analysis,
          hasEnd: mode !== "recorrido",
        });
        expect({ prompt: out.prompt, negativePrompt: out.negativePrompt, firstFrameOnly: out.firstFrameOnly }).toMatchSnapshot();
      });
    }
  }
});

describe("compilePrompt — rules", () => {
  it("antes_despues never compiles with a wide camera move", () => {
    for (const camera of ["pan_lr", "pan_rl", "orbit"] as const) {
      const out = compilePrompt({ modelKey: "veo31-fast", template: tpl("veo31-fast", "antes_despues"), spec: spec({ camera }), analysis, hasEnd: true });
      expect(out.spec.camera).toBe("static");
      expect(out.prompt).toMatch(/completely still/);
      expect(out.adjustments.length).toBe(1);
    }
    expect(safeCamera(spec({ camera: "dolly_in", speed: "media" })).spec.speed).toBe("lenta");
    expect(safeCamera(spec({ mode: "recorrido", camera: "orbit" })).spec.camera).toBe("orbit");
  });

  it("folds negatives into the prompt when the model has no negative field", () => {
    const out = compilePrompt({ modelKey: "seedance25", template: tpl("seedance25", "recorrido"), spec: spec({ mode: "recorrido" }), analysis, hasEnd: false });
    expect(out.negativePrompt).toBeNull();
    expect(out.prompt).toMatch(/Avoid: people, .*fast motion, shaky camera\.$/);
  });

  it("keeps negatives separate when the model supports them, adding template extras without duplicates", () => {
    const out = compilePrompt({
      modelKey: "wan27",
      template: { version: 2, template: "{{room}}.", negativePrompt: "people, blur" },
      spec: spec(),
      analysis,
      hasEnd: true,
    });
    expect(out.negativePrompt).toBe([...NEGATIVES_BY_MODE.antes_despues, "blur"].join(", "));
    expect(out.prompt).not.toMatch(/Avoid/);
    expect(out.templateVersion).toBe(2);
  });

  it("furniture may change only in antes_despues", () => {
    expect(NEGATIVES_BY_MODE.antes_despues.join()).not.toMatch(/furniture/);
    expect(NEGATIVES_BY_MODE.recorrido.join()).toMatch(/furniture/);
    expect(NEGATIVES_BY_MODE.todo_virtual.join()).toMatch(/furniture/);
  });

  it("describes the transformation in text when the model has no end frame", () => {
    const restore = patchTarget("wan27", { supportsEndFrame: false });
    let out;
    try {
      out = compilePrompt({ modelKey: "wan27", template: tpl("wan27", "antes_despues"), spec: spec(), analysis, hasEnd: true });
    } finally {
      restore();
    }
    expect(out.firstFrameOnly).toBe(true);
    expect(out.prompt).toMatch(/renovated, tastefully staged version of itself\. Keep the large window and oak floor exactly/);
    expect(out.adjustments.join()).toMatch(/no admite imagen final/);
  });

  it("ffmpeg transitions leave the model to animate only", () => {
    const out = compilePrompt({ modelKey: "veo31-fast", template: tpl("veo31-fast", "antes_despues"), spec: spec({ transition: "crossfade" }), analysis, hasEnd: true });
    expect(out.prompt).not.toMatch(/transforms/);
    expect(out.firstFrameOnly).toBe(false);
  });

  it("works without analysis", () => {
    const out = compilePrompt({ modelKey: "veo31-fast", template: tpl("veo31-fast", "recorrido"), spec: spec({ mode: "recorrido" }), analysis: null, hasEnd: false });
    expect(out.prompt).toMatch(/of a room in natural light/);
    expect(out.prompt).not.toMatch(/Keep the/);
  });

  it("appends a trimmed, length-capped intent", () => {
    const out = compilePrompt({
      modelKey: "veo31-fast",
      template: tpl("veo31-fast", "recorrido"),
      spec: spec({ mode: "recorrido" }),
      analysis,
      hasEnd: false,
      intent: `  end on the   window ${"x".repeat(300)}`,
    });
    expect(out.prompt).toMatch(/Additional detail: end on the window x+\.$/);
    expect(out.prompt.split("Additional detail: ")[1].length).toBeLessThanOrEqual(201);
  });

  it("every default template only uses known placeholders", () => {
    for (const modes of Object.values(DEFAULT_TEMPLATES))
      for (const t of Object.values(modes)) expect(unknownPlaceholders(t.template)).toEqual([]);
  });
});
