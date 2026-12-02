import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const base = { DATABASE_URL: "postgres://video:video@127.0.0.1:5433/video_real" };

describe("parseEnv", () => {
  it("accepts a minimal environment and applies defaults", () => {
    const env = parseEnv(base);
    expect(env.DATA_DIR).toBe("./data");
    expect(env.PUBLIC_BASE_URL).toBe("http://localhost:3000");
    expect(env.FAL_KEY).toBeUndefined();
  });

  it("treats empty provider keys as missing", () => {
    expect(parseEnv({ ...base, FAL_KEY: "" }).FAL_KEY).toBeUndefined();
  });

  it("fails with a readable message when DATABASE_URL is missing", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });
});
