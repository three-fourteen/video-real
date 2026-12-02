/**
 * Dev helper: creates a free mock job against the local DB so you can watch
 * the worker process it. Usage: pnpm mock-job [--fail]
 */
import { eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { agency, asset, property } from "@/server/db/schema";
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
  const [a] = await database
    .insert(asset)
    .values({
      propertyId: p.id,
      kind: "render",
      storagePath: "assets/mock/placeholder.jpg",
      meta: { width: 1920, height: 1080, mime: "image/jpeg", bytes: 0, sha256: "mock" },
    })
    .returning();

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
