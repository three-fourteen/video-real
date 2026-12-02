/**
 * Video model targets for the eval. One entry per (provider, model).
 * Fields marked `verified: false` come from marketing pages or estimates and
 * are confirmed against provider docs when the adapter is built (T9/T10).
 */
export type ProviderId = "fal" | "higgsfield" | "mock";

export type Pricing = { kind: "per_second"; usd: number };

export type ModelTarget = {
  provider: ProviderId;
  /** Provider endpoint / model id. */
  endpoint: string;
  label: string;
  /** Allowed clip durations in seconds, ascending. */
  durations: readonly number[];
  supportsEndFrame: boolean;
  supportsNegativePrompt: boolean;
  supportsSeed: boolean;
  /** How to turn audio off; `off` is the value sent for "no audio". */
  audio: { param: string; off: boolean } | null;
  pricing: Pricing;
  /** Cheapest known price for the same model elsewhere (results table only). */
  altPricing?: { provider: string; usdPerSecond: number; note?: string };
  verified: boolean;
  /** Hidden from the admin UI target pickers (used by tests and local dev). */
  internal?: boolean;
};

export const MODEL_TARGETS = {
  "veo31-fast": {
    provider: "fal",
    endpoint: "fal-ai/veo3.1/fast/first-last-frame-to-video",
    label: "Veo 3.1 Fast",
    durations: [4, 6, 8],
    supportsEndFrame: true,
    supportsNegativePrompt: true,
    supportsSeed: true,
    audio: { param: "generate_audio", off: false },
    pricing: { kind: "per_second", usd: 0.15 },
    altPricing: { provider: "google", usdPerSecond: 0.08, note: "Gemini API, 720p, sin audio" },
    verified: false,
  },
  kling40: {
    provider: "higgsfield",
    endpoint: "kling/v4.0/image-to-video",
    label: "Kling 4.0",
    durations: [5, 8, 10],
    supportsEndFrame: true,
    supportsNegativePrompt: true,
    supportsSeed: false,
    audio: null,
    pricing: { kind: "per_second", usd: 0.126 },
    verified: false,
  },
  seedance25: {
    provider: "higgsfield",
    endpoint: "bytedance/seedance-2.5/image-to-video",
    label: "Seedance 2.5",
    durations: [4, 5, 6, 8, 10],
    supportsEndFrame: true,
    supportsNegativePrompt: false,
    supportsSeed: false,
    audio: { param: "generate_audio", off: false },
    pricing: { kind: "per_second", usd: 0.1177 },
    verified: false,
  },
  wan27: {
    provider: "higgsfield",
    endpoint: "wan/v2.7/image-to-video",
    label: "Wan 2.7",
    durations: [5, 8, 10],
    supportsEndFrame: false,
    supportsNegativePrompt: true,
    supportsSeed: true,
    audio: null,
    pricing: { kind: "per_second", usd: 0.075 },
    verified: false,
  },
  mock: {
    provider: "mock",
    endpoint: "mock/v1",
    label: "Mock (sin coste)",
    durations: [4, 5, 6, 8, 10],
    supportsEndFrame: true,
    supportsNegativePrompt: true,
    supportsSeed: true,
    audio: null,
    pricing: { kind: "per_second", usd: 0 },
    verified: true,
    internal: true,
  },
} as const satisfies Record<string, ModelTarget>;

export type ModelKey = keyof typeof MODEL_TARGETS;

export const MODEL_KEYS = Object.keys(MODEL_TARGETS) as ModelKey[];

export function isModelKey(value: string): value is ModelKey {
  return Object.hasOwn(MODEL_TARGETS, value);
}

/** Narrows a stored model key, throwing if it is no longer in the registry. */
export function asModelKey(key: string): ModelKey {
  if (!isModelKey(key)) throw new Error(`Unknown model key: ${key}`);
  return key;
}

export function getTarget(key: string): ModelTarget {
  if (!isModelKey(key)) throw new Error(`Unknown model key: ${key}`);
  return MODEL_TARGETS[key];
}

/** Targets selectable in the admin UI (excludes internal ones like mock in production). */
export function selectableTargets(includeInternal = process.env.NODE_ENV !== "production") {
  return MODEL_KEYS.filter((k) => includeInternal || !("internal" in MODEL_TARGETS[k]));
}
