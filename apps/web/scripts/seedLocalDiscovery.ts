/// <reference types="node" />
import { z } from "zod";
import { seedLocalDiscovery } from "../src/shared/modules/discovery/discovery.server.js";

const environment = z.object({ DATABASE_URL: z.string().min(1) }).parse(process.env);

const written = await seedLocalDiscovery(environment);

console.log(
  `The database has ${written.concursos} fictional concursos, ${written.lotes} lotes and ${written.recolhas} recolhas.`,
);
