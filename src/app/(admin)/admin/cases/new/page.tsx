import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { requireAdmin } from "@/server/auth/admin";
import { NewCaseForm } from "./new-case-form";

export const metadata: Metadata = { title: "Nuevo caso" };

export default async function NewCasePage() {
  await requireAdmin();
  return (
    <>
      <PageHeader
        title="Nuevo caso"
        description="Las imágenes se recortan automáticamente a 16:9; podrás ajustar el recorte después."
        back={{ href: "/admin/cases", label: "Casos" }}
      />
      <NewCaseForm />
    </>
  );
}
