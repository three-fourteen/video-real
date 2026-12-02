"use client";

import { useMemo, useState, useTransition } from "react";
import { CircleAlert, Lock, LoaderCircle, RotateCcw, TriangleAlert } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { CAMERA_LABEL, MODE_LABEL, checkSpec, specSummary, type SpecContext } from "@/server/spec/prefill";
import type { VideoSpec } from "@/server/spec/types";
import { resetSpecAction, saveSpecAction } from "./actions";

type Option<T> = { value: T; label: string; hint?: string };

const MODES: Option<VideoSpec["mode"]>[] = [
  { value: "recorrido", label: MODE_LABEL.recorrido, hint: "Movimiento de cámara sobre la estancia" },
  { value: "antes_despues", label: MODE_LABEL.antes_despues, hint: "De la imagen de inicio a la final" },
  { value: "todo_virtual", label: MODE_LABEL.todo_virtual, hint: "Estancia completamente recreada" },
];
const CAMERAS = (Object.keys(CAMERA_LABEL) as VideoSpec["camera"][]).map((value) => ({
  value,
  label: CAMERA_LABEL[value][0].toUpperCase() + CAMERA_LABEL[value].slice(1),
}));
const SPEEDS: Option<VideoSpec["speed"]>[] = [
  { value: "lenta", label: "Lenta" },
  { value: "media", label: "Media" },
];
const RATIOS: Option<VideoSpec["aspectRatio"]>[] = [
  { value: "16:9", label: "16:9 horizontal" },
  { value: "9:16", label: "9:16 vertical" },
];
const DURATIONS: Option<VideoSpec["durationS"]>[] = [5, 8, 10].map((v) => ({ value: v as VideoSpec["durationS"], label: `${v} s` }));
const TRANSITIONS: Option<VideoSpec["transition"]>[] = [
  { value: "ia", label: "Con IA", hint: "El modelo genera la transformación" },
  { value: "crossfade", label: "Crossfade", hint: "Fundido con ffmpeg, sin IA" },
  { value: "wipe", label: "Wipe", hint: "Cortinilla con ffmpeg, sin IA" },
];

