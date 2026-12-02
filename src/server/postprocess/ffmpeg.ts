import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import type { Branding } from "@/server/spec/types";
import type { PostProcessor, PostprocessResult } from "./types";

const run = promisify(execFile);

type Position = Branding["logo"]["position"];

export type VideoInfo = { width: number; height: number; durationS: number };

export async function probe(file: string, ffprobe = "ffprobe"): Promise<VideoInfo> {
  const { stdout } = await run(ffprobe, [
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=width,height:format=duration",
    "-of", "json",
    file,
  ]);
  const data = JSON.parse(stdout) as {
    streams?: { width: number; height: number }[];
    format?: { duration?: string };
  };
  const stream = data.streams?.[0];
  if (!stream) throw new Error("No video stream found");
  return { width: stream.width, height: stream.height, durationS: Number(data.format?.duration ?? 0) };
}

/** Overlay x/y expressions for a corner with a margin (ffmpeg overlay syntax). */
export function cornerXY(position: Position, margin: number) {
  const x = position.endsWith("left") ? `${margin}` : `main_w-overlay_w-${margin}`;
  const y = position.startsWith("top") ? `${margin}` : `main_h-overlay_h-${margin}`;
  return { x, y };
}

const escapeXml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

/** Renders the label as a PNG pill sized relative to the video height. */
export async function renderLabel(text: string, videoHeight: number, opacity: number): Promise<Buffer> {
  const fontSize = Math.round(videoHeight * 0.032);
  const padX = Math.round(fontSize * 0.7);
  const padY = Math.round(fontSize * 0.4);
  // Rough width estimate; sharp trims nothing, so keep it generous but tight.
  const textWidth = Math.ceil(text.length * fontSize * 0.56);
  const w = textWidth + padX * 2;
  const h = fontSize + padY * 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" rx="${Math.round(h / 4)}" fill="#000" fill-opacity="${0.55 * opacity}"/>
  <text x="${w / 2}" y="${h / 2}" font-family="Helvetica, Arial, sans-serif" font-size="${fontSize}"
    font-weight="600" fill="#fff" fill-opacity="${opacity}" text-anchor="middle" dominant-baseline="central">${escapeXml(text)}</text>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export type OverlayPlan = {
  logo?: { path: string; width: number; opacity: number; position: Position };
  label?: { path: string; position: Position };
  margin: number;
};

/** Builds the ffmpeg arguments. Pure, so it is unit-tested without ffmpeg. */
export function buildFfmpegArgs(input: string, output: string, plan: OverlayPlan): string[] {
  const args = ["-y", "-hide_banner", "-loglevel", "error", "-i", input];
  const filters: string[] = [];
  let last = "0:v";
  let idx = 1;

  if (plan.logo) {
    args.push("-i", plan.logo.path);
    const { x, y } = cornerXY(plan.logo.position, plan.margin);
    filters.push(
      `[${idx}:v]scale=${plan.logo.width}:-1,format=rgba,colorchannelmixer=aa=${plan.logo.opacity}[logo]`,
      `[${last}][logo]overlay=${x}:${y}[v${idx}]`,
    );
    last = `v${idx}`;
    idx++;
  }
  if (plan.label) {
    args.push("-i", plan.label.path);
    const { x, y } = cornerXY(plan.label.position, plan.margin);
    filters.push(`[${last}][${idx}:v]overlay=${x}:${y}[v${idx}]`);
    last = `v${idx}`;
    idx++;
  }

  if (filters.length > 0) {
    args.push("-filter_complex", filters.join(";"), "-map", `[${last}]`);
  } else {
    args.push("-map", "0:v");
  }
  args.push(
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
    "-an", "-movflags", "+faststart",
    output,
  );
  return args;
}

export function createFfmpegPostProcessor({
  ffmpeg = "ffmpeg",
  ffprobe = "ffprobe",
}: { ffmpeg?: string; ffprobe?: string } = {}): PostProcessor {
  return {
    async process(input): Promise<PostprocessResult> {
      const info = await probe(input.inputPath, ffprobe);
      const work = await mkdtemp(path.join(tmpdir(), "postprocess-"));
      try {
        const margin = Math.round(info.height * 0.04);
        const plan: OverlayPlan = { margin };
        if (input.logoPath) {
          plan.logo = {
            path: input.logoPath,
            width: Math.round(info.width * input.branding.logo.widthRatio / 2) * 2,
            opacity: input.branding.logo.opacity,
            position: input.branding.logo.position,
          };
        }
        if (input.showVirtualLabel) {
          const labelPath = path.join(work, "label.png");
          const { text, opacity, position } = input.branding.virtualLabel;
          await writeFile(labelPath, await renderLabel(text, info.height, opacity));
          plan.label = { path: labelPath, position };
        }
        await mkdir(path.dirname(input.outputPath), { recursive: true });
        await run(ffmpeg, buildFfmpegArgs(input.inputPath, input.outputPath, plan), {
          maxBuffer: 10 * 1024 * 1024,
        });
        return probe(input.outputPath, ffprobe);
      } catch (err) {
        const stderr = (err as { stderr?: string }).stderr?.trim();
        throw new Error(stderr ? `ffmpeg: ${stderr.split("\n").slice(-3).join(" | ")}` : String(err));
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    },
  };
}
