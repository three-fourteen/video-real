import type { Branding } from "@/server/spec/types";

export type PostprocessInput = {
  inputPath: string;
  outputPath: string;
  branding: Branding;
  /** Absolute path to the agency logo PNG, or null to skip the logo. */
  logoPath: string | null;
  showVirtualLabel: boolean;
};

export type PostprocessResult = { durationS: number; width: number; height: number };

/** Adds logo and "Recreación virtual" overlays. Never uses the video model. */
export interface PostProcessor {
  process(input: PostprocessInput): Promise<PostprocessResult>;
}
