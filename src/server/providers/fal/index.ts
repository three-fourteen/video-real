import { ApiError, createFalClient } from "@fal-ai/client";
import { z } from "zod";
import type { Storage } from "@/server/storage/types";
import { readAsset, reusableRemoteUrl } from "../inputs";
import { getTarget, type ModelKey } from "../registry";
import { ProviderError, type SubmitRequest, type VideoProvider } from "../types";

/** Uploads to fal storage are asked to live this long. */
const UPLOAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The slice of the fal client this adapter uses; faked in tests. */
export type FalApi = {
  upload(file: Blob): Promise<string>;
  submit(endpoint: string, input: Record<string, unknown>): Promise<{ request_id: string }>;
  status(endpoint: string, requestId: string): Promise<{ status: string; error?: unknown }>;
  result(endpoint: string, requestId: string): Promise<{ data: unknown }>;
};

export function createFalApi(key: string): FalApi {
  const fal = createFalClient({ credentials: key });
  return {
    upload: (file) => fal.storage.upload(file, { lifecycle: { expiresIn: "7d" } }),
    submit: (endpoint, input) => fal.queue.submit(endpoint, { input }),
    status: (endpoint, requestId) => fal.queue.status(endpoint, { requestId, logs: false }),
    result: (endpoint, requestId) => fal.queue.result(endpoint, { requestId }),
  };
}

/**
 * Veo's first+last frame endpoint requires a last frame. Without one (a
 * first-frame-only case) we call the sibling image-to-video endpoint, which
 * lives in the same fal app, so status and result URLs are the same.
 */
export function falEndpoint(req: Pick<SubmitRequest, "endpoint" | "endImageUrl">): string {
  if (req.endImageUrl || !req.endpoint.endsWith("/first-last-frame-to-video")) return req.endpoint;
  return req.endpoint.replace(/\/first-last-frame-to-video$/, "/image-to-video");
}

export function buildFalInput(req: SubmitRequest): Record<string, unknown> {
  const target = getTarget(req.modelKey);
  const input: Record<string, unknown> = {
    prompt: req.prompt,
    duration: `${req.durationS}s`,
    aspect_ratio: req.aspectRatio,
    auto_fix: false,
  };
  if (req.endImageUrl) {
    input.first_frame_url = req.startImageUrl;
    input.last_frame_url = req.endImageUrl;
  } else {
    input.image_url = req.startImageUrl;
  }
  if (target.resolution) input.resolution = target.resolution;
  if (target.audio) input[target.audio.param] = target.audio.off;
  if (req.negativePrompt) input.negative_prompt = req.negativePrompt;
  if (req.seed !== null) input.seed = req.seed;
  return input;
}

const resultSchema = z.object({ video: z.object({ url: z.url() }) });

export function falErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | undefined;
    const detail = body?.detail;
    const text =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((d) => (d as { msg?: string }).msg ?? JSON.stringify(d)).join("; ")
          : err.message;
    return `fal ${err.status}: ${text}`;
  }
  return err instanceof Error ? err.message : String(err);
}

/** 4xx (except 429) means bad input or auth: retrying won't help. */
function toProviderError(err: unknown): ProviderError {
  const retryable = !(err instanceof ApiError) || err.status === 429 || err.status >= 500;
  return new ProviderError(falErrorMessage(err), retryable);
}

export function createFalProvider({
  api,
  storage,
  now = () => new Date(),
}: {
  api: FalApi;
  storage: Storage;
  now?: () => Date;
}): VideoProvider {
  const endpointFor = (modelKey: ModelKey) => getTarget(modelKey).endpoint;

  return {
    id: "fal",
    pollIntervalS: 10,

    async prepareInput(asset) {
      const cached = reusableRemoteUrl(asset, now());
      if (cached) return { url: cached };
      const bytes = await readAsset(storage, asset);
      try {
        const url = await api.upload(new Blob([new Uint8Array(bytes)], { type: asset.mime }));
        return { url, uploaded: { url, expiresAt: new Date(now().getTime() + UPLOAD_TTL_MS) } };
      } catch (err) {
        throw toProviderError(err);
      }
    },

    async submit(req) {
      const endpoint = falEndpoint(req);
      const input = buildFalInput(req);
      try {
        const { request_id } = await api.submit(endpoint, input);
        return { requestId: request_id, payload: { endpoint, input } };
      } catch (err) {
        throw toProviderError(err);
      }
    },

    async getStatus(requestId, modelKey) {
      let res: { status: string; error?: unknown };
      try {
        res = await api.status(endpointFor(modelKey), requestId);
      } catch (err) {
        throw toProviderError(err);
      }
      switch (res.status) {
        case "IN_QUEUE":
          return { state: "queued" };
        case "IN_PROGRESS":
          return { state: "running" };
        case "COMPLETED":
          // fal reports failed requests as COMPLETED with an error.
          return res.error ? { state: "failed", error: `fal: ${String(res.error)}` } : { state: "completed" };
        default:
          throw new ProviderError(`fal: unknown status "${res.status}"`);
      }
    },

    async fetchResult(requestId, modelKey) {
      let data: unknown;
      try {
        ({ data } = await api.result(endpointFor(modelKey), requestId));
      } catch (err) {
        throw toProviderError(err);
      }
      const parsed = resultSchema.safeParse(data);
      if (!parsed.success) throw new ProviderError("fal: result has no video URL", false);
      // fal returns no per-request cost; the registry price (from fal's pricing API) stands.
      return { videoUrl: parsed.data.video.url };
    },
  };
}
