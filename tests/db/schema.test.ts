import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { agency, asset, property, settings, videoJob } from "@/server/db/schema";
import { seed } from "@/server/db/seed";
import { DEFAULT_BRANDING } from "@/server/spec/types";
import { closeTestDb, getTestDb, resetDb } from "../helpers/db";

const db = getTestDb();

beforeEach(() => resetDb(db));
afterAll(() => closeTestDb());

const spec = {
  mode: "recorrido",
  camera: "dolly_in",
  speed: "lenta",
  aspectRatio: "16:9",
  durationS: 8,
  transition: "ia",
  branding: { logo: true, virtualLabel: true },
  musicTrackId: null,
} as const;

async function makeJobFixture() {
  const [a] = await db.insert(agency).values({ name: "A", branding: DEFAULT_BRANDING }).returning();
  const [p] = await db.insert(property).values({ agencyId: a.id, title: "Piso" }).returning();
  const [s] = await db
    .insert(asset)
    .values({
      propertyId: p.id,
      kind: "render",
      storagePath: "x.jpg",
      meta: { width: 1920, height: 1080, mime: "image/jpeg", bytes: 1, sha256: "h" },
    })
    .returning();
  const job = (key: string, requestId: string) => ({
    propertyId: p.id,
    startAssetId: s.id,
    spec,
    compiledPrompt: "prompt",
    provider: "mock",
    modelKey: "mock",
    model: "mock/v1",
    durationRequestedS: 8,
    durationTargetS: 8,
    params: {},
    idempotencyKey: key,
    providerRequestId: requestId,
  });
  return { job };
}

describe("schema", () => {
  it("seed is idempotent and creates the single settings row with caps", async () => {
    await seed(db);
    await seed(db);
    expect(await db.select().from(agency)).toHaveLength(1);
    const [row] = await db.select().from(settings);
    expect(row).toMatchObject({ id: 1, capRunUsd: 50, capMonthUsd: 150, capJobUsd: 5 });
  });

  it("allows only one settings row", async () => {
    await expect(db.insert(settings).values({ id: 2 })).rejects.toThrow();
  });

  it("rejects a duplicate provider request id for the same provider", async () => {
    const { job } = await makeJobFixture();
    await db.insert(videoJob).values(job("k1", "req-1"));
    await expect(db.insert(videoJob).values(job("k2", "req-1"))).rejects.toThrow();
  });

  it("rejects a duplicate idempotency key and defaults new jobs to queued", async () => {
    const { job } = await makeJobFixture();
    const [created] = await db.insert(videoJob).values(job("k1", "req-1")).returning();
    expect(created.status).toBe("queued");
    expect(created.costEstimated).toBe(true);
    await expect(db.insert(videoJob).values(job("k1", "req-2"))).rejects.toThrow();
  });
});
