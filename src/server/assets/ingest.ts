import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp, { type Metadata } from "sharp";
import type { Db } from "@/server/db/client";
import { asset, property } from "@/server/db/schema";
import type { Storage } from "@/server/storage/types";
import { type Crop, clampCrop, defaultCrop } from "@/lib/crop";
import { validateImage } from "./validate";

export type AssetRow = typeof asset.$inferSelect;
export type AssetKind = AssetRow["kind"];
export type FrameRole = "start" | "end";
type Deps = { db: Db; storage: Storage };

export class ImageRejectedError extends Error {}

/** Decodes and validates an upload without storing anything. */
export async function inspectImage(buf: Buffer) {
  let meta: Metadata;
  try {
    meta = await sharp(buf).metadata();
  } catch {
    throw new ImageRejectedError("No hemos podido leer la imagen. ¿Es un JPG, PNG o WebP válido?");
  }
  // Use the upright size (EXIF orientation applied).
  const width = meta.autoOrient?.width ?? meta.width ?? 0;
  const height = meta.autoOrient?.height ?? meta.height ?? 0;
  const result = validateImage({ format: meta.format, width, height, bytes: buf.length });
  if (!result.ok) throw new ImageRejectedError(result.error);
  return { width, height };
}

const sha256 = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

async function storeJpeg(
  deps: Deps,
  values: { propertyId: string; kind: AssetKind; parentAssetId?: string; originalName?: string; crop?: Crop },
  jpeg: Buffer,
): Promise<AssetRow> {
  const id = randomUUID();
  const key = `assets/${values.propertyId}/${id}.jpg`;
  const { width = 0, height = 0 } = await sharp(jpeg).metadata();
  await deps.storage.put(key, jpeg);
  const [row] = await deps.db
    .insert(asset)
    .values({
      id,
      propertyId: values.propertyId,
      parentAssetId: values.parentAssetId ?? null,
      kind: values.kind,
      storagePath: key,
      meta: {
        width,
        height,
        mime: "image/jpeg",
        bytes: jpeg.length,
        sha256: sha256(jpeg),
        originalName: values.originalName,
        crop: values.crop,
      },
    })
    .returning();
  return row;
}

/**
 * Stores an upload as an upright JPEG "original" asset.
 * Throws ImageRejectedError with a user-facing message if it isn't usable.
 */
export async function ingestImage(
  deps: Deps,
  input: { propertyId: string; kind: AssetKind; file: Buffer; originalName?: string },
): Promise<AssetRow> {
  await inspectImage(input.file);
  const jpeg = await sharp(input.file).rotate().jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  return storeJpeg(deps, { propertyId: input.propertyId, kind: input.kind, originalName: input.originalName }, jpeg);
}

/** Creates a 16:9 crop of an original asset. Without `request`, uses the centred default. */
export async function cropAsset(
  deps: Deps,
  original: AssetRow,
  request?: { x: number; y: number; width: number },
): Promise<AssetRow> {
  const { width: w, height: h } = original.meta;
  const crop = request ? clampCrop(request, w, h) : defaultCrop(w, h);
  const source = await deps.storage.read(original.storagePath);
  const jpeg = await sharp(source)
    .extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
  return storeJpeg(deps, { propertyId: original.propertyId, kind: original.kind, parentAssetId: original.id, crop }, jpeg);
}

/** Points the case's start or end frame at an asset. */
export async function setCaseFrame(db: Db, propertyId: string, role: FrameRole, assetId: string | null) {
  await db
    .update(property)
    .set(role === "start" ? { startAssetId: assetId } : { endAssetId: assetId })
    .where(eq(property.id, propertyId));
}
