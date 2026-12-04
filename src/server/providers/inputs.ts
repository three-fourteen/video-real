import type { Storage } from "@/server/storage/types";
import type { InputAsset } from "./types";

/** A cached upload must stay valid at least this long to be reused. */
export const REUSE_MARGIN_MS = 2 * 60 * 60 * 1000;

/**
 * Returns the asset's cached public URL if it will outlive the margin (time
 * for the job to queue and the provider to fetch it), else null.
 * Cached URLs are public HTTPS links any provider can read.
 */
export function reusableRemoteUrl(asset: InputAsset, now: Date): string | null {
  if (!asset.remoteUrl?.startsWith("https://")) return null;
  if (asset.remoteUrlExpiresAt === null) return asset.remoteUrl;
  return asset.remoteUrlExpiresAt.getTime() - now.getTime() > REUSE_MARGIN_MS ? asset.remoteUrl : null;
}

export async function readAsset(storage: Storage, asset: InputAsset): Promise<Buffer> {
  return storage.read(asset.storagePath);
}
