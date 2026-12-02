/**
 * Dev helper: creates a free mock job against the local DB so you can watch
 * the worker process it. Usage: pnpm mock-job [--fail]
 */
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { cropAsset, ingestImage, setCaseFrame } from "@/server/assets/ingest";
import { db } from "@/server/db/client";
import { agency, property } from "@/server/db/schema";
import { storage } from "@/server/storage";
import { submitJob } from "@/server/jobs/submit";
import { createProviders } from "@/server/providers";

async function main() {
  const database = db();
  const [ag] = await database.select().from(agency).limit(1);
  if (!ag) throw new Error("No agency: run pnpm db:seed first");

  let [p] = await database.select().from(property).where(eq(property.title, "Caso de prueba (mock)"));
  if (!p) {
    [p] = await database.insert(property).values({ agencyId: ag.id, title: "Caso de prueba (mock)" }).returning();
  }
  const deps = { db: database, storage: storage() };
  const image = await sharp({ create: { width: 1920, height: 1080, channels: 3, background: "#b8a48c" } })
    .jpeg()
    .toBuffer();
  const original = await ingestImage(deps, { propertyId: p.id, kind: "render", file: image, originalName: "mock.jpg" });
  const a = await cropAsset(deps, original);
  await setCaseFrame(database, p.id, "start", a.id);

  const job = await submitJob(
    { db: database, providers: createProviders() },
    {
      propertyId: p.id,
      startAssetId: a.id,
      spec: {
        mode: "recorrido",
        camera: "dolly_in",
        speed: "lenta",
        aspectRatio: "16:9",
        durationS: 8,
        transition: "ia",
        branding: { logo: true, virtualLabel: true },
        musicTrackId: null,
      },
      compiledPrompt: process.argv.includes("--fail") ? "Mock job [mock:fail]" : "Mock job",
      modelKey: "mock",
    },
  );
  console.log(`mock job ${job.id} → ${job.status}`);
  await database.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
