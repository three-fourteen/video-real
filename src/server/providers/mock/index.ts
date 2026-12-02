import path from "node:path";
import { pathToFileURL } from "node:url";
import type { VideoProvider } from "../types";

/**
 * Free fake provider for local dev and tests. State is encoded in the request id
 * ("mock_<submittedAtMs>_<outcome>") so the web app and the worker, which are
 * separate processes, agree on a job's status without shared memory.
 *
 * Put "[mock:fail]" in the prompt to simulate a provider failure.
 */
export const MOCK_FIXTURE = path.resolve("tests/fixtures/mock-clip.mp4");

export function createMockProvider({
  delayMs = 3000,
  now = () => Date.now(),
}: { delayMs?: number; now?: () => number } = {}): VideoProvider {
  const parse = (requestId: string) => {
    const [, ts, outcome] = requestId.split("_");
    return { submittedAt: Number(ts), outcome };
  };

  return {
    id: "mock",
    pollIntervalS: 2,
    async prepareInput(asset) {
      return { url: `mock://asset/${asset.id}` };
    },
    async submit(req) {
      const outcome = req.prompt.includes("[mock:fail]") ? "fail" : "ok";
      return {
        requestId: `mock_${now()}_${outcome}_${req.idempotencyKey.slice(0, 8)}`,
        payload: {
          prompt: req.prompt,
          negative_prompt: req.negativePrompt,
          image_url: req.startImageUrl,
          end_image_url: req.endImageUrl,
          duration: req.durationS,
          aspect_ratio: req.aspectRatio,
          seed: req.seed,
        },
      };
    },
    async getStatus(requestId) {
      const { submittedAt, outcome } = parse(requestId);
      const elapsed = now() - submittedAt;
      if (elapsed < delayMs / 2) return { state: "queued" };
      if (elapsed < delayMs) return { state: "running" };
      return outcome === "fail"
        ? { state: "failed", error: "Mock provider: simulated failure" }
        : { state: "completed" };
    },
    async fetchResult() {
      return { videoUrl: pathToFileURL(MOCK_FIXTURE).href, costUsd: 0, durationS: 8 };
    },
  };
}
