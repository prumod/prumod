import { createHash } from "node:crypto";
import { createDb } from "@prumod/db";
import { discoveryRowsOf } from "./discoverySeed.js";
import type { SeedIds } from "./discoverySeed.js";
import { insertDiscoveryRows } from "./insertDiscoveryRows.server.js";
import { localDiscoverySeed } from "./localDiscoverySeed.js";

/** The hosts of the local development database (`compose.dev.yaml`): only these may be seeded. */
const LOCAL_HOSTS = new Set(["db.localtest.me", "127.0.0.1", "localhost"]);

/** Throws unless the URL names the local development database. A cloud stage never passes. */
export function assertLocalDatabase(databaseUrl: string) {
  const host = URL.canParse(databaseUrl) ? new URL(databaseUrl).hostname : "";

  if (!LOCAL_HOSTS.has(host))
    throw new Error(
      `The local discovery data goes only into the local development database (host ${[...LOCAL_HOSTS].join(", ")}); DATABASE_URL names "${host}".`,
    );
}

/** A version 5 UUID from the key, so the same name gives the same id on every run. */
function uuidOf(key: string) {
  const bytes = createHash("sha1").update(`prumod-local-discovery:${key}`).digest().subarray(0, 16);

  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  const hex = bytes.toString("hex");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const ids: SeedIds = {
  concurso: (titulo) => uuidOf(`concurso:${titulo}`),
  lote: (titulo, numero) => uuidOf(`lote:${titulo}#${numero}`),
  anuncio: (titulo, numero) => uuidOf(`anuncio:${titulo}#${numero ?? ""}`),
  entidade: (designacao) => uuidOf(`entidade:${designacao}`),
};

/**
 * Writes the fictional discovery data (`localDiscoverySeed`) into the local development
 * database: entidades, concursos, anúncios, lotes and recolhas. Running it again refreshes the
 * same rows (their ids come from their names), so it never duplicates, and it touches no other
 * row. It refuses any database that is not local, before it connects.
 */
export async function seedLocalDiscovery(env: { DATABASE_URL: string }, now = new Date()) {
  assertLocalDatabase(env.DATABASE_URL);

  const rows = discoveryRowsOf(localDiscoverySeed(now), ids);

  await insertDiscoveryRows(createDb(env), rows);

  return {
    concursos: rows.concursos.length,
    lotes: rows.lotes.length,
    recolhas: rows.recolhas.length,
  };
}
