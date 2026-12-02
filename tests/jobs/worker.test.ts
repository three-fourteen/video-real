import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { videoJob } from "@/server/db/schema";
import { finalizeJob } from "@/server/jobs/finalize";
import { pollOnce } from "@/server/jobs/poll";
import { submitJob } from "@/server/jobs/submit";
import { createMockProvider } from "@/server/providers/mock";
import type { VideoProvider } from "@/server/providers/types";
import { createLocalStorage } from "@/server/storage/local";
import type { Storage } from "@/server/storage/types";
import { closeTestDb, getTestDb, resetDb } from "../helpers/db";
import { SPEC, createCase } from "../helpers/fixtures";

const db = getTestDb();
let dir: string;
let storage: Storage;

/** Controllable clock shared by the mock provider and the worker. */
function clock(start = Date.parse("2026-12-01T10:00:00Z")) {
  let t = start;
  return { now: () => new Date(t), ms: () => t, advance: (ms: number) => (t += ms) };
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "worker-test-"));
  storage = createLocalStorage(dir);
});
beforeEach(() => resetDb(db));
afterAll(async () => {
  await closeTestDb();
  await rm(dir, { recursive: true, force: true });
});

async function setup(prompt = "Slow dolly in", provider?: VideoProvider) {
  const c = clock();
  const mock = provider ?? createMockProvider({ delayMs: 10_000, now: c.ms });
  const deps = { db, providers: { mock }, storage, now: c.now };
  const cs = await createCase(db);
  const job = await submitJob(deps, {
    propertyId: cs.property.id,
    startAssetId: cs.start.id,
    spec: SPEC,
    compiledPrompt: prompt,
    modelKey: "mock",
  });
  const get = async () => (await db.select().from(videoJob).where(eq(videoJob.id, job.id)))[0];
  return { c, deps, job, get };
}

describe("worker polling", () => {
  it("moves a job queued → running → postprocessing and stores the raw video", async () => {
    const { c, deps, get } = await setup();

    c.advance(2_000); // due, mock still queued
    expect(await pollOnce(deps)).toMatchObject({ checked: 1, finalized: 0 });
    expect((await get()).status).toBe("queued");

    c.advance(5_000); // mock running
    await pollOnce(deps);
    expect((await get()).status).toBe("running");

    c.advance(5_000); // mock done
    expect(await pollOnce(deps)).toMatchObject({ finalized: 1 });
    const job = await get();
    expect(job).toMatchObject({
      status: "postprocessing",
      rawOutputPath: `jobs/${job.id}/raw.mp4`,
      costUsd: 0,
      costEstimated: false,
      durationS: 8,
      latencyMs: 12_000,
      lockedUntil: null,
    });
    expect((await storage.stat(job.rawOutputPath!))!.bytes).toBeGreaterThan(1000);
  });

  it("does not poll a job before it is due", async () => {
    const { deps } = await setup();
    expect((await pollOnce(deps)).checked).toBe(0);
  });

  it("stores the provider error when a job fails", async () => {
    const { c, deps, get } = await setup("Pan [mock:fail]");
    c.advance(20_000);
    expect(await pollOnce(deps)).toMatchObject({ failed: 1 });
    expect(await get()).toMatchObject({ status: "failed", error: "Mock provider: simulated failure", costUsd: 0 });
  });

  it("fails a job that never finishes after the timeout", async () => {
    const c = clock();
    const stuck: VideoProvider = {
      ...createMockProvider({ now: c.ms }),
      async getStatus() {
        return { state: "running" };
      },
    };
    const { deps, get } = await setup("p", stuck);
    c.advance(31 * 60_000);
    await pollOnce({ ...deps, now: c.now });
    expect((await get()).error).toMatch(/Timed out/);
  });

  it("backs off and keeps the job when the provider errors transiently", async () => {
    const c = clock();
    const flaky: VideoProvider = {
      ...createMockProvider({ now: c.ms }),
      async getStatus() {
        throw new Error("ECONNRESET");
      },
    };
    const { deps, get } = await setup("p", flaky);
    c.advance(3_000);
    expect(await pollOnce({ ...deps, now: c.now })).toMatchObject({ errors: 1 });
    const job = await get();
    expect(job.status).toBe("queued");
    expect(job.error).toMatch(/ECONNRESET/);
    expect(job.nextPollAt!.getTime()).toBeGreaterThan(c.ms());
  });

  it("finalizes exactly once when two workers race on the same job", async () => {
    const { c, deps, get } = await setup();
    c.advance(20_000);
    const fresh = await get();
    const results = await Promise.all([finalizeJob(deps, fresh), finalizeJob(deps, fresh)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await get()).status).toBe("postprocessing");
  });

  it("two concurrent pollers never claim the same job", async () => {
    const { c, deps } = await setup();
    c.advance(20_000);
    const [a, b] = await Promise.all([pollOnce(deps), pollOnce(deps)]);
    expect(a.checked + b.checked).toBe(1);
  });

  it("recovers a job left locked by a crashed worker once the lease expires", async () => {
    const { c, deps, get } = await setup();
    c.advance(20_000);
    // Simulate a worker that claimed the job then died.
    await db
      .update(videoJob)
      .set({ lockedUntil: new Date(c.ms() + 120_000) })
      .where(eq(videoJob.id, (await get()).id));
    expect((await pollOnce(deps)).checked).toBe(0);
    c.advance(121_000);
    expect(await pollOnce(deps)).toMatchObject({ finalized: 1 });
  });
});
