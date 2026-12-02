import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createCase, getCase } from "@/server/cases/service";
import { getCaseSpecState, resetCaseSpec, saveCaseSpec } from "@/server/cases/spec";
import { seed } from "@/server/db/seed";
import { createLocalStorage } from "@/server/storage/local";
import type { Storage } from "@/server/storage/types";
import { closeTestDb, getTestDb, resetDb } from "../helpers/db";

const db = getTestDb();
let dir: string;
let storage: Storage;
const img = () => sharp({ create: { width: 1920, height: 1080, channels: 3, background: "#777" } }).jpeg().toBuffer();

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "spec-test-"));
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

async function renderCase() {
  const p = await createCase(
    { db, storage },
    {
      title: "Caso",
      start: { file: await img(), kind: "photo" },
      end: { file: await img(), kind: "render" },
    },
  );
  return (await getCase(db, p.id))!;
}

describe("case spec persistence", () => {
  it("uses the prefill until the admin saves, then the saved spec", async () => {
    const c = await renderCase();
    const before = await getCaseSpecState(db, c, null);
    expect(before.isCustom).toBe(false);
    expect(before.spec.mode).toBe("antes_despues");

    await saveCaseSpec(db, c, null, { ...before.spec, durationS: 5 });
    const after = await getCaseSpecState(db, (await getCase(db, c.id))!, null);
    expect(after.isCustom).toBe(true);
    expect(after.spec.durationS).toBe(5);

    await resetCaseSpec(db, c.id);
    expect((await getCaseSpecState(db, (await getCase(db, c.id))!, null)).isCustom).toBe(false);
  });

  it("cannot switch the virtual label off when a render is present", async () => {
    const c = await renderCase();
    const { spec } = await getCaseSpecState(db, c, null);
    const saved = await saveCaseSpec(db, c, null, { ...spec, branding: { logo: false, virtualLabel: false } });
    expect(saved.spec.branding.virtualLabel).toBe(true);
  });

  it("rejects malformed input", async () => {
    const c = await renderCase();
    const { spec } = await getCaseSpecState(db, c, null);
    await expect(saveCaseSpec(db, c, null, { ...spec, durationS: 7 })).rejects.toThrow();
  });
});
