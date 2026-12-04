import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { asset, videoJob } from "@/server/db/schema";
import { submitJob } from "@/server/jobs/submit";
import { createMockProvider } from "@/server/providers/mock";
import { patchTarget } from "@/server/providers/testing";
import type { VideoProvider } from "@/server/providers/types";
import { closeTestDb, getTestDb, resetDb } from "../helpers/db";
import { SPEC, createCase } from "../helpers/fixtures";

const db = getTestDb();
const now = () => new Date("2026-12-01T10:00:00Z");

beforeEach(() => resetDb(db));
afterAll(() => closeTestDb());

describe("submitJob", () => {
  it("creates a queued job with every reproducibility field", async () => {
    const c = await createCase(db);
    const job = await submitJob(
      { db, providers: { mock: createMockProvider() }, now },
      {
        propertyId: c.property.id,
        startAssetId: c.start.id,
        endAssetId: c.end.id,
        spec: { ...SPEC, durationS: 10 },
        compiledPrompt: "Slow dolly in",
        negativePrompt: "warping",
        modelKey: "mock",
        seed: 42,
      },
    );
    expect(job).toMatchObject({
      status: "queued",
      provider: "mock",
      modelKey: "mock",
      model: "mock/v1",
      durationRequestedS: 10,
      durationTargetS: 10,
      firstFrameOnly: false,
      seed: 42,
      compiledPrompt: "Slow dolly in",
      negativePrompt: "warping",
      costUsd: 0,
      costEstimated: true,
    });
    expect(job.providerRequestId).toMatch(/^mock_/);
    expect(job.params).toMatchObject({ end_image_url: `mock://asset/${c.end.id}`, duration: 10 });
    expect(job.submittedAt).toEqual(now());
    expect(job.nextPollAt!.getTime()).toBe(now().getTime() + 2000);
  });

  it("lets a test run request its own clip length, mapped to the model", async () => {
    const c = await createCase(db);
    const job = await submitJob(
      { db, providers: { mock: createMockProvider() }, now },
      { propertyId: c.property.id, startAssetId: c.start.id, spec: SPEC, compiledPrompt: "p", modelKey: "mock", durationS: 4 },
    );
    expect(job).toMatchObject({ durationRequestedS: 4, durationTargetS: 4 });
  });

  it("is idempotent for the same key", async () => {
    const c = await createCase(db);
    const deps = { db, providers: { mock: createMockProvider() }, now };
    const input = {
      propertyId: c.property.id,
      startAssetId: c.start.id,
      spec: SPEC,
      compiledPrompt: "p",
      modelKey: "mock" as const,
      idempotencyKey: "same-key",
    };
    const a = await submitJob(deps, input);
    const b = await submitJob(deps, input);
    expect(b.id).toBe(a.id);
    expect(await db.select().from(videoJob)).toHaveLength(1);
  });

  it("flags first_frame_only and drops seed when the model can't use them", async () => {
    const c = await createCase(db);
    // Every real target takes an end frame now; patch wan27 to test the fallback.
    const stub: VideoProvider = {
      ...createMockProvider(),
      id: "higgsfield",
    };
    const job = await submitJob(
      { db, providers: { higgsfield: stub }, now },
      {
        propertyId: c.property.id,
        startAssetId: c.start.id,
        endAssetId: c.end.id,
        spec: SPEC,
        compiledPrompt: "p",
        modelKey: "seedance25",
        seed: 7,
      },
    );
    expect(job.seed).toBeNull(); // Seedance has no seed
    expect(job.firstFrameOnly).toBe(false);
    expect(job.costUsd).toBeCloseTo(2.1176, 4); // 8 s × $0.2647 estimate (720p)
    const restore = patchTarget("wan27", { supportsEndFrame: false });
    const wan = await submitJob(
      { db, providers: { higgsfield: stub }, now },
      {
        propertyId: c.property.id,
        startAssetId: c.start.id,
        endAssetId: c.end.id,
        spec: SPEC,
        compiledPrompt: "p",
        modelKey: "wan27",
      },
    ).finally(restore);
    expect(wan.firstFrameOnly).toBe(true);
    expect(wan.params).toMatchObject({ end_image_url: null });
  });

  it("caches an uploaded input URL on the asset", async () => {
    const c = await createCase(db);
    const uploading: VideoProvider = {
      ...createMockProvider(),
      async prepareInput(a) {
        return { url: `https://cdn/${a.id}`, uploaded: { url: `https://cdn/${a.id}`, expiresAt: null } };
      },
    };
    await submitJob(
      { db, providers: { mock: uploading }, now },
      { propertyId: c.property.id, startAssetId: c.start.id, spec: SPEC, compiledPrompt: "p", modelKey: "mock" },
    );
    const [row] = await db.select().from(asset).where(eq(asset.id, c.start.id));
    expect(row.remoteUrl).toBe(`https://cdn/${c.start.id}`);
  });

  it("marks the job failed (not thrown) when the provider rejects it", async () => {
    const c = await createCase(db);
    const broken: VideoProvider = {
      ...createMockProvider(),
      async submit() {
        throw new Error("422 invalid image");
      },
    };
    const job = await submitJob(
      { db, providers: { mock: broken }, now },
      { propertyId: c.property.id, startAssetId: c.start.id, spec: SPEC, compiledPrompt: "p", modelKey: "mock" },
    );
    expect(job.status).toBe("failed");
    expect(job.error).toContain("422 invalid image");
    expect(job.costUsd).toBe(0);
  });
});
