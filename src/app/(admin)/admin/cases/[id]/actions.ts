"use server";

import Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/admin";
import { getAnalyzer } from "@/server/analysis";
import { AnalysisFailedError } from "@/server/analysis/claude";
import { analyzeCase, findAnalysis, parseStoredAnalysis } from "@/server/analysis/service";
import { CLAUDE_VISION_MODEL } from "@/server/analysis/claude";
import { getCase } from "@/server/cases/service";
import { resetCaseSpec, saveCaseSpec } from "@/server/cases/spec";
import { db } from "@/server/db/client";
import { storage } from "@/server/storage";

export async function analyzeCaseAction(propertyId: string): Promise<{ error: string | null }> {
  await requireAdmin();
  if (!z.uuid().safeParse(propertyId).success) return { error: "Caso no válido." };
  const analyzer = getAnalyzer();
  if (!analyzer) return { error: "Falta ANTHROPIC_API_KEY en .env.local." };
  const c = await getCase(db(), propertyId);
  if (!c) return { error: "Caso no encontrado." };

  try {
    await analyzeCase({ db: db(), storage: storage(), analyzer }, c);
  } catch (err) {
    if (err instanceof AnalysisFailedError) return { error: err.message };
    if (err instanceof Anthropic.AuthenticationError) return { error: "La clave de Anthropic no es válida." };
    if (err instanceof Anthropic.RateLimitError) return { error: "Límite de peticiones de Anthropic. Prueba en un minuto." };
    if (err instanceof Anthropic.APIError) return { error: `Error de la API de Anthropic (${err.status}).` };
    throw err;
  }
  revalidatePath(`/admin/cases/${propertyId}`);
  return { error: null };
}

export async function saveSpecAction(propertyId: string, input: unknown): Promise<{ error: string | null }> {
  await requireAdmin();
  if (!z.uuid().safeParse(propertyId).success) return { error: "Caso no válido." };
  const c = await getCase(db(), propertyId);
  if (!c) return { error: "Caso no encontrado." };
  const row = await findAnalysis(db(), c, getAnalyzer()?.model ?? CLAUDE_VISION_MODEL);
  try {
    await saveCaseSpec(db(), c, row ? parseStoredAnalysis(row) : null, input);
  } catch (err) {
    if (err instanceof z.ZodError) return { error: "Opciones no válidas." };
    throw err;
  }
  revalidatePath(`/admin/cases/${propertyId}`);
  return { error: null };
}

export async function resetSpecAction(propertyId: string): Promise<void> {
  await requireAdmin();
  if (!z.uuid().safeParse(propertyId).success) return;
  await resetCaseSpec(db(), propertyId);
  revalidatePath(`/admin/cases/${propertyId}`);
}
