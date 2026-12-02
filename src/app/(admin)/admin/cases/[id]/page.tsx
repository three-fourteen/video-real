import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Info } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate } from "@/lib/media";
import { requireAdmin } from "@/server/auth/admin";
import { getCase } from "@/server/cases/service";
import { db } from "@/server/db/client";
import { FramePanel } from "./frame-panel";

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

      <section aria-labelledby="analysis-heading" className="mt-10 space-y-2">
        <h2 id="analysis-heading" className="text-lg font-semibold tracking-tight">
          Análisis y opciones del vídeo
        </h2>
        <p className="rounded-lg border border-dashed border-border bg-surface p-4 text-sm text-muted">
          El análisis con IA de las imágenes y las opciones del vídeo aparecerán aquí cuando se configure la clave de
          Anthropic.
        </p>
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
