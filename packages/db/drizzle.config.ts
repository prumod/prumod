import { defineConfig } from "drizzle-kit";
import "varlock/auto-load";

export default defineConfig({
  schema: [
    "./src/schema/auth.ts",
    "./src/schema/rateLimit.ts",
    "./src/schema/concursos.ts",
    "./src/schema/recolha.ts",
    "../../apps/web/src/shared/modules/*/infra/outgoing/drizzle/*Table.server.ts",
    "../../apps/web/src/pages/*/modules/*/infra/outgoing/drizzle/*Table.server.ts",
    "../../apps/collector/src/modules/*/infra/outgoing/drizzle/*Table.ts",
  ],
  out: "./migrations",
  dialect: "postgresql",
  schemaFilter: ["public"],
  dbCredentials: {
    url: process.env.DATABASE_URL || "",
  },
});
