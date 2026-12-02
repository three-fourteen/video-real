import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate } from "@/lib/media";
import { requireAdmin } from "@/server/auth/admin";
import { db } from "@/server/db/client";
import { getTarget, isModelKey } from "@/server/providers/registry";
import { MODES, listVersions } from "@/server/prompt/templates";
import { MODE_LABEL } from "@/server/spec/prefill";
import { activateVersionAction } from "../../actions";
import { TemplateEditor } from "./template-editor";

type Params = { model: string; mode: string };
const parse = ({ model, mode }: Params) =>
  isModelKey(model) && (MODES as readonly string[]).includes(mode) ? { model, mode: mode as (typeof MODES)[number] } : null;

export async function generateMetadata({ params }: PageProps<"/admin/templates/[model]/[mode]">): Promise<Metadata> {
  const p = parse(await params);
  return { title: p ? `${getTarget(p.model).label} · ${MODE_LABEL[p.mode]}` : "Plantilla" };
}

export default async function TemplatePage({ params, searchParams }: PageProps<"/admin/templates/[model]/[mode]">) {
  await requireAdmin();
  const p = parse(await params);
  if (!p) notFound();
  const target = getTarget(p.model);
  const versions = await listVersions(db(), p.model, p.mode);
  const sp = await searchParams;
  const from = Number(sp.from);
  const saved = Number(sp.saved) || null;
  const base = versions.find((v) => v.version === from) ?? versions.find((v) => v.active) ?? versions[0] ?? null;

  return (
    <>
      <PageHeader
        title={`${target.label} · ${MODE_LABEL[p.mode]}`}
        description={target.supportsNegativePrompt ? "El modelo recibe un prompt negativo aparte." : "El modelo no tiene prompt negativo: los negativos se añaden al final del prompt («Avoid: …»)."}
        back={{ href: "/admin/templates", label: "Plantillas" }}
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
        <section aria-labelledby="editor-heading" className="min-w-0 space-y-3">
          <h2 id="editor-heading" className="text-lg font-semibold tracking-tight">
            Nueva versión
          </h2>
          {saved && (
            <p role="status" className="rounded-md bg-success/10 px-3 py-2 text-sm text-success">
              Guardada la versión {saved}.
            </p>
          )}
          <TemplateEditor
            key={base?.id ?? "empty"}
            modelKey={p.model}
            mode={p.mode}
            baseVersion={base?.version ?? null}
            initialTemplate={base?.template ?? ""}
            initialNegative={base?.negativePrompt ?? ""}
          />
        </section>

        <section aria-labelledby="versions-heading" className="space-y-3">
          <h2 id="versions-heading" className="text-lg font-semibold tracking-tight">
            Versiones
          </h2>
          {versions.length === 0 ? (
            <p className="text-sm text-muted">Sin versiones todavía. Ejecuta pnpm db:seed para crear la v1.</p>
          ) : (
            <ol className="space-y-2">
              {versions.map((v) => (
                <li key={v.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">v{v.version}</span>
                    {v.active && <Badge tone="accent">Activa</Badge>}
                    <span className="ml-auto text-xs text-subtle">{formatDate(v.createdAt)}</span>
                  </div>
                  {v.notes && <p className="mt-1 text-xs text-muted">{v.notes}</p>}
                  <div className="mt-2 flex gap-2">
                    <a href={`?from=${v.version}`} className={buttonClass("ghost", "sm")}>
                      Partir de esta
                    </a>
                    {!v.active && (
                      <form action={activateVersionAction.bind(null, v.id)}>
                        <button type="submit" className={buttonClass("secondary", "sm")}>
                          Activar
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
