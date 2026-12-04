import type { Storage } from "@/server/storage/types";
import { MODEL_TARGETS, type ModelKey, type ModelTarget } from "./registry";
import type { InputAsset, SubmitRequest } from "./types";

/** In-memory storage stub for adapter tests: only `read` is used. */
export function memoryStorage(files: Record<string, Buffer>): Storage {
  const unused = () => {
    throw new Error("not used in adapter tests");
  };
  return {
    read: async (key) => {
      const f = files[key];
      if (!f) throw new Error(`missing ${key}`);
      return f;
    },
    put: unused,
    stream: unused,
    stat: unused,
    localPath: unused,
    downloadFromUrl: unused,
    delete: unused,
  };
}

export const ASSET: InputAsset = {
  id: "a1",
  storagePath: "assets/p1/a1.jpg",
  mime: "image/jpeg",
  remoteUrl: null,
  remoteUrlExpiresAt: null,
};

export function request(overrides: Partial<SubmitRequest> = {}): SubmitRequest {
  return {
    modelKey: "veo31-fast",
    endpoint: "fal-ai/veo3.1/fast/first-last-frame-to-video",
    prompt: "Slow push-in across the living room.",
    negativePrompt: "people, text",
    startImageUrl: "https://cdn.test/start.jpg",
    endImageUrl: "https://cdn.test/end.jpg",
    durationS: 8,
    aspectRatio: "16:9",
    seed: 42,
    idempotencyKey: "idem-1",
    ...overrides,
  };
}

/**
 * Temporarily overrides a registry entry's capabilities, e.g. to exercise the
 * first-frame-only path now that every real target accepts an end frame.
 * Returns a restore function; call it in afterEach/finally.
 */
export function patchTarget(key: ModelKey, patch: Partial<ModelTarget>): () => void {
  const target = MODEL_TARGETS[key] as ModelTarget;
  const saved = { ...target };
  Object.assign(target, patch);
  return () => {
    for (const k of Object.keys(target) as (keyof ModelTarget)[]) delete target[k];
    Object.assign(target, saved);
  };
}
