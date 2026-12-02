import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLocalStorage } from "./local";
import { assertValidKey } from "./types";

let dir: string;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "storage-test-"));
  server = createServer((req, res) => {
    if (req.url === "/clip.mp4") res.end("video-bytes");
    else res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

describe("assertValidKey", () => {
  it.each(["assets/p1/a.jpg", "jobs/123/raw.mp4"])("accepts %s", (key) => {
    expect(assertValidKey(key)).toBe(key);
  });

  it.each(["", "../etc/passwd", "a/../../b", "/abs/path", "a//b", "a/./b", ".hidden", "a\\b", "a b"])(
    "rejects %j",
    (key) => {
      expect(() => assertValidKey(key)).toThrow(/Invalid storage key/);
    },
  );
});

describe("local storage", () => {
  it("round-trips a buffer and reports its size", async () => {
    const s = createLocalStorage(dir);
    const stored = await s.put("assets/p1/a.txt", Buffer.from("hello"));
    expect(stored.bytes).toBe(5);
    expect((await s.read("assets/p1/a.txt")).toString()).toBe("hello");
    expect(await s.stat("assets/p1/a.txt")).toEqual({ bytes: 5 });
  });

  it("streams a byte range", async () => {
    const s = createLocalStorage(dir);
    await s.put("r.txt", Buffer.from("0123456789"));
    const chunks: Buffer[] = [];
    for await (const c of s.stream("r.txt", { start: 2, end: 5 })) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe("2345");
  });

  it("returns null for a missing file and deletes idempotently", async () => {
    const s = createLocalStorage(dir);
    expect(await s.stat("missing.txt")).toBeNull();
    await s.delete("missing.txt");
  });

  it("downloads a remote file into storage", async () => {
    const s = createLocalStorage(dir);
    const stored = await s.downloadFromUrl(`${baseUrl}/clip.mp4`, "jobs/j1/raw.mp4");
    expect(stored.bytes).toBe("video-bytes".length);
  });

  it("fails clearly on a failed download and leaves no file", async () => {
    const s = createLocalStorage(dir);
    await expect(s.downloadFromUrl(`${baseUrl}/nope`, "jobs/j2/raw.mp4")).rejects.toThrow(/404/);
    expect(await s.stat("jobs/j2/raw.mp4")).toBeNull();
  });
});
