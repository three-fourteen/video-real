import { z } from "zod";

/** Options chosen for a clip (brief: "Generación guiada" §3). */
export const videoSpecSchema = z.object({
  mode: z.enum(["recorrido", "antes_despues", "todo_virtual"]),
  camera: z.enum(["dolly_in", "pan_lr", "pan_rl", "orbit", "static"]),
  speed: z.enum(["lenta", "media"]),
  aspectRatio: z.enum(["16:9", "9:16"]),
  durationS: z.union([z.literal(5), z.literal(8), z.literal(10)]),
  transition: z.enum(["ia", "crossfade", "wipe"]),
  branding: z.object({ logo: z.boolean(), virtualLabel: z.boolean() }),
  musicTrackId: z.string().nullable(),
});
export type VideoSpec = z.infer<typeof videoSpecSchema>;
export type VideoMode = VideoSpec["mode"];

const position = z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]);

/** Per-agency overlay settings used by the ffmpeg postprocess. */
export const brandingSchema = z.object({
  logo: z.object({
    position,
    /** Logo width as a fraction of the video width. */
    widthRatio: z.number().min(0.03).max(0.5),
    opacity: z.number().min(0).max(1),
  }),
  virtualLabel: z.object({
    text: z.string().min(1),
    position,
    opacity: z.number().min(0).max(1),
  }),
});
export type Branding = z.infer<typeof brandingSchema>;

export const DEFAULT_BRANDING: Branding = {
  logo: { position: "top-right", widthRatio: 0.12, opacity: 0.9 },
  virtualLabel: { text: "Recreación virtual", position: "bottom-left", opacity: 0.85 },
};
