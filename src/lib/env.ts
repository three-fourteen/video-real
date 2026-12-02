import { z } from "zod";

/**
 * Server-side environment, validated once on first use.
 * Provider keys are optional here and asserted by each adapter when it is used,
 * so the app runs with the mock provider before any account exists.
 */
const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url({ message: "DATABASE_URL must be a postgres:// URL" }),
  ADMIN_PASSWORD: optional,
  SESSION_SECRET: optional,
  DATA_DIR: z.string().default("./data"),
  PUBLIC_BASE_URL: z.url().default("http://localhost:3000"),
  FAL_KEY: optional,
  HIGGSFIELD_KEY_ID: optional,
  HIGGSFIELD_KEY_SECRET: optional,
  ANTHROPIC_API_KEY: optional,
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`,
    );
    throw new Error(
      `Invalid environment variables:\n${lines.join("\n")}\nSee .env.example.`,
    );
  }
  return result.data;
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** Returns a value that a feature needs, with a clear error if it is missing. */
export function requireEnv<K extends keyof Env>(key: K): NonNullable<Env[K]> {
  const value = env()[key];
  if (value === undefined || value === null || value === "") {
    throw new Error(`Missing ${String(key)}. Add it to .env.local (see .env.example).`);
  }
  return value as NonNullable<Env[K]>;
}
