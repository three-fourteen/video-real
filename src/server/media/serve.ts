import { Readable } from "node:stream";
import type { Storage } from "@/server/storage/types";
import { InvalidKeyError } from "@/server/storage/types";

const TYPES: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function contentTypeFor(key: string): string {
  return TYPES[key.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
}

/** Parses a single "bytes=start-end" range. Returns null if absent, "invalid" if unsatisfiable. */
export function parseRange(header: string | null, size: number) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return "invalid" as const;
  let start: number;
  let end: number;
  if (m[1] === "") {
    // suffix range: last N bytes
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return "invalid" as const;
  return { start, end };
}

/**
 * Builds the HTTP response for a stored file, with Range support for video.
 * Authorization happens before this is called.
 */
export async function serveStoredFile(store: Storage, key: string, rangeHeader: string | null) {
  let info;
  try {
    info = await store.stat(key);
  } catch (err) {
    if (err instanceof InvalidKeyError) return new Response("Not found", { status: 404 });
    throw err;
  }
  if (!info) return new Response("Not found", { status: 404 });

  const headers = new Headers({
    "Content-Type": contentTypeFor(key),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  });
  const range = parseRange(rangeHeader, info.bytes);
  if (range === "invalid") {
    headers.set("Content-Range", `bytes */${info.bytes}`);
    return new Response(null, { status: 416, headers });
  }
  const body = (r?: { start: number; end: number }) =>
    Readable.toWeb(store.stream(key, r)) as ReadableStream<Uint8Array>;

  if (range) {
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${info.bytes}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    return new Response(body(range), { status: 206, headers });
  }
  headers.set("Content-Length", String(info.bytes));
  return new Response(body(), { status: 200, headers });
}
