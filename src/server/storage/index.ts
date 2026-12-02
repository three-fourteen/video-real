import { env } from "@/lib/env";
import { createLocalStorage } from "./local";
import type { Storage } from "./types";

export type { Storage } from "./types";
export { assertValidKey, InvalidKeyError } from "./types";

let instance: Storage | undefined;

export function storage(): Storage {
  instance ??= createLocalStorage(env().DATA_DIR);
  return instance;
}
