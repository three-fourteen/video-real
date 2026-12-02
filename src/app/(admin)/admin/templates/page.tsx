import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { requireAdmin } from "@/server/auth/admin";
import { db } from "@/server/db/client";
import { getTarget, selectableTargets } from "@/server/providers/registry";
import { MODES, listTemplates } from "@/server/prompt/templates";
import { MODE_LABEL } from "@/server/spec/prefill";

export const metadata: Metadata = { title: "Plantillas" };

export default async function TemplatesPage() {
  await requireAdmin();
  const rows = await listTemplates(db());
  const targets = selectableTargets().map((key) => ({ key, target: getTarget(key) }));

  return (
    <>
      <PageHeader
        title="Plantillas de prompt"
        description="Una plantilla por modelo y modo. Editar crea una versión nueva; las anteriores se conservan para poder reproducir cada vídeo."
      />
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="border-b border-border text-left text-xs text-subtle">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                Modelo
              </th>
              {MODES.map((m) => (
                <th key={m} scope="col" className="px-4 py-3 font-medium">
                  {MODE_LABEL[m]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {targets.map(({ key, target }) => (
              <tr key={key}>
                <th scope="row" className="px-4 py-3 text-left font-medium">
                  {target.label}
                  <span className="block text-xs font-normal text-subtle">
                    {target.supportsNegativePrompt ? "Prompt negativo propio" : "Negativos dentro del prompt"}
                  </span>
                </th>
                {MODES.map((mode) => {
                  const versions = rows.filter((r) => r.videoModel === key && r.mode === mode);
                  const active = versions.find((v) => v.active);
                  return (
                    <td key={mode} className="px-4 py-3">
                      <Link
                        href={`/admin/templates/${key}/${mode}`}
                        className="inline-flex items-center gap-2 rounded-md px-2 py-1 -mx-2 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"
                        aria-label={`${target.label} · ${MODE_LABEL[mode]}: ${active ? `versión ${active.version} activa` : "sin plantilla"}`}
                      >
                        {active ? <Badge tone="accent">v{active.version}</Badge> : <Badge tone="warning">Sin plantilla</Badge>}
                        <span className="text-xs text-subtle">
                          {versions.length} {versions.length === 1 ? "versión" : "versiones"}
                        </span>
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
