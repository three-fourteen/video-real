import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { seed } from "@/server/db/seed";
import {
  activateTemplate,
  createTemplateVersion,
  getActiveTemplate,
  listTemplates,
  listVersions,
  seedDefaultTemplates,
} from "@/server/prompt/templates";
import { closeTestDb, getTestDb, resetDb } from "../helpers/db";

const db = getTestDb();
beforeEach(async () => {
  await resetDb(db);
  await seed(db);
});
afterAll(closeTestDb);

const T = "A {{room}} in {{lighting}}. {{camera}} {{transition}} {{keep}}";

describe("prompt templates", () => {
  it("seeds v1 for every model × mode, idempotently", async () => {
    const all = await listTemplates(db);
    expect(all).toHaveLength(5 * 3);
    expect(all.every((t) => t.version === 1 && t.active)).toBe(true);
    expect(await seedDefaultTemplates(db)).toBe(0);
  });

  it("a new version is appended and becomes the only active one", async () => {
    const v2 = await createTemplateVersion(db, { modelKey: "kling40", mode: "recorrido", template: T, notes: "más corto" });
    expect(v2.version).toBe(2);
    const versions = await listVersions(db, "kling40", "recorrido");
    expect(versions.map((v) => [v.version, v.active])).toEqual([
      [2, true],
      [1, false],
    ]);
    expect((await getActiveTemplate(db, "kling40", "recorrido"))!.id).toBe(v2.id);
    // Other modes untouched.
    expect((await getActiveTemplate(db, "kling40", "antes_despues"))!.version).toBe(1);
  });

  it("can create a draft version without activating it, then activate any version", async () => {
    const v2 = await createTemplateVersion(db, { modelKey: "wan27", mode: "antes_despues", template: T, activate: false });
    expect((await getActiveTemplate(db, "wan27", "antes_despues"))!.version).toBe(1);
    await activateTemplate(db, v2.id);
    expect((await getActiveTemplate(db, "wan27", "antes_despues"))!.version).toBe(2);
    const v1 = (await listVersions(db, "wan27", "antes_despues")).find((v) => v.version === 1)!;
    await activateTemplate(db, v1.id);
    expect((await getActiveTemplate(db, "wan27", "antes_despues"))!.version).toBe(1);
  });

  it("rejects unknown placeholders and unknown models", async () => {
    await expect(createTemplateVersion(db, { modelKey: "kling40", mode: "recorrido", template: `${T} {{mood}}` })).rejects.toThrow(/mood/);
    await expect(createTemplateVersion(db, { modelKey: "sora", mode: "recorrido", template: T })).rejects.toThrow();
  });
});
