import type { Readable } from "node:stream";

export type StoredObject = { key: string; bytes: number };

/**
 * Media storage. Keys are relative, slash-separated paths such as
 * "assets/<propertyId>/<assetId>.jpg". Local filesystem now, R2 later.
 */
export interface Storage {
  put(key: string, body: Buffer | Readable): Promise<StoredObject>;
  read(key: string): Promise<Buffer>;
  /** Byte-range stream for video playback (end inclusive). */
  stream(key: string, range?: { start: number; end: number }): Readable;
  stat(key: string): Promise<{ bytes: number } | null>;
  /** Absolute local path, for tools like ffmpeg and sharp. */
  localPath(key: string): string;
  /** Downloads a remote file (e.g. a provider output URL) into storage. */
  downloadFromUrl(url: string, key: string): Promise<StoredObject>;
  delete(key: string): Promise<void>;
}

export class InvalidKeyError extends Error {
  constructor(key: string) {
    super(`Invalid storage key: ${JSON.stringify(key)}`);
  }
}

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Accepts only plain relative paths: no "..", no absolute paths, no odd characters. */
export function assertValidKey(key: string): string {
  const parts = key.split("/");
  if (key.length === 0 || key.length > 300 || parts.some((p) => !SEGMENT.test(p) || p === "." || p === "..")) {
    throw new InvalidKeyError(key);
  }
  return key;
}
