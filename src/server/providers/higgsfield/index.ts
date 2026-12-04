import { z } from "zod";
import type { Storage } from "@/server/storage/types";
import { readAsset, reusableRemoteUrl } from "../inputs";
import { getTarget, type ModelKey } from "../registry";
import { ProviderError, type SubmitRequest, type VideoProvider } from "../types";

/**
 * Higgsfield REST adapter (docs.higgsfield.ai, checked 2026-12-04).
 * Auth: `Authorization: Key <id>:<secret>`, server-side only.
 */
export const HIGGSFIELD_BASE_URL = "https://api.higgsfield.ai";

/** Their uploads are tagged "retention=temporary" with no documented TTL; assume a day. */
const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

/** Field that carries the last frame; Kling names it differently. */
const END_FRAME_FIELD: Partial<Record<ModelKey, string>> = { kling30: "last_image_url" };

/**
 * Builds the JSON body for a model. Only fields the model's schema has are
 * sent: Seedance rejects unknown properties. None of these models take an
 * aspect ratio; they follow the input image, which is already cropped to 16:9.
 */
export function buildHiggsfieldInput(req: SubmitRequest): Record<string, unknown> {
  const target = getTarget(req.modelKey);
  const input: Record<string, unknown> = {
    prompt: req.prompt,
    image_url: req.startImageUrl,
    duration: req.durationS,
  };
  if (req.endImageUrl && target.supportsEndFrame) {
    input[END_FRAME_FIELD[req.modelKey] ?? "end_image_url"] = req.endImageUrl;
  }
  if (target.resolution) input.resolution = target.resolution;
  if (target.audio) input[target.audio.param] = target.audio.off;
  if (req.negativePrompt && target.supportsNegativePrompt) input.negative_prompt = req.negativePrompt;
  // Wan accepts seeds in [1, 2147483646].
  if (req.seed !== null && target.supportsSeed && req.seed >= 1) input.seed = req.seed;
  return input;
}

const submitSchema = z.object({ request_id: z.string().min(1) });
const statusSchema = z.object({
  status: z.string(),
  error: z.string().nullish(),
  video: z.object({ url: z.url() }).nullish(),
});
const uploadSchema = z.object({
  public_url: z.url(),
  upload_url: z.url(),
  upload_headers: z.record(z.string(), z.string()).default({}),
});

type Fetch = typeof fetch;

/** Statuses a later retry may fix (rate limits, model busy, server errors). */
const RETRYABLE = new Set([423, 429, 500, 502, 503, 504]);

const HINTS: Record<number, string> = {
  401: "credenciales inválidas (HIGGSFIELD_KEY_ID / HIGGSFIELD_KEY_SECRET)",
  403: "saldo insuficiente en Higgsfield",
};

async function errorFrom(res: Response): Promise<ProviderError> {
  let detail = "";
  try {
    const body = (await res.json()) as { detail?: unknown };
    detail =
      typeof body.detail === "string"
        ? body.detail
        : Array.isArray(body.detail)
          ? body.detail.map((d) => (d as { msg?: string }).msg ?? JSON.stringify(d)).join("; ")
          : JSON.stringify(body);
  } catch {
    detail = res.statusText;
  }
  const hint = HINTS[res.status] ? ` (${HINTS[res.status]})` : "";
  const correlation = res.headers.get("x-correlation-id");
  return new ProviderError(
    `Higgsfield ${res.status}: ${detail}${hint}${correlation ? ` [correlation ${correlation}]` : ""}`,
    RETRYABLE.has(res.status),
  );
}

export function createHiggsfieldProvider({
  keyId,
  keySecret,
  storage,
  fetch: doFetch = globalThis.fetch,
  baseUrl = HIGGSFIELD_BASE_URL,
  now = () => new Date(),
}: {
  keyId: string;
  keySecret: string;
  storage: Storage;
  fetch?: Fetch;
  baseUrl?: string;
  now?: () => Date;
}): VideoProvider {
  const auth = `Key ${keyId}:${keySecret}`;

  async function api<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}${path}`, {
        ...init,
        headers: { Authorization: auth, "Content-Type": "application/json", ...init.headers },
      });
    } catch (err) {
      throw new ProviderError(`Higgsfield: network error: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!res.ok) throw await errorFrom(res);
    const parsed = schema.safeParse(await res.json());
    if (!parsed.success) throw new ProviderError(`Higgsfield: unexpected response from ${path}`, false);
    return parsed.data;
  }

  const getRequest = (requestId: string) =>
    api(`/requests/${encodeURIComponent(requestId)}/status`, statusSchema);

  return {
    id: "higgsfield",
    pollIntervalS: 10,

    async prepareInput(asset) {
      const cached = reusableRemoteUrl(asset, now());
      if (cached) return { url: cached };
      const slot = await api("/files/generate-upload-url", uploadSchema, {
        method: "POST",
        body: JSON.stringify({ content_type: asset.mime }),
      });
      const bytes = await readAsset(storage, asset);
      // Presigned URL: send only the headers it was signed with, never our credentials.
      const put = await doFetch(slot.upload_url, {
        method: "PUT",
        headers: slot.upload_headers,
        body: new Uint8Array(bytes),
      });
      if (!put.ok) throw new ProviderError(`Higgsfield upload failed: ${put.status} ${put.statusText}`);
      return {
        url: slot.public_url,
        uploaded: { url: slot.public_url, expiresAt: new Date(now().getTime() + UPLOAD_TTL_MS) },
      };
    },

    async submit(req) {
      const input = buildHiggsfieldInput(req);
      const { request_id } = await api(`/${req.endpoint}`, submitSchema, {
        method: "POST",
        headers: { "Idempotency-Key": req.idempotencyKey },
        body: JSON.stringify(input),
      });
      return { requestId: request_id, payload: { endpoint: req.endpoint, input } };
    },

    async getStatus(requestId) {
      const res = await getRequest(requestId);
      switch (res.status) {
        case "queued":
          return { state: "queued" };
        case "in_progress":
          return { state: "running" };
        case "completed":
          return { state: "completed" };
        case "failed":
          return { state: "failed", error: `Higgsfield: ${res.error ?? "generation failed"}` };
        case "nsfw":
          return { state: "failed", error: "Higgsfield: bloqueado por moderación de contenido (nsfw)" };
        case "canceled":
          return { state: "failed", error: "Higgsfield: petición cancelada" };
        default:
          throw new ProviderError(`Higgsfield: unknown status "${res.status}"`);
      }
    },

    async fetchResult(requestId) {
      const res = await getRequest(requestId);
      if (res.status !== "completed" || !res.video) {
        throw new ProviderError(`Higgsfield: no video for request in status "${res.status}"`, false);
      }
      // No per-request cost in the API; the registry rate (from /estimate) stands.
      return { videoUrl: res.video.url };
    },
  };
}
