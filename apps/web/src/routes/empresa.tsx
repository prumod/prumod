import { createFileRoute } from "@tanstack/react-router";
import { CompanyProfilePage } from "../pages/company/company.page.js";
import { publicPageHead } from "../seo.js";

export const Route = createFileRoute("/empresa")({
  head: () =>
    publicPageHead({
      title: "Prumod | Perfil da empresa",
      description: "Consulte e atualize o perfil da sua empresa no Prumod.",
      path: "/empresa",
    }),
  component: CompanyProfilePage,
});
