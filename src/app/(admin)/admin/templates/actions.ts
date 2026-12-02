"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/admin";
import { db } from "@/server/db/client";
import { activateTemplate, createTemplateVersion, newVersionSchema } from "@/server/prompt/templates";

export async function createVersionAction(input: unknown): Promise<{ error: string | null; version?: number }> {
  await requireAdmin();
  const parsed = newVersionSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  const row = await createTemplateVersion(db(), parsed.data);
  revalidatePath("/admin/templates", "layout");
  revalidatePath("/admin/cases", "layout");
  return { error: null, version: row.version };
}

export async function activateVersionAction(id: string): Promise<void> {
  await requireAdmin();
  if (!z.uuid().safeParse(id).success) return;
  await activateTemplate(db(), id);
  revalidatePath("/admin/templates", "layout");
  revalidatePath("/admin/cases", "layout");
}
