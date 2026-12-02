import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import sharp from "sharp";
import { type AnalyzerImage, type ImageAnalysis, type VisionAnalyzer, imageAnalysisOutputSchema } from "./types";

export const CLAUDE_VISION_MODEL = "claude-opus-5-5";

const SYSTEM = `You analyse real-estate images that will be animated into a short video by an image-to-video model.
Return only the requested JSON.
- roomType: the main space shown.
- isRender: true if the image is a 3D render / virtual staging rather than a photograph.
- samePointOfView / povSimilarity: with two images, whether both are taken from the same camera position and angle (1 = identical framing). With one image, use null and 0.
- keyElements: up to 8 short English noun phrases for architectural or furniture elements that must stay unchanged in the video (e.g. "floor-to-ceiling window", "kitchen island"). Only elements visible in the images.
- lighting: overall light in the scene.
- warnings: short notes in Spanish for the operator about anything that could hurt the video (very different viewpoints, embedded text or watermarks, people, heavy distortion, low quality). Empty if none.`;

/** Long edge recommended for vision input; larger images only cost more tokens. */
const MAX_EDGE = 1568;

async function toBase64(img: AnalyzerImage) {
  const resized = await sharp(img.data)
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return resized.toString("base64");
}

export class AnalysisFailedError extends Error {}

export function createClaudeAnalyzer({ apiKey, model = CLAUDE_VISION_MODEL }: { apiKey?: string; model?: string } = {}): VisionAnalyzer {
  const client = new Anthropic(apiKey ? { apiKey } : {});

  async function once(images: { start: AnalyzerImage; end: AnalyzerImage | null }): Promise<ImageAnalysis | null> {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      { type: "text", text: images.end ? "Image 1 (start frame):" : "Image (start frame):" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: await toBase64(images.start) } },
    ];
    if (images.end) {
      content.push(
        { type: "text", text: "Image 2 (end frame):" },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: await toBase64(images.end) } },
      );
    }
    content.push({ type: "text", text: "Analyse these images." });

    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      system: SYSTEM,
      // A short classification task: low effort keeps it fast and cheap.
      output_config: { effort: "low", format: betaZodOutputFormat(imageAnalysisOutputSchema) },
      // Server-side fallback if a safety classifier declines the request.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content }],
    });

    if (response.stop_reason === "refusal") {
      throw new AnalysisFailedError(
        `El modelo rechazó analizar las imágenes${response.stop_details?.category ? ` (${response.stop_details.category})` : ""}.`,
      );
    }
    return response.parsed_output ?? null;
  }

  return {
    model,
    async analyze(images) {
      // One retry if the output didn't parse; then fail visibly.
      for (let attempt = 0; attempt < 2; attempt++) {
        const result = await once(images);
        if (result) return result;
      }
      throw new AnalysisFailedError("El análisis no devolvió un JSON válido tras dos intentos.");
    },
  };
}
