import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Clapperboard } from "lucide-react";
import { isAdmin } from "@/server/auth/admin";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await isAdmin()) redirect("/admin");
  const { next } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-lg border border-border bg-surface p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-2">
          <Clapperboard aria-hidden className="size-5 text-accent" />
          <h1 className="text-base font-semibold tracking-tight">Estudio de vídeo</h1>
        </div>
        <LoginForm next={typeof next === "string" ? next : "/admin"} />
      </div>
    </main>
  );
}
