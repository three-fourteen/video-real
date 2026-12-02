import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp, { type JpegOptions } from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asset } from "@/server/db/schema";
import { seed } from "@/server/db/seed";
import { ImageRejectedError } from "@/server/assets/ingest";
import { createCase, getCase, listCases, recropFrame } from "@/server/cases/service";
import { createLocalStorage } from "@/server/storage/local";
import type { Storage } from "@/server/storage/types";
import { closeTestDb, getTestDb, resetDb } from "../helpers/db";

const db = getTestDb();
let dir: string;
let storage: Storage;

const image = (width: number, height: number, format: "jpeg" | "png" = "jpeg", opts: JpegOptions = {}) =>
  sharp({ create: { width, height, channels: 3, background: "#8899aa" } })
    [format](opts)
    .toBuffer();

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "cases-test-"));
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

describe("createCase", () => {
  it("stores originals and centred 16:9 crops as the case frames", async () => {
    const p = await createCase(
      { db, storage },
      {
        title: "Ático Chamberí",
        start: { file: await image(4000, 3000), kind: "photo", name: "antes.jpg" },
        end: { file: await image(1920, 1080, "png"), kind: "render" },
      },
    );
    const c = (await getCase(db, p.id))!;
    expect(c.start!.crop.meta).toMatchObject({ width: 4000, height: 2250, mime: "image/jpeg" });
    expect(c.start!.crop.meta.crop).toEqual({ x: 0, y: 375, width: 4000, height: 2250 });
    expect(c.start!.original.meta).toMatchObject({ width: 4000, height: 3000, originalName: "antes.jpg" });
    expect(c.end!.crop.kind).toBe("render");
    expect(c.end!.crop.meta).toMatchObject({ width: 1920, height: 1080 });
    expect(await storage.stat(c.start!.crop.storagePath)).not.toBeNull();
    expect(await listCases(db)).toHaveLength(1);
  });

  it("applies EXIF orientation (portrait photo stays portrait)", async () => {
    // 3000×4000 stored sideways as 4000×3000 with orientation 6 (rotate 90°).
    const sideways = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#fff" } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const p = await createCase({ db, storage }, { title: "x", start: { file: sideways, kind: "photo" } });
    const c = (await getCase(db, p.id))!;
    expect(c.start!.original.meta).toMatchObject({ width: 3000, height: 4000 });
    expect(c.start!.crop.meta).toMatchObject({ width: 3000, height: 1688 });
  });

  it("rejects a bad second image before writing anything", async () => {
    await expect(
      createCase(
        { db, storage },
        { title: "x", start: { file: await image(1920, 1080), kind: "photo" }, end: { file: await image(800, 600), kind: "render" } },
      ),
    ).rejects.toBeInstanceOf(ImageRejectedError);
    expect(await listCases(db)).toHaveLength(0);
    expect(await db.select().from(asset)).toHaveLength(0);
  });

  it("rejects a file that isn't an image", async () => {
    await expect(
      createCase({ db, storage }, { title: "x", start: { file: Buffer.from("hello"), kind: "photo" } }),
    ).rejects.toThrow(/No hemos podido leer/);
  });
});

describe("recropFrame", () => {
  it("re-crops from the original, clamped to 16:9 and the image bounds", async () => {
    const p = await createCase({ db, storage }, { title: "x", start: { file: await image(4000, 3000), kind: "photo" } });
    const crop = await recropFrame({ db, storage }, p.id, "start", { x: 3000, y: 50, width: 2000 });
    expect(crop.meta.crop).toEqual({ x: 2000, y: 50, width: 2000, height: 1125 });
    const c = (await getCase(db, p.id))!;
    expect(c.start!.crop.id).toBe(crop.id);
    expect(c.start!.original.meta.width).toBe(4000);
  });
});
