import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { assertValidKey, type Storage, type StoredObject } from "./types";

export function createLocalStorage(rootDir: string): Storage {
  const root = path.resolve(rootDir);

  const resolve = (key: string) => {
    const full = path.resolve(root, assertValidKey(key));
    // Defence in depth on top of key validation.
    if (!full.startsWith(root + path.sep)) throw new Error(`Key escapes storage root: ${key}`);
    return full;
  };

  async function writeAtomic(key: string, source: Readable): Promise<StoredObject> {
    const full = resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    const tmp = `${full}.${randomUUID()}.tmp`;
    try {
      await pipeline(source, createWriteStream(tmp));
      await rename(tmp, full);
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
    const { size } = await stat(full);
    return { key, bytes: size };
  }

  return {
    put(key, body) {
      return writeAtomic(key, Buffer.isBuffer(body) ? Readable.from([body]) : body);
    },
    read(key) {
      return readFile(resolve(key));
    },
    stream(key, range) {
      return createReadStream(resolve(key), range);
    },
    async stat(key) {
      try {
        const s = await stat(resolve(key));
        return s.isFile() ? { bytes: s.size } : null;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },
    localPath(key) {
      return resolve(key);
    },
    async downloadFromUrl(url, key) {
      const res = await fetch(url);
      if (!res.ok || !res.body) {
        throw new Error(`Download failed (${res.status}) for ${new URL(url).host}`);
      }
      return writeAtomic(key, Readable.fromWeb(res.body as import("node:stream/web").ReadableStream));
    },
    async delete(key) {
      await rm(resolve(key), { force: true });
    },
  };
}
