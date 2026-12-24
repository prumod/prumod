/// <reference types="node" />
import { createDb } from "@prumod/db";
import { z } from "zod";
import { parseCompanySeed, seedCompany } from "../src/shared/modules/company/company.server.js";

const { DATABASE_URL } = z.object({ DATABASE_URL: z.string().min(1) }).parse(process.env);

await seedCompany(createDb({ DATABASE_URL }), parseCompanySeed(process.env));

console.log("The installation has its company.");
