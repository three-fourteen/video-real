/**
 * Video model targets for the eval. One entry per (provider, model).
 * Capabilities and prices were checked on 2026-12-04: fal via its model
 * schema and pricing API, Higgsfield via its docs and the `/estimate` rate text.
 * `verified: true` means checked against the provider, not yet against a bill.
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
  audio: { param: string; off: boolean | string } | null;
  /** Output resolution sent as `resolution`; null when the model has no such field. */
  resolution: string | null;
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
    resolution: "720p",
    // fal pricing API: one rate; not split by audio on/off.
    pricing: { kind: "per_second", usd: 0.15 },
    altPricing: { provider: "google", usdPerSecond: 0.08, note: "Gemini API, 720p, sin audio" },
    verified: true,
  },
  kling30: {
    // Higgsfield has no Kling 4.0 (Dec 2026); 3.0 Pro is its newest Kling i2v.
    provider: "higgsfield",
    endpoint: "kling-video/v3.0/pro/image-to-video",
    label: "Kling 3.0 Pro",
    durations: [3, 4, 5, 6, 8, 10, 12, 15],
    supportsEndFrame: true,
    supportsNegativePrompt: false,
    supportsSeed: false,
    audio: { param: "sound", off: "off" },
    resolution: null, // always 1080p
    pricing: { kind: "per_second", usd: 0.0962 }, // sound off
    altPricing: { provider: "higgsfield", usdPerSecond: 0.0714, note: "Kling 3.0 Standard, 720p" },
    verified: true,
  },
  seedance25: {
    provider: "higgsfield",
    endpoint: "bytedance/seedance-2.5/image-to-video",
    label: "Seedance 2.5",
    durations: [4, 5, 6, 8, 10, 12, 15],
    supportsEndFrame: true,
    supportsNegativePrompt: false,
    supportsSeed: false,
    audio: { param: "generate_audio", off: false },
    resolution: "720p",
    pricing: { kind: "per_second", usd: 0.2647 },
    altPricing: { provider: "higgsfield", usdPerSecond: 0.1177, note: "480p" },
    verified: true,
  },
  wan27: {
    provider: "higgsfield",
    endpoint: "wan/v2.7/image-to-video",
    label: "Wan 2.7",
    durations: [2, 3, 4, 5, 6, 8, 10, 12, 15],
    supportsEndFrame: true,
    supportsNegativePrompt: true,
    supportsSeed: true,
    audio: null, // no toggle; only an optional driving audio_url
    resolution: "720p",
    pricing: { kind: "per_second", usd: 0.075 },
    verified: true,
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
    resolution: null,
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
