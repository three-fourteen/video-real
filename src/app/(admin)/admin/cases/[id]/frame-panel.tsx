"use client";

import Image from "next/image";
import { useState } from "react";
import { Crop as CropIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media";
import type { Crop } from "@/lib/crop";
import { CropEditor } from "./crop-editor";

export type FrameView = {
  kind: string;
  cropKey: string;
  cropW: number;
  cropH: number;
  originalKey: string;
  originalW: number;
  originalH: number;
  crop: Crop;
};

const ROLE_LABEL = { start: "Inicio", end: "Final" } as const;

export function FramePanel({ propertyId, role, frame }: { propertyId: string; role: "start" | "end"; frame: FrameView }) {
  const [editing, setEditing] = useState(false);
  const title = ROLE_LABEL[role];

  return (
    <article className="overflow-hidden rounded-lg border border-border bg-surface">
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h3 className="font-medium">{title}</h3>
        <Badge tone={frame.kind === "render" ? "accent" : "neutral"}>{frame.kind === "render" ? "Render" : "Foto"}</Badge>
        <span className="ml-auto text-xs text-subtle">
          {frame.cropW}×{frame.cropH}
        </span>
      </header>

      {editing ? (
        <CropEditor
          propertyId={propertyId}
          role={role}
          imageUrl={mediaUrl(frame.originalKey)}
          imgW={frame.originalW}
          imgH={frame.originalH}
          initial={frame.crop}
          label={title}
          onClose={() => setEditing(false)}
        />
      ) : (
        <>
          <div className="relative aspect-video bg-surface-muted">
            <Image
              src={mediaUrl(frame.cropKey)}
              alt={`Imagen de ${title.toLowerCase()} recortada a 16:9`}
              fill
              unoptimized
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="flex justify-end p-3">
            <button type="button" onClick={() => setEditing(true)} className={buttonClass("secondary", "sm")}>
              <CropIcon aria-hidden className="size-4" />
              Ajustar recorte
            </button>
          </div>
        </>
      )}
    </article>
  );
}
