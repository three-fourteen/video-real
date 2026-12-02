"use server";

import Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/admin";
import { getAnalyzer } from "@/server/analysis";
import { AnalysisFailedError } from "@/server/analysis/claude";
import { analyzeCase } from "@/server/analysis/service";
import { getCase } from "@/server/cases/service";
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
