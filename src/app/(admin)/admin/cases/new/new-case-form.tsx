"use client";

import Image from "next/image";
import { startTransition, useActionState, useEffect, useId, useState } from "react";
import { ImagePlus, LoaderCircle, X } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { createCaseAction, type NewCaseState } from "../actions";

const MAX_MB = 20;

export function NewCaseForm() {
  const [state, action, pending] = useActionState<NewCaseState, FormData>(createCaseAction, { errors: {} });
  const e = state.errors;
  // Bumped on every submit so fields can tell a fresh server error from a stale one.
  const [attempt, setAttempt] = useState(0);

  return (
    <form
      // Submit manually: a form `action` would reset the inputs (including the
      // chosen files) after a validation error.
      onSubmit={(ev) => {
        ev.preventDefault();
        const data = new FormData(ev.currentTarget);
        setAttempt((n) => n + 1);
        startTransition(() => action(data));
      }}
      className="max-w-3xl space-y-8"
      noValidate
    >
      <fieldset className="grid gap-4 sm:grid-cols-2" disabled={pending}>
        <legend className="sr-only">Datos de la propiedad</legend>
        <Field id="title" label="Nombre del caso" error={e.title}>
          <input
            id="title"
            name="title"
            required
            maxLength={120}
            placeholder="Ático en Chamberí — salón"
            aria-invalid={e.title ? true : undefined}
            aria-describedby={e.title ? "title-error" : undefined}
            className={inputClass}
          />
        </Field>
        <Field id="address" label="Dirección" hint="Opcional">
          <input id="address" name="address" maxLength={200} className={inputClass} />
        </Field>
      </fieldset>

      <div className="grid gap-6 md:grid-cols-2">
        <ImageField
          name="start"
          label="Imagen de inicio"
          hint="Cómo está ahora (foto) o el primer render."
          defaultKind="photo"
          required
          error={e.start}
          attempt={attempt}
          disabled={pending}
        />
        <ImageField
          name="end"
          label="Imagen final"
          hint="Opcional. El render de cómo quedaría, para un antes → después."
          defaultKind="render"
          error={e.end}
          attempt={attempt}
          disabled={pending}
        />
      </div>

      {e.form && (
        <p role="alert" className="text-sm text-danger">
          {e.form}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
          {pending ? "Subiendo y recortando…" : "Crear caso"}
        </button>
        <p className="text-xs text-subtle">JPG, PNG o WebP · máx. {MAX_MB} MB · mínimo 1280×720 en 16:9</p>
      </div>
    </form>
  );
}

const inputClass =
  "block w-full rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none " +
  "focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30 aria-[invalid=true]:border-danger";

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-baseline justify-between text-sm font-medium">
        {label}
        {hint && <span className="text-xs font-normal text-subtle">{hint}</span>}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function ImageField({
  name,
  label,
  hint,
  defaultKind,
  required,
  error,
  attempt,
  disabled,
}: {
  name: "start" | "end";
  label: string;
  hint: string;
  defaultKind: "photo" | "render";
  required?: boolean;
  error?: string;
  attempt: number;
  disabled?: boolean;
}) {
  const id = useId();
  // A server error is hidden once the user picks another file, until the next submit.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const shownError = localError ?? (dismissedAt === attempt ? undefined : error);

  // Release the previous object URL whenever the preview changes or on unmount.
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const choose = (f: File | null) => {
    setLocalError(f && f.size > MAX_MB * 1024 * 1024 ? `La imagen supera ${MAX_MB} MB.` : null);
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
    setDismissedAt(attempt);
  };

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className="text-sm font-medium">
        {label} {!required && <span className="font-normal text-subtle">(opcional)</span>}
      </legend>
      <p className="-mt-1 text-xs text-muted">{hint}</p>

      <label
        htmlFor={id}
        className={`relative flex aspect-video cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border-2 border-dashed bg-surface text-sm text-muted transition-colors hover:border-subtle focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${
          shownError ? "border-danger" : "border-border"
        }`}
      >
        {preview ? (
          <Image src={preview} alt={`Vista previa: ${label}`} fill unoptimized className="object-cover" />
        ) : (
          <>
            <ImagePlus aria-hidden className="size-6 text-subtle" />
            <span>Elegir imagen</span>
          </>
        )}
        <input
          id={id}
          name={`${name}File`}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label={label}
          required={required}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={shownError ? `${id}-error` : undefined}
          className="sr-only"
          onChange={(ev) => choose(ev.target.files?.[0] ?? null)}
        />
      </label>

      {file && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span className="truncate">{file.name}</span>
          {!required && (
            <button
              type="button"
              onClick={() => {
                choose(null);
                const input = document.getElementById(id) as HTMLInputElement | null;
                if (input) input.value = "";
              }}
              className={buttonClass("ghost", "sm")}
            >
              <X aria-hidden className="size-3.5" />
              Quitar
            </button>
          )}
        </div>
      )}
      {shownError && (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {shownError}
        </p>
      )}

      <div role="radiogroup" aria-label={`Tipo de ${label.toLowerCase()}`} className="flex gap-4 text-sm">
        {(["photo", "render"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2">
            <input type="radio" name={`${name}Kind`} value={k} defaultChecked={k === defaultKind} className="accent-accent" />
            {k === "photo" ? "Foto real" : "Render"}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
