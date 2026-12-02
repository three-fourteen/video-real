import { agency, asset, property } from "@/server/db/schema";
import type { Db } from "@/server/db/client";
import { DEFAULT_BRANDING, type VideoSpec } from "@/server/spec/types";

export const SPEC: VideoSpec = {
  mode: "antes_despues",
  camera: "dolly_in",
  speed: "lenta",
  aspectRatio: "16:9",
  durationS: 8,
  transition: "ia",
  branding: { logo: true, virtualLabel: true },
  musicTrackId: null,
};

const META = { width: 1920, height: 1080, mime: "image/jpeg", bytes: 1, sha256: "h" };

/** Agency + property + start/end assets. */
export async function createCase(db: Db) {
  const [a] = await db.insert(agency).values({ name: "A", branding: DEFAULT_BRANDING }).returning();
  const [p] = await db.insert(property).values({ agencyId: a.id, title: "Piso" }).returning();
  const [start, end] = await db
    .insert(asset)
    .values([
      { propertyId: p.id, kind: "photo", storagePath: "assets/s.jpg", meta: META },
      { propertyId: p.id, kind: "render", storagePath: "assets/e.jpg", meta: META },
    ])
    .returning();
  return { agency: a, property: p, start, end };
}
