import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { z } from "zod";
import { AccessPage } from "../pages/access/access.page.js";
import { DiscoveryPage, DiscoveryPlaceholder } from "../pages/discovery/discovery.page.js";
import { defaultSearch, discoverySearchSchema } from "../shared/modules/discovery/discovery.js";

// The discovery's filters and sort live in the URL. Sign-in sends a failure back as `?error`.
const searchSchema = discoverySearchSchema.extend({
  error: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  search: { middlewares: [stripSearchParams(defaultSearch)] },
  component: HomePage,
});

function HomePage() {
  return (
    <AccessPage placeholder={<DiscoveryPlaceholder />}>
      <DiscoveryPage />
    </AccessPage>
  );
}
