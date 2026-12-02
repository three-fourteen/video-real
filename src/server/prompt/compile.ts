import type { ImageAnalysis } from "@/server/analysis/types";
import { getTarget } from "@/server/providers/registry";
import type { VideoSpec } from "@/server/spec/types";
import { CAMERA_PHRASES, LIGHTING_EN, NEGATIVES_BY_MODE, ROOM_EN } from "./phrases";
import { renderTemplate } from "./render";

export type TemplateInput = { id?: string; version: number; template: string; negativePrompt: string };

export type CompileInput = {
  modelKey: string;
  template: TemplateInput;
  spec: VideoSpec;
  analysis: ImageAnalysis | null;
  /** Whether the case has an end frame (the model may still not accept it). */
  hasEnd: boolean;
  /** Optional free text; only refines the prompt (brief §4). */
  intent?: string | null;
};

export type CompiledPrompt = {
  prompt: string;
  negativePrompt: string | null;
  /** The spec actually compiled, after the safety rules below. */
  spec: VideoSpec;
  /** True when the model gets only the first frame and the change is described in text. */
  firstFrameOnly: boolean;
  /** Human-readable notes on anything the compiler changed (Spanish, for the UI). */
  adjustments: string[];
  templateVersion: number;
};

const WIDE = new Set<VideoSpec["camera"]>(["pan_lr", "pan_rl", "orbit"]);
const MAX_INTENT = 200;

/**
 * Brief §5: in antes_despues the transformation is never combined with a wide
 * camera move. Applied here as well as warned about in the editor, so no
 * caller can bypass it.
 */
export function safeCamera(spec: VideoSpec): { spec: VideoSpec; adjustments: string[] } {
  if (spec.mode !== "antes_despues") return { spec, adjustments: [] };
  if (WIDE.has(spec.camera)) {
    return {
      spec: { ...spec, camera: "static" },
      adjustments: ["Cámara cambiada a estática: en «Antes → Después» no se combina la transformación con movimiento amplio."],
    };
  }
  if (spec.camera === "dolly_in" && spec.speed === "media") {
    return { spec: { ...spec, speed: "lenta" }, adjustments: ["Acercamiento cambiado a lento en «Antes → Después»."] };
  }
  return { spec, adjustments: [] };
}

function transitionSentence(spec: VideoSpec, endFrameUsed: boolean): string {
  switch (spec.mode) {
    case "antes_despues":
      if (spec.transition !== "ia") return ""; // ffmpeg does the transition; the model only animates.
      return endFrameUsed
        ? "The room gradually and seamlessly transforms into the final frame, as if renovated and staged in place."
        : "The room gradually and seamlessly transforms into a renovated, tastefully staged version of itself.";
    case "todo_virtual":
      return "Photorealistic interior visualisation; everything stays consistent from frame to frame.";
    case "recorrido":
      return "Everything in the room stays exactly as it is; only the camera moves.";
  }
}

export function compilePrompt(input: CompileInput): CompiledPrompt {
  const target = getTarget(input.modelKey);
  const { spec, adjustments } = safeCamera(input.spec);

  const wantsEnd = input.hasEnd && spec.mode === "antes_despues" && spec.transition === "ia";
  const endFrameUsed = wantsEnd && target.supportsEndFrame;
  const firstFrameOnly = wantsEnd && !target.supportsEndFrame;
  if (firstFrameOnly) adjustments.push(`${target.label} no admite imagen final: la transformación se describe solo con texto.`);

  const a = input.analysis;
  const keepList = naturalList(a?.keyElements ?? []);
  const vars = {
    room: a ? ROOM_EN[a.roomType] : "room",
    camera: CAMERA_PHRASES[spec.camera][spec.speed],
    keep: keepList ? `Keep the ${keepList} exactly as they are.` : "",
    lighting: a ? LIGHTING_EN[a.lighting] : "natural light",
    transition: transitionSentence(spec, endFrameUsed),
  };

  let body = capitalize(renderTemplate(input.template.template, vars));
  const intent = input.intent?.replace(/\s+/g, " ").trim().slice(0, MAX_INTENT);
  if (intent) body = `${body} Additional detail: ${intent}${/[.!?]$/.test(intent) ? "" : "."}`;

  const extras = input.template.negativePrompt
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const negatives = [...new Set([...NEGATIVES_BY_MODE[spec.mode], ...extras])];

  const base = { spec, firstFrameOnly, adjustments, templateVersion: input.template.version };
  return target.supportsNegativePrompt
    ? { ...base, prompt: body, negativePrompt: negatives.join(", ") }
    : { ...base, prompt: `${body} Avoid: ${negatives.join(", ")}.`, negativePrompt: null };
}

function naturalList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
