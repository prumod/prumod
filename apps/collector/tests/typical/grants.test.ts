import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDisposableDatabase, migrationsFolder } from "../support/disposableDatabase";
import type { DisposableDatabase } from "../support/disposableDatabase";

// Typical test (design «Data model», Database roles): every table's grants to the three program
// roles, read from the migrated database, equal the design's list. A new table must be added to
// one of the lists below, and its migration must grant it explicitly.

const publicCollection = [
  "anuncio",
  "concurso",
  "entidade_adjudicante",
  "entidade_designacao",
  "lote",
  "recolha",
  "recolha_item",
];

const collectorOnly = ["cpv_table_state", "feed_cursor"];

const web = [
  "account",
  "assistant_preference",
  "assistant_run",
  "assistant_step",
  "assistant_usage",
  "company",
  "company_alvara",
  "context_item",
  "context_item_target",
  "conversation",
  "conversation_message",
  "lote_categoria_manual",
  "session",
  "user",
  "user_access",
  "verification",
];

// Written by the web app, deleted only through the CASCADE of its message.
const webWriteOnly = ["conversation_summary"];

// The assistant's first read-only path: the browser session and its user, the person's approved
// access to the company, and the ownership of the conversation. Only these columns, and no write.
const assistantReads = {
  conversation: ["company_id", "created_at", "id", "owner_user_id", "updated_at"],
  session: ["expiresAt", "id", "userId"],
  user: ["id"],
  user_access: ["company_id", "status", "user_id"],
};

const read = ["SELECT"];
const write = ["INSERT", "SELECT", "UPDATE"];
const readWrite = ["DELETE", "INSERT", "SELECT", "UPDATE"];

function grants(tables: readonly string[], privileges: readonly string[], schema = "public") {
  return tables.flatMap((table) =>
    privileges.map((privilege) => `${schema}.${table}: ${privilege}`),
  );
}

// A column grant reads as `schema.table.column: PRIVILEGE`, so it cannot match a table grant.
function columnGrants(columns: Record<string, readonly string[]>, schema = "public") {
  return Object.entries(columns).flatMap(([table, names]) =>
    names.map((column) => `${schema}.${table}.${column}: SELECT`),
  );
}

const expected = {
  cairn_web: [
    ...grants(publicCollection, read),
    ...grants(web, readWrite),
    ...grants(webWriteOnly, write),
  ].sort(),
  cairn_collector: [
    ...grants(publicCollection, write),
    ...grants(collectorOnly, write),
    ...grants(["__drizzle_migrations"], read, "drizzle"),
  ].sort(),
  // The daily backup dumps every table, and pg_dump reads each sequence's value too.
  cairn_backup: [
    ...grants([...publicCollection, ...collectorOnly, ...web, ...webWriteOnly], read),
    ...grants(["__drizzle_migrations", "__drizzle_migrations_id_seq"], read, "drizzle"),
  ].sort(),
  cairn_assistant: columnGrants(assistantReads).sort(),
} satisfies Record<string, string[]>;

let database: DisposableDatabase;

// The table grants and the column grants of one role, as `schema.table: PRIVILEGE` and
// `schema.table.column: PRIVILEGE`.
async function grantsOf(on: DisposableDatabase, role: string) {
  const { rows } = await on.admin.query<{ grant: string }>(
    `SELECT n.nspname || '.' || c.relname || ': ' || a.privilege_type AS grant
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN LATERAL aclexplode(c.relacl) a
       JOIN pg_roles r ON r.oid = a.grantee
      WHERE r.rolname = $1
     UNION ALL
     SELECT n.nspname || '.' || c.relname || '.' || att.attname || ': ' || a.privilege_type
       FROM pg_attribute att
       JOIN pg_class c ON c.oid = att.attrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN LATERAL aclexplode(att.attacl) a
       JOIN pg_roles r ON r.oid = a.grantee
      WHERE r.rolname = $1 AND att.attnum > 0 AND NOT att.attisdropped`,
    [role],
  );

  return rows.map((row) => row.grant).sort();
}

beforeAll(async () => {
  database = await createDisposableDatabase();
});

afterAll(async () => {
  await database?.close();
});

