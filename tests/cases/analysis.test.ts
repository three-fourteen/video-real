import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { analyzeCase, findAnalysis, parseStoredAnalysis } from "@/server/analysis/service";
import { imageAnalysis } from "@/server/db/schema";
import type { ImageAnalysis, VisionAnalyzer } from "@/server/analysis/types";
import { createCase, getCase, recropFrame } from "@/server/cases/service";
import { seed } from "@/server/db/seed";
import { createLocalStorage } from "@/server/storage/local";
import type { Storage } from "@/server/storage/types";
import { closeTestDb, getTestDb, resetDb } from "../helpers/db";

const db = getTestDb();
let dir: string;
let storage: Storage;

const RESULT: ImageAnalysis = {
  roomType: "salon",
  isRender: { start: false, end: true },
  samePointOfView: true,
  povSimilarity: 0.9,
  keyElements: ["floor-to-ceiling window"],
  lighting: "día",
  warnings: [],
};

function fakeAnalyzer(result: ImageAnalysis | Error = RESULT) {
  const calls: { hasEnd: boolean }[] = [];
  const analyzer: VisionAnalyzer = {
    model: "fake-vision",
    async analyze(images) {
      calls.push({ hasEnd: images.end !== null });
      if (result instanceof Error) throw result;
      return result;
    },
  };
  return { analyzer, calls };
}

const img = (w: number, h: number, color = "#8899aa") =>
  sharp({ create: { width: w, height: h, channels: 3, background: color } }).jpeg().toBuffer();

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "analysis-test-"));
  storage = createLocalStorage(dir);
});
beforeEach(async () => {
  await resetDb(db);
  await seed(db);
});
afterAll(async () => {
  await closeTestDb();
  await rm(dir, { recursive: true, force: true });
});

async function twoImageCase() {
  const p = await createCase(
    { db, storage },
    {
      title: "x",
      start: { file: await img(4000, 3000), kind: "photo" },
      end: { file: await img(1920, 1080, "#aabbcc"), kind: "render" },
    },
  );
  return (await getCase(db, p.id))!;
}

describe("analyzeCase", () => {
  it("analyses once, then serves the cached result", async () => {
    const c = await twoImageCase();
    const { analyzer, calls } = fakeAnalyzer();
    const first = await analyzeCase({ db, storage, analyzer }, c);
    expect(first.cached).toBe(false);
    expect(first.row.result).toMatchObject({ roomType: "salon", keyElements: ["floor-to-ceiling window"] });
    expect(first.row.model).toBe("fake-vision");
    expect(calls).toEqual([{ hasEnd: true }]);

    const second = await analyzeCase({ db, storage, analyzer }, c);
    expect(second.cached).toBe(true);
    expect(second.row.id).toBe(first.row.id);
    expect(calls).toHaveLength(1);
  });

  it("re-analyses after a re-crop (different pixels → different hash)", async () => {
    const c = await twoImageCase();
    const { analyzer, calls } = fakeAnalyzer();
    await analyzeCase({ db, storage, analyzer }, c);
    await recropFrame({ db, storage }, c.id, "start", { x: 0, y: 0, width: 2000 });
    const recropped = (await getCase(db, c.id))!;
    expect(await findAnalysis(db, recropped, analyzer.model)).toBeNull();
    const again = await analyzeCase({ db, storage, analyzer }, recropped);
    expect(again.cached).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it("rejects analyzer output that breaks the schema without caching it", async () => {
    const c = await twoImageCase();
    const { analyzer } = fakeAnalyzer({ ...RESULT, lighting: "natural" } as unknown as ImageAnalysis);
    await expect(analyzeCase({ db, storage, analyzer }, c)).rejects.toThrow();
    expect(await findAnalysis(db, c, analyzer.model)).toBeNull();
  });

  it("replaces a stored row that no longer parses", async () => {
    const c = await twoImageCase();
    const { analyzer, calls } = fakeAnalyzer();
    const first = await analyzeCase({ db, storage, analyzer }, c);
    await db.update(imageAnalysis).set({ result: { old: true } }).where(eq(imageAnalysis.id, first.row.id));
    const again = await analyzeCase({ db, storage, analyzer }, c);
    expect(again.cached).toBe(false);
    expect(calls).toHaveLength(2);
    expect(parseStoredAnalysis(again.row)).toEqual(RESULT);
  });

  it("propagates a failure without storing anything", async () => {
    const c = await twoImageCase();
    const { analyzer } = fakeAnalyzer(new Error("JSON inválido"));
    await expect(analyzeCase({ db, storage, analyzer }, c)).rejects.toThrow(/JSON inválido/);
    expect(await findAnalysis(db, c, analyzer.model)).toBeNull();
  });
});
