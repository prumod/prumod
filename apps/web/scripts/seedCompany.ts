/// <reference types="node" />
import { createDb } from "@prumod/db";
import { z } from "zod";
import { parseCompanySeed, seedCompany } from "../src/shared/modules/company/company.server.js";

// Creates the installation's company from the deploy configuration, unless it already has one
// (insert-only, so running it again changes nothing). Run it after the migrations:
//   DATABASE_URL=… COMPANY_NAME=… COMPANY_MORADA=… COMPANY_LOCATION_LABEL=… \
//   COMPANY_LATITUDE=… COMPANY_LONGITUDE=… bun run seed:company
// An empty or invalid value stops it before anything is written.
const { DATABASE_URL } = z.object({ DATABASE_URL: z.string().min(1) }).parse(process.env);

await seedCompany(createDb({ DATABASE_URL }), parseCompanySeed(process.env));

console.log("The installation has its company.");
