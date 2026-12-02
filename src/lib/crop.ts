/** Crop rectangle in source-image pixels. */
export type Crop = { x: number; y: number; width: number; height: number };

export const TARGET_RATIO = 16 / 9;
/** Smallest 16:9 frame we accept: 1280×720 (720p). */
export const MIN_CROP_WIDTH = 1280;

/** Largest centred crop with the target ratio. */
export function defaultCrop(imgW: number, imgH: number, ratio = TARGET_RATIO): Crop {
  let width = imgW;
  let height = Math.round(width / ratio);
  if (height > imgH) {
    height = imgH;
    width = Math.round(height * ratio);
  }
  return {
    x: Math.floor((imgW - width) / 2),
    y: Math.floor((imgH - height) / 2),
    width,
    height,
  };
}

/** Width of the largest crop with the target ratio that fits. */
export function maxCropWidth(imgW: number, imgH: number, ratio = TARGET_RATIO): number {
  return Math.min(imgW, Math.floor(imgH * ratio));
}

/**
 * Normalises a crop requested by the client: forces the ratio (height follows
 * width), keeps it inside the image and enforces the minimum size.
 */
export function clampCrop(
  req: { x: number; y: number; width: number },
  imgW: number,
  imgH: number,
  ratio = TARGET_RATIO,
): Crop {
  const maxW = maxCropWidth(imgW, imgH, ratio);
  const minW = Math.min(MIN_CROP_WIDTH, maxW);
  const width = Math.round(Math.min(maxW, Math.max(minW, req.width)));
  const height = Math.min(imgH, Math.round(width / ratio));
  const x = Math.round(Math.min(Math.max(0, req.x), imgW - width));
  const y = Math.round(Math.min(Math.max(0, req.y), imgH - height));
  return { x, y, width, height };
}
