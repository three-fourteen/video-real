import { ApiError } from "@fal-ai/client";
import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../types";
import { ASSET, memoryStorage, request } from "../testing";
import { buildFalInput, createFalProvider, falEndpoint, type FalApi } from ".";

const NOW = new Date("2026-12-04T12:00:00Z");

function fakeApi(overrides: Partial<FalApi> = {}): FalApi {
  return {
    upload: vi.fn(async () => "https://v3.fal.media/files/abc/start.jpg"),
    submit: vi.fn(async () => ({ request_id: "req-1" })),
    status: vi.fn(async () => ({ status: "IN_QUEUE" })),
    result: vi.fn(async () => ({ data: { video: { url: "https://v3.fal.media/files/out.mp4" } } })),
    ...overrides,
  };
}

const storage = memoryStorage({ [ASSET.storagePath]: Buffer.from("jpeg-bytes") });
const provider = (api: FalApi) => createFalProvider({ api, storage, now: () => NOW });

describe("buildFalInput", () => {
  it("maps first+last frame with audio off, 720p and a string duration", () => {
    expect(buildFalInput(request())).toEqual({
      prompt: "Slow push-in across the living room.",
      first_frame_url: "https://cdn.test/start.jpg",
      last_frame_url: "https://cdn.test/end.jpg",
      duration: "8s",
      aspect_ratio: "16:9",
      resolution: "720p",
      generate_audio: false,
      negative_prompt: "people, text",
      seed: 42,
      auto_fix: false,
    });
  });

  it("uses image_url and omits empty optionals without an end frame", () => {
    const input = buildFalInput(request({ endImageUrl: null, negativePrompt: null, seed: null }));
    expect(input.image_url).toBe("https://cdn.test/start.jpg");
    expect(input).not.toHaveProperty("first_frame_url");
    expect(input).not.toHaveProperty("negative_prompt");
    expect(input).not.toHaveProperty("seed");
  });

  it("switches to the image-to-video endpoint only when there is no end frame", () => {
    expect(falEndpoint(request())).toBe("fal-ai/veo3.1/fast/first-last-frame-to-video");
    expect(falEndpoint(request({ endImageUrl: null }))).toBe("fal-ai/veo3.1/fast/image-to-video");
  });
});

describe("fal provider", () => {
  it("uploads an asset once and returns a cacheable URL", async () => {
    const api = fakeApi();
    const out = await provider(api).prepareInput(ASSET);
    expect(out.url).toBe("https://v3.fal.media/files/abc/start.jpg");
    expect(out.uploaded?.expiresAt?.getTime()).toBe(NOW.getTime() + 7 * 24 * 3600 * 1000);
    const blob = vi.mocked(api.upload).mock.calls[0][0];
    expect(blob.type).toBe("image/jpeg");
  });

  it("reuses a cached URL that is still valid, re-uploads one about to expire", async () => {
    const api = fakeApi();
    const p = provider(api);
    const fresh = { ...ASSET, remoteUrl: "https://cdn.test/cached.jpg", remoteUrlExpiresAt: new Date(NOW.getTime() + 86_400_000) };
    expect(await p.prepareInput(fresh)).toEqual({ url: "https://cdn.test/cached.jpg" });
    expect(api.upload).not.toHaveBeenCalled();
    const stale = { ...fresh, remoteUrlExpiresAt: new Date(NOW.getTime() + 60_000) };
    expect((await p.prepareInput(stale)).uploaded).toBeDefined();
  });

  it("submits and records the exact endpoint and input", async () => {
    const api = fakeApi();
    const res = await provider(api).submit(request({ endImageUrl: null }));
    expect(res.requestId).toBe("req-1");
    expect(res.payload.endpoint).toBe("fal-ai/veo3.1/fast/image-to-video");
    expect(vi.mocked(api.submit).mock.calls[0][0]).toBe("fal-ai/veo3.1/fast/image-to-video");
  });

  it.each([
    [{ status: "IN_QUEUE" }, { state: "queued" }],
    [{ status: "IN_PROGRESS" }, { state: "running" }],
    [{ status: "COMPLETED" }, { state: "completed" }],
    [{ status: "COMPLETED", error: "content policy" }, { state: "failed", error: "fal: content policy" }],
  ])("maps status %j", async (raw, expected) => {
    const api = fakeApi({ status: vi.fn(async () => raw) });
    expect(await provider(api).getStatus("req-1", "veo31-fast")).toEqual(expected);
  });

  it("parses the video URL from the result", async () => {
    expect(await provider(fakeApi()).fetchResult("req-1", "veo31-fast")).toEqual({
      videoUrl: "https://v3.fal.media/files/out.mp4",
    });
  });

  it("flags a result without a video as non-retryable", async () => {
    const api = fakeApi({ result: vi.fn(async () => ({ data: { nope: true } })) });
    await expect(provider(api).fetchResult("req-1", "veo31-fast")).rejects.toMatchObject({ retryable: false });
  });

  it("turns API errors into ProviderErrors: 422 is final, 503 can be retried", async () => {
    const bad = new ApiError({ message: "Unprocessable", status: 422, body: { detail: [{ msg: "duration invalid" }] } });
    const api = fakeApi({ submit: vi.fn(async () => Promise.reject(bad)) });
    const err = await provider(api).submit(request()).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ message: "fal 422: duration invalid", retryable: false });

    const busy = new ApiError({ message: "Unavailable", status: 503, body: {} });
    const api2 = fakeApi({ status: vi.fn(async () => Promise.reject(busy)) });
    await expect(provider(api2).getStatus("req-1", "veo31-fast")).rejects.toMatchObject({ retryable: true });
  });
});
