import { sql } from "drizzle-orm";
import { createDb, type Db } from "@/server/db/client";

let testDb: Db | undefined;

/** Shared connection to the test database prepared by tests/setup/global-db.ts. */
export function getTestDb(): Db {
  testDb ??= createDb(
    process.env.TEST_DATABASE_URL ?? "postgres://video:video@127.0.0.1:5433/video_real_test",
  );
  return testDb;
}

/** Empties every table (keeps the schema). Call in beforeEach. */
export async function resetDb(database = getTestDb()) {
  const rows = await database.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  const names = rows.map((r) => `"${r.tablename}"`).join(", ");
  if (names) await database.execute(sql.raw(`TRUNCATE ${names} RESTART IDENTITY CASCADE`));
}

export async function closeTestDb() {
  await testDb?.$client.end();
  testDb = undefined;
}
