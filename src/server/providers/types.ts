import type { ModelKey, ProviderId } from "./registry";

/** Minimal asset info a provider needs to make an image fetchable. */
export type InputAsset = {
  id: string;
  storagePath: string;
  mime: string;
  remoteUrl: string | null;
  remoteUrlExpiresAt: Date | null;
};

export type PreparedInput = {
  url: string;
  /** Set when the provider uploaded the file: cache it on the asset row. */
  uploaded?: { url: string; expiresAt: Date | null };
};

export type SubmitRequest = {
  modelKey: ModelKey;
  endpoint: string;
  prompt: string;
  negativePrompt: string | null;
  startImageUrl: string;
  endImageUrl: string | null;
  durationS: number;
  aspectRatio: string;
  seed: number | null;
  idempotencyKey: string;
};

export type SubmitResult = {
  requestId: string;
  /** The exact payload sent, stored on the job for reproducibility. */
  payload: Record<string, unknown>;
};

export type ProviderStatus =
  | { state: "queued" | "running" }
  | { state: "completed" }
  | { state: "failed"; error: string };

export type ProviderResult = {
  videoUrl: string;
  /** Provider-reported cost; undefined → fall back to the registry estimate. */
  costUsd?: number;
  durationS?: number;
};

export interface VideoProvider {
  readonly id: ProviderId;
  /** Seconds to wait before the first status check, and between checks. */
  readonly pollIntervalS: number;
  prepareInput(asset: InputAsset): Promise<PreparedInput>;
  submit(req: SubmitRequest): Promise<SubmitResult>;
  getStatus(requestId: string, modelKey: ModelKey): Promise<ProviderStatus>;
  fetchResult(requestId: string, modelKey: ModelKey): Promise<ProviderResult>;
}

export type ProviderMap = Partial<Record<ProviderId, VideoProvider>>;

export class ProviderError extends Error {
  constructor(
    message: string,
    /** False for errors a retry won't fix (bad input, auth). */
    readonly retryable = true,
  ) {
    super(message);
  }
}