export function SpecEditor({
  propertyId,
  initial,
  isCustom,
  context,
  musicTracks,
}: {
  propertyId: string;
  initial: VideoSpec;
  isCustom: boolean;
  context: SpecContext;
  musicTracks: { id: string; title: string; mood: string | null }[];
}) {
  const [spec, setSpec] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [resetting, startReset] = useTransition();

  // Re-sync when the server sends a different spec (save, reset, re-analysis).
  const initialKey = JSON.stringify(initial);
  const [seenKey, setSeenKey] = useState(initialKey);
  if (seenKey !== initialKey) {
    setSeenKey(initialKey);
    setSpec(initial);
    setBaseline(initial);
  }

  const check = useMemo(() => checkSpec(spec, context), [spec, context]);
  const dirty = JSON.stringify(spec) !== JSON.stringify(baseline);
  const set = <K extends keyof VideoSpec>(key: K, value: VideoSpec[K]) => setSpec((s) => ({ ...s, [key]: value }));

  return (
    <form
      className="space-y-6 rounded-lg border border-border bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        startSave(async () => {
          setError(null);
          const res = await saveSpecAction(propertyId, spec);
          if (res.error) setError(res.error);
          else setBaseline(spec);
        });
      }}
    >
      <div className="rounded-md bg-surface-muted px-3 py-2 text-sm">
        <span className="text-subtle">Resumen: </span>
        <output className="font-medium" aria-live="polite">
          {specSummary(spec)}
        </output>
      </div>

      <Choice legend="Modo" name="mode" options={MODES} value={spec.mode} onChange={(v) => set("mode", v)} disabledValues={context.hasEnd ? [] : ["antes_despues"]} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Choice legend="Cámara" name="camera" options={CAMERAS} value={spec.camera} onChange={(v) => set("camera", v)} />
        <Choice legend="Velocidad" name="speed" options={SPEEDS} value={spec.speed} onChange={(v) => set("speed", v)} />
        <Choice legend="Formato" name="aspectRatio" options={RATIOS} value={spec.aspectRatio} onChange={(v) => set("aspectRatio", v)} />
        <Choice legend="Duración" name="durationS" options={DURATIONS} value={spec.durationS} onChange={(v) => set("durationS", v)} />
      </div>

      {spec.mode === "antes_despues" && (
        <Choice legend="Transición" name="transition" options={TRANSITIONS} value={spec.transition} onChange={(v) => set("transition", v)} />
      )}

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Marca y música</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            name="logo"
            checked={spec.branding.logo}
            onChange={(e) => set("branding", { ...spec.branding, logo: e.target.checked })}
          />
          Logo de la agencia
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            name="virtualLabel"
            checked={spec.branding.virtualLabel}
            disabled={check.locks.virtualLabel}
            aria-describedby={check.locks.virtualLabel ? "virtual-lock" : undefined}
            onChange={(e) => set("branding", { ...spec.branding, virtualLabel: e.target.checked })}
          />
          Marca «Recreación virtual»
          {check.locks.virtualLabel && (
            <span id="virtual-lock" className="inline-flex items-center gap-1 text-xs text-subtle">
              <Lock aria-hidden className="size-3" /> obligatoria: hay un render
            </span>
          )}
        </label>
        <label className="flex flex-wrap items-center gap-2 pt-1 text-sm">
          Música
          <select
            name="musicTrackId"
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            value={spec.musicTrackId ?? ""}
            onChange={(e) => set("musicTrackId", e.target.value || null)}
          >
            <option value="">Sin música</option>
            {musicTracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
                {t.mood ? ` · ${t.mood}` : ""}
              </option>
            ))}
          </select>
          {musicTracks.length === 0 && <span className="text-xs text-subtle">Aún no hay pistas en la biblioteca.</span>}
        </label>
      </fieldset>

      {(check.errors.length > 0 || check.warnings.length > 0) && (
        <ul className="space-y-1.5" aria-label="Avisos">
          {check.errors.map((m) => (
            <li key={m} className="flex gap-2 rounded-md bg-danger/10 p-2.5 text-sm text-danger">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {m}
            </li>
          ))}
          {check.warnings.map((m) => (
            <li key={m} className="flex gap-2 rounded-md bg-warning/10 p-2.5 text-sm text-warning">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {m}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <button type="submit" disabled={!dirty || saving} className={buttonClass()}>
          {saving && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
          Guardar opciones
        </button>
        {dirty && (
          <button type="button" className={buttonClass("ghost")} onClick={() => setSpec(baseline)}>
            Descartar cambios
          </button>
        )}
        {isCustom && !dirty && (
          <button
            type="button"
            disabled={resetting}
            className={buttonClass("secondary")}
            onClick={() => startReset(() => resetSpecAction(propertyId))}
          >
            <RotateCcw aria-hidden className="size-4" />
            Volver a los valores automáticos
          </button>
        )}
        <span className="text-xs text-subtle">{isCustom ? "Opciones editadas a mano." : "Valores automáticos según las imágenes."}</span>
        {error && (
          <p role="alert" className="w-full text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

function Choice<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
  disabledValues = [],
}: {
  legend: string;
  name: string;
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  disabledValues?: T[];
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const disabled = disabledValues.includes(o.value);
          return (
            <label
              key={String(o.value)}
              className={`relative cursor-pointer rounded-md border px-3 py-1.5 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                value === o.value ? "border-accent bg-accent/10 font-medium" : "border-border hover:bg-surface-muted"
              } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
              title={o.hint}
            >
              <input
                type="radio"
                name={name}
                className="sr-only"
                checked={value === o.value}
                disabled={disabled}
                onChange={() => onChange(o.value)}
              />
              {o.label}
              {o.hint && <span className="sr-only"> — {o.hint}</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
