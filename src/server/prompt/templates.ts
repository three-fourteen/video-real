import { and, asc, desc, eq, max } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/server/db/client";
import { promptTemplate } from "@/server/db/schema";
import { isModelKey } from "@/server/providers/registry";
import type { VideoMode } from "@/server/spec/types";
import { DEFAULT_TEMPLATES } from "./defaults";
import { unknownPlaceholders } from "./render";

export type TemplateRow = typeof promptTemplate.$inferSelect;

export const MODES = ["recorrido", "antes_despues", "todo_virtual"] as const satisfies readonly VideoMode[];

export const newVersionSchema = z.object({
  modelKey: z.string().refine(isModelKey, "Modelo desconocido"),
  mode: z.enum(MODES),
  template: z
    .string()
    .trim()
    .min(20, "La plantilla es demasiado corta.")
    .max(2000, "La plantilla es demasiado larga.")
    .superRefine((t, ctx) => {
      const bad = unknownPlaceholders(t);
      if (bad.length) ctx.addIssue({ code: "custom", message: `Variables desconocidas: ${bad.map((b) => `{{${b}}}`).join(", ")}` });
    }),
  negativePrompt: z.string().trim().max(500).default(""),
  notes: z.string().trim().max(500).nullish(),
  activate: z.boolean().default(true),
});
export type NewVersionInput = z.input<typeof newVersionSchema>;

/** Inserts v1 for every (model, mode) that has no template yet. Idempotent. */
export async function seedDefaultTemplates(db: Db): Promise<number> {
  const rows = Object.entries(DEFAULT_TEMPLATES).flatMap(([videoModel, modes]) =>
    MODES.map((mode) => ({
      videoModel,
      mode,
      version: 1,
      template: modes[mode].template,
      negativePrompt: modes[mode].negativePrompt ?? "",
      notes: modes[mode].notes,
      active: true,
    })),
  );
  const inserted = await db.insert(promptTemplate).values(rows).onConflictDoNothing().returning({ id: promptTemplate.id });
  return inserted.length;
}

export async function listTemplates(db: Db): Promise<TemplateRow[]> {
  return db.select().from(promptTemplate).orderBy(asc(promptTemplate.videoModel), asc(promptTemplate.mode), desc(promptTemplate.version));
}

export async function listVersions(db: Db, modelKey: string, mode: VideoMode): Promise<TemplateRow[]> {
  return db
    .select()
    .from(promptTemplate)
    .where(and(eq(promptTemplate.videoModel, modelKey), eq(promptTemplate.mode, mode)))
    .orderBy(desc(promptTemplate.version));
}

export async function getActiveTemplate(db: Db, modelKey: string, mode: VideoMode): Promise<TemplateRow | null> {
  const [row] = await db
    .select()
    .from(promptTemplate)
    .where(and(eq(promptTemplate.videoModel, modelKey), eq(promptTemplate.mode, mode), eq(promptTemplate.active, true)))
    .limit(1);
  return row ?? null;
}

export async function getTemplateVersion(db: Db, modelKey: string, mode: VideoMode, version: number): Promise<TemplateRow | null> {
  const [row] = await db
    .select()
    .from(promptTemplate)
    .where(and(eq(promptTemplate.videoModel, modelKey), eq(promptTemplate.mode, mode), eq(promptTemplate.version, version)));
  return row ?? null;
}

/** New versions are append-only: existing versions are never edited, so past jobs stay reproducible. */
export async function createTemplateVersion(db: Db, input: NewVersionInput): Promise<TemplateRow> {
  const v = newVersionSchema.parse(input);
  return db.transaction(async (tx) => {
    const [{ current }] = await tx
      .select({ current: max(promptTemplate.version) })
      .from(promptTemplate)
      .where(and(eq(promptTemplate.videoModel, v.modelKey), eq(promptTemplate.mode, v.mode)));
    if (v.activate) {
      await tx
        .update(promptTemplate)
        .set({ active: false })
        .where(and(eq(promptTemplate.videoModel, v.modelKey), eq(promptTemplate.mode, v.mode)));
    }
    const [row] = await tx
      .insert(promptTemplate)
      .values({
        videoModel: v.modelKey,
        mode: v.mode,
        version: (current ?? 0) + 1,
        template: v.template,
        negativePrompt: v.negativePrompt,
        notes: v.notes ?? null,
        active: v.activate,
      })
      .returning();
    return row;
  });
}

export async function activateTemplate(db: Db, id: string): Promise<TemplateRow | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(promptTemplate).where(eq(promptTemplate.id, id));
    if (!row) return null;
    await tx
      .update(promptTemplate)
      .set({ active: false })
      .where(and(eq(promptTemplate.videoModel, row.videoModel), eq(promptTemplate.mode, row.mode)));
    const [updated] = await tx.update(promptTemplate).set({ active: true }).where(eq(promptTemplate.id, id)).returning();
    return updated;
  });
}
