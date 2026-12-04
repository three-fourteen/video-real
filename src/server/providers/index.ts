import { env } from "@/lib/env";
import { storage as defaultStorage } from "@/server/storage";
import type { Storage } from "@/server/storage/types";
import { createFalApi, createFalProvider } from "./fal";
import { createHiggsfieldProvider } from "./higgsfield";
import { createMockProvider } from "./mock";
import type { ProviderMap } from "./types";

/**
 * Providers available in this process. Real adapters are added only when
 * their keys are set in .env.local; the mock is always there.
 */
export function createProviders(storage: Storage = defaultStorage()): ProviderMap {
  const e = env();
  const providers: ProviderMap = { mock: createMockProvider() };
  if (e.FAL_KEY) {
    providers.fal = createFalProvider({ api: createFalApi(e.FAL_KEY), storage });
  }
  if (e.HIGGSFIELD_KEY_ID && e.HIGGSFIELD_KEY_SECRET) {
    providers.higgsfield = createHiggsfieldProvider({
      keyId: e.HIGGSFIELD_KEY_ID,
      keySecret: e.HIGGSFIELD_KEY_SECRET,
      storage,
    });
  }
  return providers;
}
