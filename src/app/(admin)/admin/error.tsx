"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-6">
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" />
        <div className="space-y-3">
          <div>
            <h2 className="font-medium">Algo ha fallado al cargar esta página</h2>
            <p className="mt-1 text-sm text-muted">{error.message || "Error desconocido"}</p>
          </div>
          <button type="button" onClick={reset} className={buttonClass("secondary", "sm")}>
            <RotateCcw aria-hidden className="size-4" />
            Reintentar
          </button>
        </div>
      </div>
    </div>
  );
}
