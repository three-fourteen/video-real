import { describe, expect, it, vi } from "vitest";
import { getTarget } from "../registry";
import { ASSET, memoryStorage, request } from "../testing";
import { buildHiggsfieldInput, createHiggsfieldProvider } from ".";

const NOW = new Date("2026-12-04T12:00:00Z");
const BASE = "https://hf.test";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function setup(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => handler(String(url), init ?? {}));
  const provider = createHiggsfieldProvider({
    keyId: "kid",
    keySecret: "ksecret",
    storage: memoryStorage({ [ASSET.storagePath]: Buffer.from("jpeg-bytes") }),
    fetch: fetch as unknown as typeof globalThis.fetch,
    baseUrl: BASE,
    now: () => NOW,
  });
  return { fetch, provider };
}

const hf = (modelKey: "kling30" | "seedance25" | "wan27", o = {}) =>
  request({ modelKey, endpoint: getTarget(modelKey).endpoint, ...o });

describe("buildHiggsfieldInput", () => {
  it("Kling 3.0: last_image_url, sound off, no negative prompt or seed", () => {
    expect(buildHiggsfieldInput(hf("kling30"))).toEqual({
      prompt: "Slow push-in across the living room.",
      image_url: "https://cdn.test/start.jpg",
      last_image_url: "https://cdn.test/end.jpg",
      duration: 8,
      sound: "off",
    });
  });

  it("Seedance 2.5: end_image_url, 720p, audio off, nothing it would reject", () => {
    expect(buildHiggsfieldInput(hf("seedance25"))).toEqual({
      prompt: "Slow push-in across the living room.",
      image_url: "https://cdn.test/start.jpg",
      end_image_url: "https://cdn.test/end.jpg",
      duration: 8,
      resolution: "720p",
      generate_audio: false,
    });
  });

  it("Wan 2.7: end frame, negative prompt and seed", () => {
    expect(buildHiggsfieldInput(hf("wan27"))).toEqual({
      prompt: "Slow push-in across the living room.",
      image_url: "https://cdn.test/start.jpg",
      end_image_url: "https://cdn.test/end.jpg",
      duration: 8,
      resolution: "720p",
      negative_prompt: "people, text",
      seed: 42,
    });
  });

  it("drops an out-of-range Wan seed and a missing end frame", () => {
    const input = buildHiggsfieldInput(hf("wan27", { seed: 0, endImageUrl: null }));
    expect(input).not.toHaveProperty("seed");
    expect(input).not.toHaveProperty("end_image_url");
  });
});

describe("higgsfield provider", () => {
  it("submits with Key auth and the Idempotency-Key header", async () => {
    const { fetch, provider } = setup(() => json({ status: "queued", request_id: "r-1" }));
    const res = await provider.submit(hf("seedance25"));
    expect(res).toMatchObject({ requestId: "r-1", payload: { endpoint: "bytedance/seedance-2.5/image-to-video" } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${BASE}/bytedance/seedance-2.5/image-to-video`);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ Authorization: "Key kid:ksecret", "Idempotency-Key": "idem-1" });
  });

  it("uploads via a presigned URL without sending credentials to it", async () => {
    const { fetch, provider } = setup((url) =>
      url.endsWith("/files/generate-upload-url")
        ? json({
            public_url: "https://cdn.hf.test/in.jpg",
            upload_url: "https://s3.test/put?sig=1",
            content_type: "image/jpeg",
            upload_headers: { "Content-Type": "image/jpeg", "x-amz-tagging": "retention=temporary" },
          })
        : new Response(null, { status: 200 }),
    );
    const out = await provider.prepareInput(ASSET);
    expect(out).toEqual({
      url: "https://cdn.hf.test/in.jpg",
      uploaded: { url: "https://cdn.hf.test/in.jpg", expiresAt: new Date(NOW.getTime() + 86_400_000) },
    });
    const [putUrl, putInit] = fetch.mock.calls[1];
    expect(putUrl).toBe("https://s3.test/put?sig=1");
    expect(putInit?.headers).toEqual({ "Content-Type": "image/jpeg", "x-amz-tagging": "retention=temporary" });
  });

  it.each([
    [{ status: "queued" }, { state: "queued" }],
    [{ status: "in_progress" }, { state: "running" }],
    [{ status: "completed", video: { url: "https://cdn.hf.test/o.mp4" } }, { state: "completed" }],
    [{ status: "failed", error: "Generation failed" }, { state: "failed", error: "Higgsfield: Generation failed" }],
    [{ status: "nsfw" }, { state: "failed", error: "Higgsfield: bloqueado por moderación de contenido (nsfw)" }],
    [{ status: "canceled" }, { state: "failed", error: "Higgsfield: petición cancelada" }],
  ])("maps status %j", async (body, expected) => {
    const { provider } = setup(() => json({ request_id: "r-1", ...body }));
    expect(await provider.getStatus("r-1", "wan27")).toEqual(expected);
  });

  it("returns the video URL of a completed request", async () => {
    const { provider } = setup(() => json({ status: "completed", request_id: "r-1", video: { url: "https://cdn.hf.test/o.mp4" } }));
    expect(await provider.fetchResult("r-1", "wan27")).toEqual({ videoUrl: "https://cdn.hf.test/o.mp4" });
  });

  it("explains auth and balance errors, and marks them final", async () => {
    const { provider } = setup(() => json({ detail: "Invalid credentials" }, 401, { "x-correlation-id": "c-9" }));
    await expect(provider.submit(hf("wan27"))).rejects.toMatchObject({
      message: "Higgsfield 401: Invalid credentials (credenciales inválidas (HIGGSFIELD_KEY_ID / HIGGSFIELD_KEY_SECRET)) [correlation c-9]",
      retryable: false,
    });
    const low = setup(() => json({ detail: "Insufficient balance" }, 403));
    await expect(low.provider.submit(hf("wan27"))).rejects.toMatchObject({ retryable: false });
  });

  it("treats 429 and network failures as retryable", async () => {
    const limited = setup(() => json({ detail: "account_queue_full" }, 429));
    await expect(limited.provider.getStatus("r-1", "wan27")).rejects.toMatchObject({ retryable: true });
    const down = setup(() => {
      throw new TypeError("fetch failed");
    });
    await expect(down.provider.getStatus("r-1", "wan27")).rejects.toMatchObject({ retryable: true });
  });
});
