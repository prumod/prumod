/// <reference types="node" />
import { z } from "zod";
import { seedLocalDiscovery } from "../src/shared/modules/discovery/discovery.server.js";

// Writes the fictional discovery data (entidades, concursos, anúncios, lotes, recolhas) so the
// discovery pages show content. `bun run dev:db` runs it on the LOCAL development database; the
// demo stage's deploy runs it with SEED_STAGE=demo on the demo database. It refuses any other
// DATABASE_URL before it connects, and a database that holds a real person or a concurso it did
// not write before it writes (seedLocalDiscovery.server.ts). Run it after the migrations; running
// it again refreshes the same rows:
//   DATABASE_URL=… bun run seed:dev
const environment = z
  .object({ DATABASE_URL: z.string().min(1), SEED_STAGE: z.string().optional() })
  .parse(process.env);

const written = await seedLocalDiscovery(environment);

console.log(
  `The database has ${written.concursos} fictional concursos, ${written.lotes} lotes and ${written.recolhas} recolhas.`,
);
