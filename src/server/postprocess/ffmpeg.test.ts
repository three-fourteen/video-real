import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_BRANDING } from "@/server/spec/types";
import { buildFfmpegArgs, cornerXY, createFfmpegPostProcessor, probe, renderLabel } from "./ffmpeg";

const run = promisify(execFile);
const FIXTURE = path.resolve("tests/fixtures/mock-clip.mp4");
const hasFfmpeg = await run("ffmpeg", ["-version"]).then(() => true, () => false);

describe("cornerXY", () => {
  it("maps corners to overlay expressions", () => {
    expect(cornerXY("top-left", 20)).toEqual({ x: "20", y: "20" });
    expect(cornerXY("bottom-right", 20)).toEqual({ x: "main_w-overlay_w-20", y: "main_h-overlay_h-20" });
  });
});

describe("buildFfmpegArgs", () => {
  it("chains logo then label overlays and drops audio", () => {
    const args = buildFfmpegArgs("in.mp4", "out.mp4", {
      margin: 29,
      logo: { path: "logo.png", width: 154, opacity: 0.9, position: "top-right" },
      label: { path: "label.png", position: "bottom-left" },
    });
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toBe(
      "[1:v]scale=154:-1,format=rgba,colorchannelmixer=aa=0.9[logo];" +
        "[0:v][logo]overlay=main_w-overlay_w-29:29[v1];" +
        "[v1][2:v]overlay=29:main_h-overlay_h-29[v2]",
    );
    expect(args).toContain("-an");
    expect(args[args.indexOf("-map") + 1]).toBe("[v2]");
  });

  it("re-encodes without filters when nothing is overlaid", () => {
    const args = buildFfmpegArgs("in.mp4", "out.mp4", { margin: 10 });
    expect(args).not.toContain("-filter_complex");
    expect(args[args.indexOf("-map") + 1]).toBe("0:v");
  });
});

describe("renderLabel", () => {
  it("renders a PNG scaled to the video height and escapes text", async () => {
    const png = await renderLabel("Recreación <virtual> & co", 1080, 0.85);
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect(meta.height).toBeGreaterThan(40);
  });
});

describe.skipIf(!hasFfmpeg)("ffmpeg postprocessor (real ffmpeg)", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "pp-test-"));
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  type Region = { left: number; top: number; width: number; height: number };

  /** Mean R, G, B of a region of the frame at 4 s. */
  async function regionColor(video: string, region: Region) {
    const frame = path.join(dir, `frame-${path.basename(video)}.png`);
    await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "4", "-i", video, "-frames:v", "1", frame]);
    // stats() reads the input image, so crop to a buffer first.
    const crop = await sharp(frame).extract(region).png().toBuffer();
    const { channels } = await sharp(crop).stats();
    return channels.slice(0, 3).map((c) => c.mean);
  }

  /** Sum of per-channel differences between the same region in two videos. */
  async function colorChange(a: string, b: string, region: Region) {
    const [ca, cb] = [await regionColor(a, region), await regionColor(b, region)];
    return ca.reduce((sum, v, i) => sum + Math.abs(v - cb[i]), 0);
  }

  it("keeps duration and size and visibly adds logo and label", async () => {
    const logo = path.join(dir, "logo.png");
    await writeFile(
      logo,
      await sharp({ create: { width: 400, height: 200, channels: 4, background: "#ff00ff" } }).png().toBuffer(),
    );
    const out = path.join(dir, "out", "final.mp4");
    const result = await createFfmpegPostProcessor().process({
      inputPath: FIXTURE,
      outputPath: out,
      branding: DEFAULT_BRANDING,
      logoPath: logo,
      showVirtualLabel: true,
    });
    const input = await probe(FIXTURE);
    expect(result.width).toBe(input.width);
    expect(result.height).toBe(input.height);
    expect(Math.abs(result.durationS - input.durationS)).toBeLessThan(0.1);

    // Logo: top-right, margin 4% of 720 = 29 px. Magenta differs strongly from the source.
    const logoRegion = { left: 1280 - 29 - 100, top: 29 + 5, width: 60, height: 30 };
    const labelRegion = { left: 29 + 5, top: 720 - 29 - 30, width: 80, height: 20 };
    expect(await colorChange(FIXTURE, out, logoRegion)).toBeGreaterThan(60);
    expect(await colorChange(FIXTURE, out, labelRegion)).toBeGreaterThan(60);
    // A region away from the overlays stays the same.
    expect(await colorChange(FIXTURE, out, { left: 600, top: 400, width: 40, height: 40 })).toBeLessThan(15);
  }, 60_000);

  it("reports a readable error for a broken input", async () => {
    const bad = path.join(dir, "bad.mp4");
    await writeFile(bad, "not a video");
    await expect(
      createFfmpegPostProcessor().process({
        inputPath: bad,
        outputPath: path.join(dir, "x.mp4"),
        branding: DEFAULT_BRANDING,
        logoPath: null,
        showVirtualLabel: true,
      }),
    ).rejects.toThrow();
  });
});
