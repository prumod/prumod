/// <reference types="node" />
import { z } from "zod";
import { seedLocalDiscovery } from "../src/shared/modules/discovery/discovery.server.js";

// Writes the fictional discovery data (entidades, concursos, anúncios, lotes, recolhas) into the
// LOCAL development database, so the discovery pages show content. Only `bun run dev:db` runs it;
// it refuses a DATABASE_URL whose host is not db.localtest.me, 127.0.0.1 or localhost. Run it
// after the migrations; running it again refreshes the same rows:
//   DATABASE_URL=… bun run seed:dev
const { DATABASE_URL } = z.object({ DATABASE_URL: z.string().min(1) }).parse(process.env);

const written = await seedLocalDiscovery({ DATABASE_URL });

console.log(
  `The local database has ${written.concursos} fictional concursos, ${written.lotes} lotes and ${written.recolhas} recolhas.`,
);
