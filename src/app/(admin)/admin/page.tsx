import type { Metadata } from "next";
import Link from "next/link";
import { FlaskConical, FolderOpen } from "lucide-react";

export const metadata: Metadata = { title: "Inicio" };

const STEPS = [
  {
    href: "/admin/cases",
    icon: FolderOpen,
    title: "1. Prepara los casos",
    body: "Sube el render o la foto de cada propiedad, recórtala a 16:9 y revisa el análisis.",
  },
  {
    href: "/admin/evals",
    icon: FlaskConical,
    title: "2. Lanza una evaluación",
    body: "Genera el mismo caso con varios modelos, compártelo con los agentes y compara resultados.",
  },
] as const;

export default function AdminHome() {
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Evaluación de modelos</h1>
        <p className="text-sm text-muted">
          Compara modelos de vídeo con casos reales antes de elegir el predeterminado del estudio.
        </p>
      </header>

      <ul className="grid gap-4 sm:grid-cols-2">
        {STEPS.map(({ href, icon: Icon, title, body }) => (
          <li key={href}>
            <Link
              href={href}
              className="block h-full rounded-lg border border-border bg-surface p-5 transition-colors hover:border-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Icon aria-hidden className="mb-3 size-5 text-accent" />
              <h2 className="font-medium">{title}</h2>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
