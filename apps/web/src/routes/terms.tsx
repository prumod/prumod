import { createFileRoute } from "@tanstack/react-router";
import { TermsPage } from "../pages/terms/terms.page.js";
import { publicPageHead } from "../seo.js";

export const Route = createFileRoute("/terms")({
  head: () =>
    publicPageHead({
      title: "Prumod | Termos de utilização",
      description: "Consulte os termos de utilização do Prumod.",
      path: "/terms",
    }),
  component: TermsPage,
});
