import { createFileRoute, retainSearchParams, stripSearchParams } from "@tanstack/react-router";
import { z } from "zod";
import { AccessPage } from "../pages/access/access.page.js";
import { DiscoveryPage } from "../pages/discovery/discovery.page.js";
import { prototypeKeys, prototypeSearch } from "../pages/discovery/prototypeSearch.js";
import { defaultSearch, discoverySearchSchema } from "../shared/modules/discovery/discovery.js";

const searchSchema = discoverySearchSchema.extend({
  ...prototypeSearch,
  error: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  search: {
    middlewares: [retainSearchParams([...prototypeKeys]), stripSearchParams(defaultSearch)],
  },
  component: HomePage,
});

function HomePage() {
  return (
    <AccessPage>
      <DiscoveryPage />
    </AccessPage>
  );
}
