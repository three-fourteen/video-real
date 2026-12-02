import type { ImageAnalysis } from "@/server/analysis/types";
import type { VideoSpec } from "./types";

/**
 * Pure and dependency-free: used by the server (save, generation) and by the
 * client editor so warnings update as the admin changes options.
 */

export type FrameKind = "photo" | "render" | "pano360" | "floorplan" | "scan";

export type SpecContext = {
  hasEnd: boolean;
  /** What the admin declared at upload time. */
  declared: { start: FrameKind | null; end: FrameKind | null };
  analysis: ImageAnalysis | null;
  agencyHasLogo: boolean;
};

export type SpecCheck = {
  /** Generation is blocked while any error is present. */
  errors: string[];
  warnings: string[];
  locks: { virtualLabel: boolean };
};

const WIDE_CAMERA = new Set<VideoSpec["camera"]>(["pan_lr", "pan_rl", "orbit"]);

/** A render is present if the admin declared one or the analysis detected one. */
export function hasRender(c: SpecContext): boolean {
  return (
    c.declared.start === "render" ||
    (c.hasEnd && c.declared.end === "render") ||
    c.analysis?.isRender.start === true ||
    (c.hasEnd && c.analysis?.isRender.end === true)
  );
}

const differentPov = (c: SpecContext) => c.hasEnd && c.analysis?.samePointOfView === false;

/** Brief §3 rules — deterministic, never decided by the LLM. */
export function prefillSpec(c: SpecContext): VideoSpec {
  const render = hasRender(c);
  const common = {
    speed: "lenta" as const,
    aspectRatio: "16:9" as const,
    durationS: 8 as const,
    branding: { logo: c.agencyHasLogo, virtualLabel: render },
    musicTrackId: null,
  };

  if (!c.hasEnd) return { ...common, mode: "recorrido", camera: "dolly_in", transition: "ia" };

  return {
    ...common,
    mode: "antes_despues",
    camera: "static",
    // Different viewpoints: an AI morph between them deforms; cut with ffmpeg instead.
    transition: differentPov(c) ? "crossfade" : "ia",
  };
}

export function checkSpec(spec: VideoSpec, c: SpecContext): SpecCheck {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (spec.mode === "antes_despues" && !c.hasEnd) {
    errors.push("«Antes → Después» necesita dos imágenes: sube una imagen final o elige «Recorrido».");
  }

  if (c.hasEnd && !c.analysis) {
    warnings.push("Analiza las imágenes para comprobar si comparten punto de vista antes de generar.");
  }

  if (differentPov(c)) {
    if (spec.mode === "antes_despues" && spec.transition === "ia") {
      warnings.push(
        "Las imágenes tienen puntos de vista distintos: una transición con IA suele deformar la estancia. Usa «crossfade» o «wipe», o genera dos recorridos y únelos.",
      );
    } else {
      warnings.push(
        "Las imágenes tienen puntos de vista distintos: la transición se hará con ffmpeg, sin IA. Alternativa: generar dos recorridos y unirlos.",
      );
    }
  }

  if (spec.mode === "antes_despues" && (WIDE_CAMERA.has(spec.camera) || (spec.camera === "dolly_in" && spec.speed === "media"))) {
    warnings.push(
      "En «Antes → Después» no se combina la transformación con un movimiento amplio de cámara: es donde más deforman los modelos. Usa cámara estática o un acercamiento lento.",
    );
  }

  if (spec.transition !== "ia" && spec.mode !== "antes_despues") {
    warnings.push("Las transiciones «crossfade»/«wipe» solo se aplican en «Antes → Después»; se ignorarán.");
  }

  if (spec.branding.logo && !c.agencyHasLogo) {
    warnings.push("La agencia no tiene logo configurado: el vídeo saldrá sin logo.");
  }

  return { errors, warnings, locks: { virtualLabel: hasRender(c) } };
}

/** Applies locks; run on every save so a forged request can't drop the label. */
export function enforceSpec(spec: VideoSpec, c: SpecContext): VideoSpec {
  if (!hasRender(c) || spec.branding.virtualLabel) return spec;
  return { ...spec, branding: { ...spec.branding, virtualLabel: true } };
}

export const MODE_LABEL: Record<VideoSpec["mode"], string> = {
  recorrido: "Recorrido",
  antes_despues: "Antes → Después",
  todo_virtual: "Todo virtual",
};

export const CAMERA_LABEL: Record<VideoSpec["camera"], string> = {
  static: "estática",
  dolly_in: "acercamiento",
  pan_lr: "paneo izq. → der.",
  pan_rl: "paneo der. → izq.",
  orbit: "órbita",
};

export function specSummary(spec: VideoSpec): string {
  const camera =
    spec.camera === "static" ? "cámara estática" : `cámara: ${CAMERA_LABEL[spec.camera]}${spec.speed === "lenta" ? " lenta" : ""}`;
  const parts = [MODE_LABEL[spec.mode], camera, `${spec.durationS} s`, spec.aspectRatio];
  if (spec.mode === "antes_despues" && spec.transition !== "ia") parts.push(`transición ${spec.transition}`);
  const brand = [spec.branding.logo && "logo", spec.branding.virtualLabel && "Recreación virtual"].filter(Boolean);
  if (brand.length) parts.push(brand.join(" + "));
  return parts.join(" · ");
}
