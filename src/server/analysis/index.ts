import { env } from "@/lib/env";
import { createClaudeAnalyzer } from "./claude";
import type { VisionAnalyzer } from "./types";

let instance: VisionAnalyzer | null | undefined;

/** The configured analyzer, or null when ANTHROPIC_API_KEY is not set. */
export function getAnalyzer(): VisionAnalyzer | null {
  if (instance === undefined) {
    const apiKey = env().ANTHROPIC_API_KEY;
    instance = apiKey ? createClaudeAnalyzer({ apiKey }) : null;
  }
  return instance;
}
