import { createHash } from "node:crypto";
import { createDb, type Database } from "@prumod/db";
import { sql } from "drizzle-orm";
import { discoveryRowsOf } from "./discoverySeed.js";
import type { DiscoveryRows, SeedIds } from "./discoverySeed.js";
import { insertDiscoveryRows } from "./insertDiscoveryRows.server.js";
import { localDiscoverySeed } from "./localDiscoverySeed.js";

/** The hosts of the local development database (`compose.dev.yaml`). */
const LOCAL_HOSTS = new Set(["db.localtest.me", "127.0.0.1", "localhost"]);

/**
 * The demo stage's database name, which only its deploy gives a Neon project
 * (`fictionalDatabaseName` in packages/infra/src/deployment.ts). Testing and production keep Neon's
 * default database, so their URLs never name it.
 */
const DEMO_DATABASE = "prumod_demo";

/** The guests' reserved domain (packages/auth guestSignIn.ts): no real person's e-mail ends in it. */
const GUEST_DOMAIN = "@prumod.invalid";

/** Where the fictional data goes: the local development database, or the demo stage's. */
export type SeedTarget = "local" | "demo";

/**
 * The target that DATABASE_URL names, or an error before anything connects. A local host is the
 * local development database. Any other database is accepted only when its name is exactly the demo
 * stage's, which the deploy decides from the stage name, and then `seedDiscoveryInto` still reads
 * the database before it writes.
 */
export function seedTargetOf(env: { DATABASE_URL: string }): SeedTarget {
  const url = URL.canParse(env.DATABASE_URL) ? new URL(env.DATABASE_URL) : undefined;
  const host = url?.hostname ?? "";

  if (LOCAL_HOSTS.has(host)) return "local";

  if (url?.pathname === "/" + DEMO_DATABASE) return "demo";

  throw new Error(
    `The fictional discovery data goes only into the local development database (host ${[...LOCAL_HOSTS].join(", ")}) or the demo stage's database ("${DEMO_DATABASE}"); DATABASE_URL names host "${host}".`,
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
 * Refuses a database that holds anything but fictional data: a person whose e-mail is not a
 * guest's, or a concurso the seed did not write. Testing and production hold collected concursos,
 * and production real people; the demo database holds only the seed's concursos and the read-only
 * guest.
 */
async function assertOnlyFictionalData(db: Database, rows: DiscoveryRows) {
  const seeded = sql.join(
    rows.concursos.map((concurso) => sql`${concurso.id}`),
    sql`, `,
  );

  const { rows: found } = await db.execute<{ people: string; concursos: string }>(sql`
    SELECT
      (SELECT count(*) FROM "user" WHERE lower(email) NOT LIKE ${"%" + GUEST_DOMAIN})::text AS people,
      (SELECT count(*) FROM concurso WHERE id::text NOT IN (${seeded}))::text AS concursos`);

  const people = Number(found[0]?.people);
  const concursos = Number(found[0]?.concursos);

  if (people !== 0 || concursos !== 0)
    throw new Error(
      `The fictional discovery data goes only into a database that holds nothing real; this one has ${people} people who are not guests and ${concursos} concursos the seed did not write. Nothing was written.`,
    );
}

/**
 * Writes the fictional discovery data (`localDiscoverySeed`) into `db`: entidades, concursos,
 * anúncios, lotes and recolhas. Running it again refreshes the same rows (their ids come from
 * their names, and the deadlines count from `now`), so it never duplicates, and it touches no other
 * row. For the demo target, it first refuses a database with real data.
 */
export async function seedDiscoveryInto(db: Database, target: SeedTarget, now = new Date()) {
  const rows = discoveryRowsOf(localDiscoverySeed(now), ids);

  if (target === "demo") await assertOnlyFictionalData(db, rows);

  await insertDiscoveryRows(db, rows);

  return {
    concursos: rows.concursos.length,
    lotes: rows.lotes.length,
    recolhas: rows.recolhas.length,
  };
}

/**
 * Writes the fictional discovery data into the database that DATABASE_URL names: the local
 * development one, or the demo stage's (`seedTargetOf`). It refuses any other database before it
 * connects, and a database with real data before it writes.
 */
export async function seedLocalDiscovery(env: { DATABASE_URL: string }, now = new Date()) {
  const target = seedTargetOf(env);

  return seedDiscoveryInto(createDb({ DATABASE_URL: env.DATABASE_URL }), target, now);
}
