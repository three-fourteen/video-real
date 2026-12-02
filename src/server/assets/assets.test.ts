import { describe, expect, it } from "vitest";
import { clampCrop, defaultCrop, maxCropWidth } from "@/lib/crop";
import { validateImage } from "./validate";

describe("defaultCrop", () => {
  it("is the full frame for a 16:9 image", () => {
    expect(defaultCrop(1920, 1080)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  });

  it("trims top and bottom of a 4:3 photo, centred", () => {
    expect(defaultCrop(4000, 3000)).toEqual({ x: 0, y: 375, width: 4000, height: 2250 });
  });

  it("trims the sides of a very wide panorama", () => {
    expect(defaultCrop(6000, 1500)).toEqual({ x: 1666, y: 0, width: 2667, height: 1500 });
  });
});

describe("clampCrop", () => {
  it("forces 16:9 from the width", () => {
    expect(clampCrop({ x: 0, y: 0, width: 1600 }, 4000, 3000)).toEqual({ x: 0, y: 0, width: 1600, height: 900 });
  });

  it("keeps the crop inside the image", () => {
    expect(clampCrop({ x: 3500, y: 2900, width: 1600 }, 4000, 3000)).toEqual({
      x: 2400,
      y: 2100,
      width: 1600,
      height: 900,
    });
  });

  it("enforces minimum and maximum width", () => {
    expect(clampCrop({ x: 0, y: 0, width: 100 }, 4000, 3000).width).toBe(1280);
    expect(clampCrop({ x: -50, y: 0, width: 99999 }, 4000, 3000)).toMatchObject({ x: 0, width: 4000, height: 2250 });
  });

  it("never produces a crop wider than the largest that fits", () => {
    expect(maxCropWidth(1300, 731)).toBe(1299);
  });
});

describe("validateImage", () => {
  const ok = { format: "jpeg", width: 4000, height: 3000, bytes: 3_000_000 };

  it("accepts a normal photo", () => {
    expect(validateImage(ok)).toEqual({ ok: true });
  });

  it.each([
    [{ ...ok, bytes: 25 * 1024 * 1024 }, /20 MB/],
    [{ ...ok, format: "gif" }, /Formato no admitido/],
    [{ ...ok, format: undefined }, /Formato no admitido/],
    [{ ...ok, width: 1024, height: 768 }, /Resolución insuficiente/],
    [{ ...ok, width: 1280, height: 700 }, /Resolución insuficiente/],
  ])("rejects %o", (facts, message) => {
    const r = validateImage(facts);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(message);
  });
});
