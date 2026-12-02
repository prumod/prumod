/// <reference types="node" />
import { createDb } from "@prumod/db";
import { z } from "zod";
import { seedCompany } from "../src/server/modules/company/company.server.js";

// Creates the installation's company from the deploy configuration, unless it already has one
// (insert-only, so running it again changes nothing). Run it after the migrations:
//   DATABASE_URL=… COMPANY_NAME=… COMPANY_MORADA=… COMPANY_LOCATION_LABEL=… \
//   COMPANY_LATITUDE=… COMPANY_LONGITUDE=… bun run seed:company
const Configuration = z.object({
  DATABASE_URL: z.string().min(1),
  COMPANY_NAME: z.string().min(1),
  COMPANY_MORADA: z.string().min(1),
  COMPANY_LOCATION_LABEL: z.string().min(1),
  COMPANY_LATITUDE: z.coerce.number(),
  COMPANY_LONGITUDE: z.coerce.number(),
});

const configuration = Configuration.parse(process.env);

await seedCompany(createDb({ DATABASE_URL: configuration.DATABASE_URL }), {
  name: configuration.COMPANY_NAME,
  morada: configuration.COMPANY_MORADA,
  locationLabel: configuration.COMPANY_LOCATION_LABEL,
  latitude: configuration.COMPANY_LATITUDE,
  longitude: configuration.COMPANY_LONGITUDE,
});

console.log("The installation has its company.");
