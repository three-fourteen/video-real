import type { ImageAnalysis } from "@/server/analysis/types";
import type { VideoSpec } from "@/server/spec/types";

/** Prompts are written in English: every candidate model follows English best. */

export const ROOM_EN: Record<ImageAnalysis["roomType"], string> = {
  salon: "living room",
  cocina: "kitchen",
  dormitorio: "bedroom",
  baño: "bathroom",
  terraza: "terrace",
  exterior: "building exterior",
  otro: "room",
};

export const LIGHTING_EN: Record<ImageAnalysis["lighting"], string> = {
  día: "soft natural daylight",
  atardecer: "warm golden-hour light",
  noche: "calm evening lighting with warm lamps",
  interior: "even interior lighting",
};

export const CAMERA_PHRASES: Record<VideoSpec["camera"], Record<VideoSpec["speed"], string>> = {
  static: {
    lenta: "The camera stays completely still on a tripod.",
    media: "The camera stays completely still on a tripod.",
  },
  dolly_in: {
    lenta: "The camera performs a very slow, smooth dolly-in.",
    media: "The camera performs a smooth, steady dolly-in.",
  },
  pan_lr: {
    lenta: "The camera pans slowly and smoothly from left to right.",
    media: "The camera pans smoothly from left to right.",
  },
  pan_rl: {
    lenta: "The camera pans slowly and smoothly from right to left.",
    media: "The camera pans smoothly from right to left.",
  },
  orbit: {
    lenta: "The camera orbits slowly and smoothly around the centre of the room.",
    media: "The camera orbits smoothly around the centre of the room.",
  },
};

/** Brief §5: fixed negatives per mode. Furniture may only change in antes_despues. */
const BASE_NEGATIVES = [
  "people",
  "animals",
  "warped or bending walls",
  "warped floor",
  "added doors or windows",
  "text",
  "watermarks",
  "flicker",
];

export const NEGATIVES_BY_MODE: Record<VideoSpec["mode"], readonly string[]> = {
  recorrido: [...BASE_NEGATIVES, "furniture appearing, disappearing or changing"],
  antes_despues: BASE_NEGATIVES,
  todo_virtual: [...BASE_NEGATIVES, "furniture appearing, disappearing or changing"],
};
