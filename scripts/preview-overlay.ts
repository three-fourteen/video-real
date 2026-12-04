/**
 * Dev helper: runs the overlay on the fixture clip (or a given video) and saves
 * the result plus a still frame, to tune branding visually.
 * Usage: pnpm preview-overlay [outDir] [video] [logo.png]
 */
import { execFile } from "node:child_process";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { createFfmpegPostProcessor } from "@/server/postprocess/ffmpeg";
import { DEFAULT_BRANDING } from "@/server/spec/types";

async function main() {
  const outDir = path.resolve(process.argv[2] ?? "data/preview");
  const video = path.resolve(process.argv[3] ?? "tests/fixtures/mock-clip.mp4");
  await mkdir(outDir, { recursive: true });
  const logo = process.argv[4] ? path.resolve(process.argv[4]) : path.join(outDir, "sample-logo.png");
  // Only create a placeholder when there is no logo yet: never overwrite a real one.
  const exists = await access(logo).then(() => true, () => false);
  if (!process.argv[4] && !exists) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="140"><rect width="400" height="140" rx="16" fill="#1d4ed8"/><text x="200" y="70" font-family="Helvetica" font-size="56" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central">LOGO</text></svg>`;
    await writeFile(logo, await sharp(Buffer.from(svg)).png().toBuffer());
  }
  const output = path.join(outDir, "final.mp4");
  const result = await createFfmpegPostProcessor().process({
    inputPath: video,
    outputPath: output,
    branding: DEFAULT_BRANDING,
    logoPath: logo,
    showVirtualLabel: true,
  });
  const frame = path.join(outDir, "frame.png");
  await promisify(execFile)("ffmpeg", ["-y", "-loglevel", "error", "-ss", "4", "-i", output, "-frames:v", "1", frame]);
  console.log({ ...result, output, frame });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
