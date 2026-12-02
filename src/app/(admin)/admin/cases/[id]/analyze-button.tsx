"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { analyzeCaseAction } from "./actions";

export function AnalyzeButton({ propertyId }: { propertyId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await analyzeCaseAction(propertyId);
            if (res.error) setError(res.error);
          })
        }
        className={buttonClass()}
      >
        {pending ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <Sparkles aria-hidden className="size-4" />}
        {pending ? "Analizando…" : "Analizar imágenes"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
