import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Info } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate } from "@/lib/media";
import { requireAdmin } from "@/server/auth/admin";
import { getAnalyzer } from "@/server/analysis";
import { CLAUDE_VISION_MODEL } from "@/server/analysis/claude";
import { findAnalysis, parseStoredAnalysis } from "@/server/analysis/service";
import { getCase } from "@/server/cases/service";
import { getCaseSpecState } from "@/server/cases/spec";
import { musicTrack } from "@/server/db/schema";
import { getTarget, selectableTargets } from "@/server/providers/registry";
import { compilePrompt } from "@/server/prompt/compile";
import { getActiveTemplate } from "@/server/prompt/templates";
import { db } from "@/server/db/client";
import { AdvancedPanel, type TargetPrompt } from "./advanced-panel";
import { AnalysisSection } from "./analysis-section";
import { FramePanel } from "./frame-panel";
import { SpecEditor } from "./spec-editor";

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata({ params }: PageProps<"/admin/cases/[id]">): Promise<Metadata> {
  const { id } = await params;
  const c = UUID.test(id) ? await getCase(db(), id) : null;
  return { title: c?.title ?? "Caso" };
}

export default async function CasePage({ params }: PageProps<"/admin/cases/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const c = UUID.test(id) ? await getCase(db(), id) : null;
  if (!c) notFound();

  const analyzer = getAnalyzer();
  const analysisRow = await findAnalysis(db(), c, analyzer?.model ?? CLAUDE_VISION_MODEL);
  const analysis = analysisRow ? parseStoredAnalysis(analysisRow) : null;
  const [specState, tracks] = await Promise.all([
    getCaseSpecState(db(), c, analysis),
    db().select({ id: musicTrack.id, title: musicTrack.title, mood: musicTrack.mood }).from(musicTrack).orderBy(musicTrack.title),
  ]);
  const spec = specState.spec;
  const targetPrompts: TargetPrompt[] = await Promise.all(
    selectableTargets().map(async (modelKey) => {
      const tpl = await getActiveTemplate(db(), modelKey, spec.mode);
      return {
        modelKey,
        label: getTarget(modelKey).label,
        mode: spec.mode,
        compiled: tpl ? compilePrompt({ modelKey, template: tpl, spec, analysis, hasEnd: c.end !== null }) : null,
      };
    }),
  );

  return (
    <>
      <PageHeader
        title={c.title}
        description={[c.address, `Creado el ${formatDate(c.createdAt)}`].filter(Boolean).join(" · ")}
        back={{ href: "/admin/cases", label: "Casos" }}
      />

      <section aria-labelledby="frames-heading" className="space-y-4">
        <h2 id="frames-heading" className="text-lg font-semibold tracking-tight">
          Imágenes
        </h2>
        <div className="grid gap-6 lg:grid-cols-2">
          {c.start && <FramePanel propertyId={c.id} role="start" frame={toFrame(c.start)} />}
          {c.end ? (
            <FramePanel propertyId={c.id} role="end" frame={toFrame(c.end)} />
          ) : (
            <div className="flex items-start gap-3 rounded-lg border border-border bg-surface p-4 text-sm text-muted">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
              <p>Solo hay imagen de inicio: el vídeo será un recorrido de cámara sobre esta imagen.</p>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="analysis-heading" className="mt-10 space-y-4">
        <h2 id="analysis-heading" className="text-lg font-semibold tracking-tight">
          Análisis de imágenes
        </h2>
        <AnalysisSection
          propertyId={c.id}
          analysis={analysis}
          model={analysis ? analysisRow!.model : null}
          configured={analyzer !== null}
          hasEnd={c.end !== null}
          declaredKinds={{ start: c.start?.crop.kind ?? null, end: c.end?.crop.kind ?? null }}
        />
      </section>

      <section aria-labelledby="spec-heading" className="mt-10 space-y-4">
        <h2 id="spec-heading" className="text-lg font-semibold tracking-tight">
          Opciones del vídeo
        </h2>
        <SpecEditor
          propertyId={c.id}
          initial={specState.spec}
          isCustom={specState.isCustom}
          context={specState.context}
          musicTracks={tracks}
        />
        <AdvancedPanel targets={targetPrompts} />
      </section>
    </>
  );
}

function toFrame(f: NonNullable<Awaited<ReturnType<typeof getCase>>>["start"] & object) {
  return {
    kind: f.crop.kind,
    cropKey: f.crop.storagePath,
    cropW: f.crop.meta.width,
    cropH: f.crop.meta.height,
    originalKey: f.original.storagePath,
    originalW: f.original.meta.width,
    originalH: f.original.meta.height,
    crop: f.crop.meta.crop ?? { x: 0, y: 0, width: f.crop.meta.width, height: f.crop.meta.height },
  };
}
