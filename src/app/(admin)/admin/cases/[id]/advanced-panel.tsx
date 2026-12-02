import Link from "next/link";
import { ChevronRight, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { CompiledPrompt } from "@/server/prompt/compile";

export type TargetPrompt = {
  modelKey: string;
  label: string;
  mode: string;
  compiled: CompiledPrompt | null;
};

/** Read-only compiled prompt per target. Editing goes through a new template version. */
export function AdvancedPanel({ targets }: { targets: TargetPrompt[] }) {
  return (
    <details className="group rounded-lg border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
        Avanzado: prompt compilado por modelo
      </summary>
      <ul className="divide-y divide-border border-t border-border">
        {targets.map((t) => (
          <li key={t.modelKey} className="space-y-2 px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-medium">{t.label}</h3>
              {t.compiled && <Badge>plantilla v{t.compiled.templateVersion}</Badge>}
              {t.compiled?.firstFrameOnly && <Badge tone="warning">solo imagen de inicio</Badge>}
              <Link
                href={`/admin/templates/${t.modelKey}/${t.mode}${t.compiled ? `?from=${t.compiled.templateVersion}` : ""}`}
                className="ml-auto text-xs text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
              >
                Editar plantilla (nueva versión)
              </Link>
            </div>
            {t.compiled ? (
              <>
                <p className="whitespace-pre-wrap rounded-md bg-surface-muted p-3 font-mono text-xs leading-relaxed">{t.compiled.prompt}</p>
                {t.compiled.negativePrompt && (
                  <p className="text-xs text-muted">
                    <span className="font-medium">Negativo:</span> {t.compiled.negativePrompt}
                  </p>
                )}
                {t.compiled.adjustments.map((a) => (
                  <p key={a} className="flex gap-1.5 text-xs text-warning">
                    <Info aria-hidden className="mt-px size-3.5 shrink-0" />
                    {a}
                  </p>
                ))}
              </>
            ) : (
              <p className="text-sm text-warning">No hay plantilla activa para este modo. Ejecuta pnpm db:seed o crea una.</p>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
