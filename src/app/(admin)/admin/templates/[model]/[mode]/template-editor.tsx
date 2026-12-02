"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import type { ImageAnalysis } from "@/server/analysis/types";
import { compilePrompt } from "@/server/prompt/compile";
import { TEMPLATE_VARS, unknownPlaceholders } from "@/server/prompt/render";
import type { VideoMode, VideoSpec } from "@/server/spec/types";
import { createVersionAction } from "../../actions";

const SAMPLE_ANALYSIS: ImageAnalysis = {
  roomType: "salon",
  isRender: { start: false, end: true },
  samePointOfView: true,
  povSimilarity: 0.9,
  keyElements: ["floor-to-ceiling window", "herringbone oak floor"],
  lighting: "día",
  warnings: [],
};

const sampleSpec = (mode: VideoMode): VideoSpec => ({
  mode,
  camera: mode === "antes_despues" ? "static" : "dolly_in",
  speed: "lenta",
  aspectRatio: "16:9",
  durationS: 8,
  transition: "ia",
  branding: { logo: true, virtualLabel: true },
  musicTrackId: null,
});

const field = "w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-accent";

export function TemplateEditor({
  modelKey,
  mode,
  baseVersion,
  initialTemplate,
  initialNegative,
}: {
  modelKey: string;
  mode: VideoMode;
  baseVersion: number | null;
  initialTemplate: string;
  initialNegative: string;
}) {
  const router = useRouter();
  const [template, setTemplate] = useState(initialTemplate);
  const [negative, setNegative] = useState(initialNegative);
  const [notes, setNotes] = useState("");
  const [activate, setActivate] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const unknown = unknownPlaceholders(template);
  const preview = useMemo(() => {
    if (unknown.length) return null;
    return compilePrompt({
      modelKey,
      template: { version: 0, template, negativePrompt: negative },
      spec: sampleSpec(mode),
      analysis: SAMPLE_ANALYSIS,
      hasEnd: mode !== "recorrido",
    });
  }, [modelKey, mode, template, negative, unknown.length]);
  const changed = template.trim() !== initialTemplate.trim() || negative.trim() !== initialNegative.trim();

  return (
    <form
      className="space-y-4 rounded-lg border border-border bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const res = await createVersionAction({ modelKey, mode, template, negativePrompt: negative, notes: notes || null, activate });
          if (res.error) setError(res.error);
          else router.replace(`?saved=${res.version}`);
        });
      }}
    >
      {baseVersion !== null && <p className="text-xs text-subtle">Partiendo de la versión {baseVersion}.</p>}

      <div className="space-y-1.5">
        <label htmlFor="tpl" className="text-sm font-medium">
          Plantilla
        </label>
        <textarea id="tpl" name="template" rows={6} className={field} value={template} onChange={(e) => setTemplate(e.target.value)} aria-describedby="tpl-help" />
        <p id="tpl-help" className="text-xs text-subtle">
          Variables: {TEMPLATE_VARS.map((v) => `{{${v}}}`).join(" ")}. Escribe en inglés.
        </p>
        {unknown.length > 0 && (
          <p role="alert" className="text-sm text-danger">
            Variables desconocidas: {unknown.map((u) => `{{${u}}}`).join(", ")}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="neg" className="text-sm font-medium">
          Negativos adicionales
        </label>
        <input id="neg" name="negativePrompt" className={field} value={negative} onChange={(e) => setNegative(e.target.value)} aria-describedby="neg-help" />
        <p id="neg-help" className="text-xs text-subtle">Separados por comas. Se suman a los negativos fijos del modo (personas, paredes deformadas…).</p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="notes" className="text-sm font-medium">
          Notas <span className="font-normal text-subtle">(qué cambia y por qué)</span>
        </label>
        <input id="notes" name="notes" className={field.replace("font-mono ", "")} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      {preview && (
        <div className="space-y-1.5 rounded-md bg-surface-muted p-3">
          <p className="text-xs font-medium text-subtle">Vista previa con un salón de ejemplo</p>
          <p className="text-sm leading-relaxed">{preview.prompt}</p>
          {preview.negativePrompt && (
            <p className="text-xs text-muted">
              <span className="font-medium">Negativo:</span> {preview.negativePrompt}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 border-t border-border pt-4">
        <button type="submit" disabled={!changed || unknown.length > 0 || pending} className={buttonClass()}>
          {pending && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
          Guardar como nueva versión
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="activate" className="size-4 accent-[var(--accent)]" checked={activate} onChange={(e) => setActivate(e.target.checked)} />
          Activar al guardar
        </label>
        {error && (
          <p role="alert" className="w-full text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
