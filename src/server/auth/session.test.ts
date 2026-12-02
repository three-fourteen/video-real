import { describe, expect, it } from "vitest";
import { createLimiter } from "./rate-limit";
import {
  SESSION_TTL_MS,
  createSessionToken,
  passwordMatches,
  verifySessionToken,
} from "./session";

const SECRET = "test-secret-test-secret-test-secret";

describe("session token", () => {
  it("verifies a fresh token", async () => {
    const token = await createSessionToken(SECRET, 1_000);
    expect(await verifySessionToken(token, SECRET, 2_000)).toBe(true);
  });

  it("rejects an expired token", async () => {
    const token = await createSessionToken(SECRET, 0);
    expect(await verifySessionToken(token, SECRET, SESSION_TTL_MS + 1)).toBe(false);
  });

  it("rejects a token signed with another secret or tampered with", async () => {
    const token = await createSessionToken(SECRET, 0);
    expect(await verifySessionToken(token, "other-secret", 1)).toBe(false);
    const [v, , sig] = token.split(".");
    expect(await verifySessionToken(`${v}.${9e15}.${sig}`, SECRET, 1)).toBe(false);
  });

  it.each([undefined, "", "garbage", "v2.1.x", "v1.abc.x"])("rejects %j", async (t) => {
    expect(await verifySessionToken(t, SECRET, 1)).toBe(false);
  });
});

describe("passwordMatches", () => {
  it("matches only the exact password", async () => {
    expect(await passwordMatches("abc", "abc", SECRET)).toBe(true);
    expect(await passwordMatches("abd", "abc", SECRET)).toBe(false);
    expect(await passwordMatches("", "abc", SECRET)).toBe(false);
  });
});

describe("login limiter", () => {
  it("blocks after max failures within the window and recovers after it", () => {
    const l = createLimiter({ max: 2, windowMs: 1000 });
    l.fail("ip", 0);
    l.fail("ip", 10);
    expect(l.allow("ip", 20)).toBe(false);
    expect(l.allow("other", 20)).toBe(true);
    expect(l.allow("ip", 1500)).toBe(true);
  });
});
