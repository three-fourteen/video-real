"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/admin";
import { ImageRejectedError, inspectImage } from "@/server/assets/ingest";
import { createCase, recropFrame } from "@/server/cases/service";
import { db } from "@/server/db/client";
import { storage } from "@/server/storage";

export type NewCaseState = {
  errors: Partial<Record<"title" | "start" | "end" | "form", string>>;
};

const kind = z.enum(["photo", "render"]);

async function readImage(value: FormDataEntryValue | null): Promise<{ file: Buffer; name: string } | null> {
  if (!(value instanceof File) || value.size === 0) return null;
  return { file: Buffer.from(await value.arrayBuffer()), name: value.name };
}

export async function createCaseAction(_prev: NewCaseState, form: FormData): Promise<NewCaseState> {
  await requireAdmin();
  const errors: NewCaseState["errors"] = {};

  const title = String(form.get("title") ?? "").trim();
  if (!title) errors.title = "Pon un nombre al caso.";
  else if (title.length > 120) errors.title = "Máximo 120 caracteres.";
  const address = String(form.get("address") ?? "").trim() || null;

  const start = await readImage(form.get("startFile"));
  const end = await readImage(form.get("endFile"));
  const startKind = kind.safeParse(form.get("startKind"));
  const endKind = kind.safeParse(form.get("endKind"));

  if (!start) errors.start = "Sube la imagen de inicio.";
  for (const [field, img] of [["start", start], ["end", end]] as const) {
    if (!img || errors[field]) continue;
    try {
      await inspectImage(img.file);
    } catch (err) {
      if (err instanceof ImageRejectedError) errors[field] = err.message;
      else throw err;
    }
  }
  if (!startKind.success || (end && !endKind.success)) errors.form = "Indica si cada imagen es foto o render.";
  if (Object.keys(errors).length > 0) return { errors };

  const created = await createCase(
    { db: db(), storage: storage() },
    {
      title,
      address,
      start: { file: start!.file, name: start!.name, kind: startKind.data! },
      end: end ? { file: end.file, name: end.name, kind: endKind.data! } : null,
    },
  );
  redirect(`/admin/cases/${created.id}`);
}

const cropSchema = z.object({
  propertyId: z.uuid(),
  role: z.enum(["start", "end"]),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().positive(),
});

export async function saveCropAction(input: z.input<typeof cropSchema>): Promise<{ error: string | null }> {
  await requireAdmin();
  const parsed = cropSchema.safeParse(input);
  if (!parsed.success) return { error: "Recorte no válido." };
  const { propertyId, role, ...crop } = parsed.data;
  try {
    await recropFrame({ db: db(), storage: storage() }, propertyId, role, crop);
    return { error: null };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "No se ha podido guardar el recorte." };
  }
}