describe("database roles", () => {
  it("lists every public table in exactly one ownership list", async () => {
    const { rows } = await database.admin.query<{ table: string }>(
      "SELECT tablename AS table FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );

    expect(rows.map((row) => row.table)).toEqual(
      [...publicCollection, ...collectorOnly, ...web, ...webWriteOnly].sort(),
    );
  });

  it.each(Object.entries(expected))(
    "grants %s exactly the design's privileges",
    async (role, privileges) => {
      expect(await grantsOf(database, role)).toEqual(privileges);
    },
  );

  it("creates the program roles without a login of their own and without superuser rights", async () => {
    // The test database gave them a login; the attributes the migration sets are the rest. cairn_assistant
    // is NOINHERIT: it takes no privilege from a role it is made a member of.
    const { rows } = await database.admin.query(
      `SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolinherit
         FROM pg_roles WHERE rolname LIKE 'cairn\\_%' ORDER BY rolname`,
    );

    expect(rows).toEqual(
      ["cairn_assistant", "cairn_backup", "cairn_collector", "cairn_web"].map((rolname) => ({
        rolname,
        rolsuper: false,
        rolcreaterole: false,
        rolcreatedb: false,
        rolbypassrls: false,
        rolinherit: rolname !== "cairn_assistant",
      })),
    );
  });

  it("creates each program role with NOLOGIN, before any test gives it a login", async () => {
    // The roles are shared by every database of the cluster, and the test databases give them a
    // login. So run the migration's role statement again under fresh names and read those roles.
    const [createRoles] = readFileSync(
      join(migrationsFolder, "20261202170543_database_roles", "migration.sql"),
      "utf8",
    ).split("--> statement-breakpoint");

    const prefix = "t" + randomUUID().replaceAll("-", "").slice(0, 12) + "_";
    const roles = ["backup", "collector", "web"].map((role) => prefix + role);

    expect(createRoles).toContain("CREATE ROLE cairn_collector");
    await database.admin.query(createRoles!.replaceAll("cairn_", prefix));

    try {
      const { rows } = await database.admin.query(
        `SELECT rolname, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolreplication
           FROM pg_roles WHERE rolname = ANY($1) ORDER BY rolname`,
        [roles],
      );

      expect(rows).toEqual(
        roles.map((rolname) => ({
          rolname,
          rolcanlogin: false,
          rolsuper: false,
          rolcreaterole: false,
          rolcreatedb: false,
          rolbypassrls: false,
          rolreplication: false,
        })),
      );
    } finally {
      for (const role of roles) await database.admin.query(`DROP ROLE IF EXISTS ${role}`);
    }
  });

  it("grants PUBLIC nothing on any table, so no role reaches a table through it", async () => {
    const { rows } = await database.admin.query<{ grant: string }>(
      `SELECT n.nspname || '.' || c.relname || ': ' || a.privilege_type AS grant
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         CROSS JOIN LATERAL aclexplode(c.relacl) a
        WHERE a.grantee = 0 AND n.nspname IN ('public', 'drizzle') AND c.relkind IN ('r', 'v', 'm', 'p')`,
    );

    expect(rows).toEqual([]);
  });

  it("makes the program roles members of no role, so they inherit no other role's privileges", async () => {
    const { rows } = await database.admin.query<{ member: string; granted: string }>(
      `SELECT m.rolname AS member, r.rolname AS granted
         FROM pg_auth_members am
         JOIN pg_roles m ON m.oid = am.member
         JOIN pg_roles r ON r.oid = am.roleid
        WHERE m.rolname LIKE 'cairn\\_%'`,
    );

    expect(rows).toEqual([]);
  });

  it("refuses the collector role a person's session and the deletion of a lote", async () => {
    const client = await database.admin.connect();

    try {
      await client.query("SET ROLE cairn_collector");

      await expect(client.query('SELECT * FROM "session"')).rejects.toMatchObject({
        code: "42501",
      });
      await expect(client.query("DELETE FROM lote")).rejects.toMatchObject({ code: "42501" });
      await expect(client.query("SELECT count(*) FROM lote")).resolves.toBeDefined();
    } finally {
      await client.query("RESET ROLE");
      client.release();
    }
  });
});

// The deploy applies the migrations with Alchemy's Neon.Project, which journals in
// public.__alchemy_migrations and creates that table before it applies any migration.
describe("database roles on a database the deploy migrates", () => {
  let deployed: DisposableDatabase;

  beforeAll(async () => {
    deployed = await createDisposableDatabase(undefined, {
      prepare: async (admin) => {
        await admin.query(`CREATE TABLE public.__alchemy_migrations (
          id SERIAL PRIMARY KEY,
          hash text NOT NULL,
          created_at bigint,
          name text,
          applied_at timestamp with time zone DEFAULT now()
        )`);
      },
    });
  });

  afterAll(async () => {
    await deployed?.close();
  });

  it("lets the collector and the backup read the deploy's migration journal, and no other role", async () => {
    expect(await grantsOf(deployed, "cairn_collector")).toEqual(
      [...expected.cairn_collector, "public.__alchemy_migrations: SELECT"].sort(),
    );
    expect(await grantsOf(deployed, "cairn_web")).toEqual(expected.cairn_web);
    expect(await grantsOf(deployed, "cairn_backup")).toEqual(
      [
        ...expected.cairn_backup,
        ...grants(["__alchemy_migrations", "__alchemy_migrations_id_seq"], read),
      ].sort(),
    );
    expect(await grantsOf(deployed, "cairn_assistant")).toEqual(expected.cairn_assistant);
  });
});
