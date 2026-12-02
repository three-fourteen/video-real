"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { type Crop, MIN_CROP_WIDTH, clampCrop, defaultCrop, maxCropWidth } from "@/lib/crop";
import { saveCropAction } from "../actions";

type Props = {
  propertyId: string;
  role: "start" | "end";
  imageUrl: string;
  imgW: number;
  imgH: number;
  initial: Crop;
  label: string;
  onClose: () => void;
};

/**
 * 16:9 crop box over the original image. Drag (mouse/touch) or use arrow keys
 * to move; the slider sets the size. Coordinates are in source pixels.
 */
export function CropEditor({ propertyId, role, imageUrl, imgW, imgH, initial, label, onClose }: Props) {
  const router = useRouter();
  const sliderId = useId();
  const helpId = useId();
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; start: Crop } | null>(null);
  const [crop, setCrop] = useState<Crop>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const maxW = maxCropWidth(imgW, imgH);
  const minW = Math.min(MIN_CROP_WIDTH, maxW);
  const update = (next: { x: number; y: number; width: number }) => setCrop(clampCrop(next, imgW, imgH));

  /** Source pixels per screen pixel. */
  const scale = () => imgW / (stageRef.current?.getBoundingClientRect().width || imgW);

  const resize = (width: number) => {
    const cx = crop.x + crop.width / 2;
    const cy = crop.y + crop.height / 2;
    const height = width / (16 / 9);
    update({ x: cx - width / 2, y: cy - height / 2, width });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = (e.shiftKey ? 0.05 : 0.01) * imgW;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    update({ x: crop.x + m[0], y: crop.y + m[1], width: crop.width });
  };

  const save = () =>
    startSaving(async () => {
      setError(null);
      const res = await saveCropAction({ propertyId, role, x: crop.x, y: crop.y, width: crop.width });
      if (res.error) return setError(res.error);
      router.refresh();
      onClose();
    });

  const pct = (v: number, total: number) => `${(v / total) * 100}%`;
  const zoom = Math.round((crop.width / maxW) * 100);

  return (
    <div className="space-y-3 p-3">
      <div
        ref={stageRef}
        className="relative w-full touch-none select-none overflow-hidden rounded bg-black"
        style={{ aspectRatio: `${imgW} / ${imgH}` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated original, sized by the stage */}
        <img src={imageUrl} alt={`Imagen original de ${label.toLowerCase()}`} className="absolute inset-0 size-full" draggable={false} />
        <div
          role="group"
          tabIndex={0}
          aria-roledescription="recuadro de recorte"
          aria-label={`Recorte de ${label.toLowerCase()}: ${crop.width}×${crop.height} px desde (${crop.x}, ${crop.y})`}
          aria-describedby={helpId}
          onKeyDown={onKeyDown}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { px: e.clientX, py: e.clientY, start: crop };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const s = scale();
            update({ x: d.start.x + (e.clientX - d.px) * s, y: d.start.y + (e.clientY - d.py) * s, width: d.start.width });
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          className="absolute cursor-move outline-none ring-2 ring-white focus-visible:ring-4 focus-visible:ring-accent"
          style={{
            left: pct(crop.x, imgW),
            top: pct(crop.y, imgH),
            width: pct(crop.width, imgW),
            height: pct(crop.height, imgH),
            boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.55)",
          }}
        >
          {/* rule-of-thirds guides */}
          <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="border border-white/25" />
            ))}
          </div>
        </div>
      </div>

      <p id={helpId} className="text-xs text-muted">
        Arrastra el recuadro o usa las flechas (Mayús para pasos grandes). {crop.width}×{crop.height} px.
      </p>

      <div className="flex items-center gap-3">
        <label htmlFor={sliderId} className="shrink-0 text-sm">
          Tamaño
        </label>
        <input
          id={sliderId}
          type="range"
          min={minW}
          max={maxW}
          step={1}
          value={crop.width}
          disabled={minW === maxW}
          onChange={(e) => resize(Number(e.target.value))}
          aria-valuetext={`${zoom}% del máximo`}
          className="w-full accent-accent"
        />
        <span className="w-10 shrink-0 text-right text-xs tabular-nums text-muted">{zoom}%</span>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => setCrop(defaultCrop(imgW, imgH))} className={buttonClass("ghost", "sm")}>
          Centrar
        </button>
        <button type="button" onClick={onClose} disabled={saving} className={buttonClass("secondary", "sm")}>
          Cancelar
        </button>
        <button type="button" onClick={save} disabled={saving} className={buttonClass("primary", "sm")}>
          {saving && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
          Guardar recorte
        </button>
      </div>
    </div>
  );
}
