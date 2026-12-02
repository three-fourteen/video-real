import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLocalStorage } from "@/server/storage/local";
import { contentTypeFor, parseRange, serveStoredFile } from "./serve";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "serve-test-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("parseRange", () => {
  it("handles full, open-ended, suffix and invalid ranges", () => {
    expect(parseRange(null, 10)).toBeNull();
    expect(parseRange("bytes=0-3", 10)).toEqual({ start: 0, end: 3 });
    expect(parseRange("bytes=5-", 10)).toEqual({ start: 5, end: 9 });
    expect(parseRange("bytes=-4", 10)).toEqual({ start: 6, end: 9 });
    expect(parseRange("bytes=8-100", 10)).toEqual({ start: 8, end: 9 });
    expect(parseRange("bytes=10-", 10)).toBe("invalid");
    expect(parseRange("items=0-1", 10)).toBe("invalid");
  });
});

describe("serveStoredFile", () => {
  it("serves a whole file with type and length", async () => {
    const s = createLocalStorage(dir);
    await s.put("jobs/j/out.mp4", Buffer.from("0123456789"));
    const res = await serveStoredFile(s, "jobs/j/out.mp4", null);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(await res.text()).toBe("0123456789");
  });

  it("serves a byte range with 206", async () => {
    const s = createLocalStorage(dir);
    await s.put("jobs/j/out.mp4", Buffer.from("0123456789"));
    const res = await serveStoredFile(s, "jobs/j/out.mp4", "bytes=2-4");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 2-4/10");
    expect(await res.text()).toBe("234");
  });

  it("returns 404 for missing files and traversal attempts", async () => {
    const s = createLocalStorage(dir);
    expect((await serveStoredFile(s, "nope.mp4", null)).status).toBe(404);
    expect((await serveStoredFile(s, "../secret", null)).status).toBe(404);
  });

  it("maps content types", () => {
    expect(contentTypeFor("a/b.JPG")).toBe("image/jpeg");
    expect(contentTypeFor("a/b.bin")).toBe("application/octet-stream");
  });
});
