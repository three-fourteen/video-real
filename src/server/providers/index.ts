import { createMockProvider } from "./mock";
import type { ProviderMap } from "./types";

/**
 * Providers available in this process. Real adapters are added when their
 * API keys are configured (fal in T9, Higgsfield in T10).
 */
export function createProviders(): ProviderMap {
  return { mock: createMockProvider() };
}
