import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

export type Db = ReturnType<typeof createDb>;

export function createDb(url: string) {
  const client = postgres(url, { max: 10 });
  return Object.assign(drizzle(client, { schema, casing: "snake_case" }), { $client: client });
}

// One pool per process; reused across hot reloads in dev.
const globalForDb = globalThis as unknown as { __db?: Db };

export function db(): Db {
  globalForDb.__db ??= createDb(env().DATABASE_URL);
  return globalForDb.__db;
}
