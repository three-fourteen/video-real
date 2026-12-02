import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { agency, asset, property } from "@/server/db/schema";
import type { Storage } from "@/server/storage/types";
import {
  type AssetKind,
  type AssetRow,
  type FrameRole,
  cropAsset,
  ingestImage,
  inspectImage,
  setCaseFrame,
} from "@/server/assets/ingest";

type Deps = { db: Db; storage: Storage };

export type NewCaseInput = {
  title: string;
  address?: string | null;
  start: { file: Buffer; kind: AssetKind; name?: string };
  end?: { file: Buffer; kind: AssetKind; name?: string } | null;
};

/**
 * Creates a case (property) from one or two images. Both images are validated
 * before anything is written, then each gets an automatic centred 16:9 crop
 * that becomes the case frame (adjustable afterwards).
 */
export async function createCase(deps: Deps, input: NewCaseInput) {
  await inspectImage(input.start.file);
  if (input.end) await inspectImage(input.end.file);

  const [ag] = await deps.db.select({ id: agency.id }).from(agency).limit(1);
  if (!ag) throw new Error("No agency configured: run pnpm db:seed");

  const [p] = await deps.db
    .insert(property)
    .values({ agencyId: ag.id, title: input.title, address: input.address ?? null })
    .returning();

  const add = async (role: FrameRole, img: NonNullable<NewCaseInput["end"]>) => {
    const original = await ingestImage(deps, { propertyId: p.id, kind: img.kind, file: img.file, originalName: img.name });
    const crop = await cropAsset(deps, original);
    await setCaseFrame(deps.db, p.id, role, crop.id);
  };
  await add("start", input.start);
  if (input.end) await add("end", input.end);
  return p;
}

/** Re-crops a frame from its original and points the case at the new crop. */
export async function recropFrame(
  deps: Deps,
  propertyId: string,
  role: FrameRole,
  request: { x: number; y: number; width: number },
) {
  const c = await getCase(deps.db, propertyId);
  const frame = role === "start" ? c?.start : c?.end;
  if (!c || !frame) throw new Error("Frame not found");
  const crop = await cropAsset(deps, frame.original, request);
  await setCaseFrame(deps.db, propertyId, role, crop.id);
  return crop;
}

export type CaseFrame = { crop: AssetRow; original: AssetRow };

async function loadFrames(db: Db, cropIds: string[]) {
  if (cropIds.length === 0) return new Map<string, CaseFrame>();
  const crops = await db.select().from(asset).where(inArray(asset.id, cropIds));
  const parentIds = crops.map((c) => c.parentAssetId).filter((id): id is string => !!id);
  const parents = parentIds.length ? await db.select().from(asset).where(inArray(asset.id, parentIds)) : [];
  const byId = new Map(parents.map((a) => [a.id, a]));
  return new Map(
    crops.map((c) => [c.id, { crop: c, original: (c.parentAssetId && byId.get(c.parentAssetId)) || c }]),
  );
}

export async function listCases(db: Db) {
  const rows = await db.select().from(property).orderBy(desc(property.createdAt));
  const frames = await loadFrames(
    db,
    rows.flatMap((r) => [r.startAssetId, r.endAssetId]).filter((id): id is string => !!id),
  );
  return rows.map((r) => ({
    ...r,
    start: r.startAssetId ? (frames.get(r.startAssetId) ?? null) : null,
    end: r.endAssetId ? (frames.get(r.endAssetId) ?? null) : null,
  }));
}

export async function getCase(db: Db, id: string) {
  const [row] = await db.select().from(property).where(eq(property.id, id));
  if (!row) return null;
  const frames = await loadFrames(db, [row.startAssetId, row.endAssetId].filter((x): x is string => !!x));
  return {
    ...row,
    start: row.startAssetId ? (frames.get(row.startAssetId) ?? null) : null,
    end: row.endAssetId ? (frames.get(row.endAssetId) ?? null) : null,
  };
}

export type CaseDetail = NonNullable<Awaited<ReturnType<typeof getCase>>>;

export async function renameCase(db: Db, id: string, title: string, address: string | null) {
  await db.update(property).set({ title, address }).where(and(eq(property.id, id)));
}
