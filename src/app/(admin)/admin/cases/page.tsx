import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { FolderOpen, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate, mediaUrl } from "@/lib/media";
import { requireAdmin } from "@/server/auth/admin";
import { listCases } from "@/server/cases/service";
import { db } from "@/server/db/client";

export const metadata: Metadata = { title: "Casos" };

export default async function CasesPage() {
  await requireAdmin();
  const cases = await listCases(db());

  return (
    <>
      <PageHeader
        title="Casos"
        description="Cada caso es una propiedad con su imagen de inicio y, opcionalmente, la de final."
        actions={
          cases.length > 0 && (
            <Link href="/admin/cases/new" className={buttonClass()}>
              <Plus aria-hidden className="size-4" />
              Nuevo caso
            </Link>
          )
        }
      />

      {cases.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-surface px-6 py-14 text-center">
          <FolderOpen aria-hidden className="mx-auto size-8 text-subtle" />
          <h2 className="mt-3 font-medium">Todavía no hay casos</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            Sube la foto actual de una estancia y, si la tienes, el render de cómo quedaría.
          </p>
          <Link href="/admin/cases/new" className={`${buttonClass()} mt-5`}>
            <Plus aria-hidden className="size-4" />
            Crear el primer caso
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cases.map((c) => (
            <li key={c.id}>
              <Link
                href={`/admin/cases/${c.id}`}
                className="group block overflow-hidden rounded-lg border border-border bg-surface transition-colors hover:border-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <div className="relative aspect-video bg-surface-muted">
                  {c.start && (
                    <Image
                      src={mediaUrl(c.start.crop.storagePath)}
                      alt=""
                      fill
                      unoptimized
                      sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                      className="object-cover"
                    />
                  )}
                  {c.end && (
                    <div className="absolute bottom-2 right-2 w-1/3 overflow-hidden rounded border-2 border-surface shadow">
                      <div className="relative aspect-video">
                        <Image src={mediaUrl(c.end.crop.storagePath)} alt="" fill unoptimized sizes="15vw" className="object-cover" />
                      </div>
                    </div>
                  )}
                </div>
                <div className="space-y-2 p-4">
                  <h2 className="truncate font-medium group-hover:text-accent">{c.title}</h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge>{c.end ? "Inicio + final" : "Solo inicio"}</Badge>
                    {(c.start?.crop.kind === "render" || c.end?.crop.kind === "render") && (
                      <Badge tone="accent">Render</Badge>
                    )}
                    <span className="ml-auto text-xs text-subtle">{formatDate(c.createdAt)}</span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
