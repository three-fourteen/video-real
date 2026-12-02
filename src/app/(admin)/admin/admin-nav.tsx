"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FlaskConical, FolderOpen, LayoutDashboard, ScrollText, Settings } from "lucide-react";

const ITEMS = [
  { href: "/admin", label: "Inicio", icon: LayoutDashboard, exact: true },
  { href: "/admin/cases", label: "Casos", icon: FolderOpen },
  { href: "/admin/evals", label: "Evaluaciones", icon: FlaskConical },
  { href: "/admin/templates", label: "Plantillas", icon: ScrollText },
  { href: "/admin/settings", label: "Ajustes", icon: Settings },
] as const;

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Principal" className="overflow-x-auto px-2 pb-2 md:px-3">
      <ul className="flex gap-1 md:flex-col">
        {ITEMS.map((item) => {
          const active =
            "exact" in item ? pathname === item.href : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "bg-surface-muted font-medium text-foreground"
                    : "text-muted hover:bg-surface-muted hover:text-foreground"
                }`}
              >
                <Icon aria-hidden className="size-4" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
