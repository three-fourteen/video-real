import { MIN_CROP_WIDTH, maxCropWidth } from "@/lib/crop";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const ACCEPTED_FORMATS = ["jpeg", "png", "webp"] as const;

export type ImageFacts = { format: string | undefined; width: number; height: number; bytes: number };

export type ValidationResult = { ok: true } | { ok: false; error: string };

/**
 * Checks an uploaded image before we store it or spend money on it.
 * `format` comes from decoding the file (sharp), never from the client's MIME type.
 * Messages are user-facing (Spanish).
 */
export function validateImage(facts: ImageFacts): ValidationResult {
  if (facts.bytes > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `La imagen pesa ${(facts.bytes / 1024 / 1024).toFixed(1)} MB; el máximo es 20 MB.` };
  }
  if (!facts.format || !(ACCEPTED_FORMATS as readonly string[]).includes(facts.format)) {
    return { ok: false, error: "Formato no admitido. Usa JPG, PNG o WebP." };
  }
  if (maxCropWidth(facts.width, facts.height) < MIN_CROP_WIDTH) {
    return {
      ok: false,
      error: `Resolución insuficiente (${facts.width}×${facts.height}). Necesitamos poder recortar al menos 1280×720 en 16:9.`,
    };
  }
  return { ok: true };
}
