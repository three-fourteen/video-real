import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ImageAnalysis } from "@/server/analysis/types";
import { AnalyzeButton } from "./analyze-button";

const ROOM: Record<ImageAnalysis["roomType"], string> = {
  salon: "Salón",
  cocina: "Cocina",
  dormitorio: "Dormitorio",
  baño: "Baño",
  terraza: "Terraza",
  exterior: "Exterior",
  otro: "Otro",
};

export function AnalysisSection({
  propertyId,
  analysis,
  model,
  configured,
  hasEnd,
  declaredKinds,
}: {
  propertyId: string;
  analysis: ImageAnalysis | null;
  model: string | null;
  configured: boolean;
  hasEnd: boolean;
  declaredKinds: { start: string | null; end: string | null };
}) {
  if (!analysis) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-surface p-5">
        <p className="mb-4 text-sm text-muted">
          Claude revisa las imágenes para detectar el tipo de estancia, si comparten punto de vista y qué elementos deben
          conservarse. Cuesta menos de 0,10 $ y se guarda para este recorte.
        </p>
        {configured ? (
          <AnalyzeButton propertyId={propertyId} />
        ) : (
          <p className="text-sm text-warning">Añade ANTHROPIC_API_KEY en .env.local y reinicia el servidor para activarlo.</p>
        )}
      </div>
    );
  }

  // Disagreements between what the admin declared and what the model saw.
  const mismatches: string[] = [];
  const check = (label: string, declared: string | null, detected: boolean | null) => {
    if (declared === null || detected === null) return;
    if (declared === "photo" && detected) mismatches.push(`La imagen de ${label} parece un render, pero está marcada como foto.`);
    if (declared === "render" && !detected) mismatches.push(`La imagen de ${label} parece una foto, pero está marcada como render.`);
  };
  check("inicio", declaredKinds.start, analysis.isRender.start);
  check("final", declaredKinds.end, analysis.isRender.end);
  const warnings = [...mismatches, ...analysis.warnings];

  return (
    <div className="space-y-4 rounded-lg border border-border bg-surface p-5">
      <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Estancia">{ROOM[analysis.roomType]}</Fact>
        <Fact label="Iluminación">{analysis.lighting[0].toUpperCase() + analysis.lighting.slice(1)}</Fact>
        <Fact label="Render detectado">
          Inicio: {analysis.isRender.start ? "sí" : "no"}
          {hasEnd && ` · Final: ${analysis.isRender.end ? "sí" : "no"}`}
        </Fact>
        <Fact label="Mismo punto de vista">
          {analysis.samePointOfView === null
            ? "— (una sola imagen)"
            : `${analysis.samePointOfView ? "Sí" : "No"} · ${Math.round(analysis.povSimilarity * 100)} %`}
        </Fact>
      </dl>

      <div className="space-y-1.5">
        <h3 className="text-sm font-medium">Elementos a conservar</h3>
        {analysis.keyElements.length ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Elementos a conservar">
            {analysis.keyElements.map((k) => (
              <li key={k}>
                <Badge>{k}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Ninguno destacado.</p>
        )}
        <p className="text-xs text-subtle">En inglés porque se usan tal cual en el prompt del vídeo.</p>
      </div>

      {warnings.length > 0 && (
        <ul className="space-y-1.5 rounded-md bg-warning/10 p-3 text-sm text-warning">
          {warnings.map((w) => (
            <li key={w} className="flex gap-2">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      )}

      {model && <p className="text-xs text-subtle">Analizado con {model}.</p>}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}
