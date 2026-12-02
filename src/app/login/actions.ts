"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireEnv } from "@/lib/env";
import { createLimiter } from "@/server/auth/rate-limit";
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  createSessionToken,
  passwordMatches,
} from "@/server/auth/session";

export type LoginState = { error: string | null };

const limiter = createLimiter({ max: 10, windowMs: 15 * 60 * 1000 });

/** Only allow redirects to local admin paths. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/admin") && !next.startsWith("//") ? next : "/admin";
}

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const h = await headers();
  const ip =
    h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

  if (!limiter.allow(ip)) {
    return { error: "Demasiados intentos. Espera unos minutos y vuelve a probar." };
  }

  const secret = requireEnv("SESSION_SECRET");
  const password = String(form.get("password") ?? "");
  if (!(await passwordMatches(password, requireEnv("ADMIN_PASSWORD"), secret))) {
    limiter.fail(ip);
    return { error: "Contraseña incorrecta." };
  }
  limiter.reset(ip);

  (await cookies()).set(SESSION_COOKIE, await createSessionToken(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: h.get("x-forwarded-proto") === "https",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
  redirect(safeNext(form.get("next")));
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
