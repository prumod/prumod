import { createFileRoute } from "@tanstack/react-router";
import { CompanyProfilePage } from "../pages/company/company.page.js";

export const Route = createFileRoute("/empresa")({
  head: () => ({ meta: [{ title: "Prumod | Perfil da empresa" }] }),
  component: CompanyProfilePage,
});
