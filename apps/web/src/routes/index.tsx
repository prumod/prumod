import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { z } from "zod";
import { AccessPage } from "../pages/access/access.page.js";
import { DiscoveryPage } from "../pages/discovery/discovery.page.js";
import { defaultSearch, discoverySearchSchema } from "../shared/modules/discovery/discovery.js";
import { publicPageHead } from "../seo.js";

const searchSchema = discoverySearchSchema.extend({
  error: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  head: () =>
    publicPageHead({
      title: "Prumod | Descoberta de obras públicas",
      description: "Encontre e analise oportunidades de obras públicas em Portugal.",
      path: "/",
    }),
  validateSearch: searchSchema,
  search: { middlewares: [stripSearchParams(defaultSearch)] },
  component: HomePage,
});

function HomePage() {
  return (
    <AccessPage>
      <DiscoveryPage />
    </AccessPage>
  );
}
