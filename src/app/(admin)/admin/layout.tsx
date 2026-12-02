import { Clapperboard, LogOut } from "lucide-react";
import { logout } from "@/app/login/actions";
import { requireAdmin } from "@/server/auth/admin";
import { AdminNav } from "./admin-nav";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();

  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr]">
      <aside className="flex flex-col border-b border-border bg-surface md:min-h-screen md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-4 py-4 md:px-5 md:py-5">
          <Clapperboard aria-hidden className="size-5 text-accent" />
          <span className="text-sm font-semibold tracking-tight">Estudio de vídeo</span>
          <form action={logout} className="ml-auto md:hidden">
            <button
              type="submit"
              aria-label="Cerrar sesión"
              className="rounded-md p-2 text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"
            >
              <LogOut aria-hidden className="size-4" />
            </button>
          </form>
        </div>
        <AdminNav />
        <form action={logout} className="mt-auto hidden px-3 pb-4 md:block">
          <button
            type="submit"
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"
          >
            <LogOut aria-hidden className="size-4" />
            Cerrar sesión
          </button>
        </form>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-10">{children}</main>
    </div>
  );
}
