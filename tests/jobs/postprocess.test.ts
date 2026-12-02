import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { videoJob } from "@/server/db/schema";
import { postprocessOnce } from "@/server/jobs/postprocess";
import { submitJob } from "@/server/jobs/submit";
import { createMockProvider } from "@/server/providers/mock";
import type { PostProcessor, PostprocessInput } from "@/server/postprocess/types";
import { createLocalStorage } from "@/server/storage/local";
import type { Storage } from "@/server/storage/types";
import { closeTestDb, getTestDb, resetDb } from "../helpers/db";
import { SPEC, createCase } from "../helpers/fixtures";

const db = getTestDb();
let dir: string;
let storage: Storage;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pp-job-test-"));
  storage = createLocalStorage(dir);
});
beforeEach(() => resetDb(db));
afterAll(async () => {
  await closeTestDb();
  await rm(dir, { recursive: true, force: true });
});

/** Fake postprocessor that copies the input and records what it was asked. */
function fakePostProcessor(fail = false) {
  const calls: PostprocessInput[] = [];
  const pp: PostProcessor = {
    async process(input) {
      calls.push(input);
      if (fail) throw new Error("ffmpeg: boom");
      await mkdir(path.dirname(input.outputPath), { recursive: true });
      await copyFile(input.inputPath, input.outputPath);
      return { durationS: 8, width: 1280, height: 720 };
    },
  };
  return { pp, calls };
}

async function jobInPostprocessing(spec = SPEC) {
  const c = await createCase(db);
  const job = await submitJob(
    { db, providers: { mock: createMockProvider() } },
    { propertyId: c.property.id, startAssetId: c.start.id, spec, compiledPrompt: "p", modelKey: "mock" },
  );
  const raw = `jobs/${job.id}/raw.mp4`;
  await storage.put(raw, Buffer.from("video"));
  await db.update(videoJob).set({ status: "postprocessing", rawOutputPath: raw }).where(eq(videoJob.id, job.id));
  return job.id;
}

const get = async (id: string) => (await db.select().from(videoJob).where(eq(videoJob.id, id)))[0];

describe("postprocessOnce", () => {
  it("returns null when nothing is waiting", async () => {
    expect(await postprocessOnce({ db, storage, postProcessor: fakePostProcessor().pp })).toBeNull();
  });

  it("writes the final video and marks the job done", async () => {
    const id = await jobInPostprocessing();
    const { pp, calls } = fakePostProcessor();
    expect(await postprocessOnce({ db, storage, postProcessor: pp })).toEqual({ id, ok: true });
    const job = await get(id);
    expect(job).toMatchObject({ status: "done", outputPath: `jobs/${id}/final.mp4` });
    expect(job.completedAt).not.toBeNull();
    // Agency has no logo in the fixture → logo skipped; label on per spec.
    expect(calls[0]).toMatchObject({ logoPath: null, showVirtualLabel: true });
    expect(calls[0].branding.virtualLabel.text).toBe("Recreación virtual");
  });

  it("respects a spec with the label off", async () => {
    await jobInPostprocessing({ ...SPEC, branding: { logo: false, virtualLabel: false } });
    const { pp, calls } = fakePostProcessor();
    await postprocessOnce({ db, storage, postProcessor: pp });
    expect(calls[0].showVirtualLabel).toBe(false);
  });

  it("marks the job failed with the ffmpeg error", async () => {
    const id = await jobInPostprocessing();
    await postprocessOnce({ db, storage, postProcessor: fakePostProcessor(true).pp });
    expect(await get(id)).toMatchObject({ status: "failed", error: "Postprocess failed: ffmpeg: boom" });
  });
});
