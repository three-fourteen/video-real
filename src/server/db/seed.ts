import { seedDefaultTemplates } from "@/server/prompt/templates";
import { DEFAULT_BRANDING } from "@/server/spec/types";
import { db } from "./client";
import { agency, settings } from "./schema";

/** Idempotent: safe to run any number of times. */
export async function seed(database = db()) {
  const existing = await database.select({ id: agency.id }).from(agency).limit(1);
  if (existing.length === 0) {
    await database.insert(agency).values({ name: "Agencia piloto", branding: DEFAULT_BRANDING });
    console.log("seed: created agency");
  }
  await database.insert(settings).values({ id: 1 }).onConflictDoNothing();
  console.log("seed: settings ok");
  const templates = await seedDefaultTemplates(database);
  console.log(`seed: ${templates} prompt templates added`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
