import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb } from "@prumod/db";
import { main } from "../../src/main";
import {
  DrizzleConcursoRepository,
  DrizzleRecolhaRepository,
  FixedClock,
  lisbonDate,
  recolhaState,
} from "../../src/modules/recolha/recolha";
import { idIncmOf } from "./anuncios";
import { ControlledDiarioDaRepublica } from "./controlledDiarioDaRepublica";
import { createDisposableDatabase, migrationsFolder } from "./disposableDatabase";
import type { DisposableDatabase } from "./disposableDatabase";

/**
 * The collector as the scheduled job runs it (main.ts), as cairn_collector on a disposable
 * database, reading a controlled Diário da República, on 2026-12-02 at 10:25 UTC.
 */
export class SystemWorld {
  readonly clock = new FixedClock(new Date("2026-12-02T10:25:00Z"));
  readonly log: string[] = [];
  private collectorMigrations = migrationsFolder;
  private readonly temporary: string[] = [];

  private constructor(
    readonly database: DisposableDatabase,
    readonly diarioDaRepublica: ControlledDiarioDaRepublica,
  ) {}

  static async start() {
    const database = await createDisposableDatabase();

    try {
      return new SystemWorld(database, await ControlledDiarioDaRepublica.start("2026-12-02"));
    } catch (error) {
      await database.close();
      throw error;
    }
  }

  /** The collector's checkout gains a migration that this database has not applied. */
  addMigrationTheDatabaseLacks() {
    const folder = mkdtempSync(join(tmpdir(), "prumod-migrations-"));

    this.temporary.push(folder);
    cpSync(migrationsFolder, folder, { recursive: true });
    mkdirSync(join(folder, "29991231000000_later_release"));
    writeFileSync(join(folder, "29991231000000_later_release", "migration.sql"), "SELECT 1;\n");
    this.collectorMigrations = folder;
  }

  async collect() {
    return main(
      {
        DATABASE_URL: this.database.urlAs("cairn_collector"),
        FEED_URL: this.diarioDaRepublica.feedUrl,
        FEED_RETRY_DELAY_MS: "0",
        MIGRATIONS_FOLDER: this.collectorMigrations,
      },
      { log: (line) => this.log.push(line), clock: this.clock },
    );
  }

  private get db() {
    return createDb({ DATABASE_URL: this.database.urlAs("cairn_collector") });
  }

  /** The replay of the «por ler» items, as `bun run replay` runs it. */
  async replay() {
    return main(
      {
        DATABASE_URL: this.database.urlAs("cairn_collector"),
        FEED_URL: this.diarioDaRepublica.feedUrl,
        FEED_RETRY_DELAY_MS: "0",
        MIGRATIONS_FOLDER: this.collectorMigrations,
      },
      { log: (line) => this.log.push(line), clock: this.clock },
      "replay",
    );
  }

  /**
   * An item an earlier recolha stored as «por ler» for `reason`, as the owner writes it: the date's
   * row and the item, with the link of the controlled Diário da República.
   */
  async leaveUnread(numero: string, reason: string, publicationDate: string) {
    const at = new Date(publicationDate + "T10:00:00Z");

    await this.database.admin.query(
      `INSERT INTO recolha (publication_date, last_outcome, last_run_at, empreitada_anuncios)
       VALUES ($1, 'ok', $2, 0) ON CONFLICT DO NOTHING`,
      [publicationDate, at],
    );
    await this.database.admin.query(
      `INSERT INTO recolha_item (fonte, identificacao, publication_date, link, status, attempts,
                                 last_error, first_seen_at, last_attempt_at)
       VALUES ('dr', $1, $2, $3, 'porLer', 1, $4, $5, $5)`,
      [idIncmOf(numero), publicationDate, this.diarioDaRepublica.linkOf(numero), reason, at],
    );
  }

  async porLerItems() {
    const { rows } = await this.database.admin.query<{ identificacao: string }>(
      "SELECT identificacao FROM recolha_item WHERE status = 'porLer'",
    );

    return rows;
  }

  async concursoWith(numero: string) {
    return new DrizzleConcursoRepository(this.db).findByAnuncio("dr", idIncmOf(numero));
  }

  async itemOf(numero: string) {
    return new DrizzleRecolhaRepository(this.db).findItem("dr", idIncmOf(numero));
  }

  async stateOf(date: string) {
    const recolha = await new DrizzleRecolhaRepository(this.db).find(date);

    return recolhaState(recolha, date, lisbonDate(this.clock.now()));
  }

  /** Every row of every table, as the owner reads it, and the tables' binary columns. */
  async everythingStored() {
    const { rows: tables } = await this.database.admin.query<{ name: string }>(
      `SELECT quote_ident(schemaname) || '.' || quote_ident(tablename) AS name
         FROM pg_tables WHERE schemaname IN ('public', 'drizzle')`,
    );

    const { rows: binary } = await this.database.admin.query<{ column: string }>(
      `SELECT table_name || '.' || column_name AS column FROM information_schema.columns
        WHERE table_schema = 'public' AND data_type IN ('bytea', 'oid')`,
    );

    const rows: unknown[] = [];

    for (const { name } of tables)
      rows.push(...(await this.database.admin.query(`SELECT * FROM ${name}`)).rows);

    return { rows: JSON.stringify(rows), binaryColumns: binary.map((each) => each.column) };
  }

  /** The feed cursor the collector keeps for the controlled feed. */
  async feedCursor() {
    const { rows } = await this.database.admin.query<{ etag: string | null }>(
      "SELECT etag FROM feed_cursor WHERE feed_url = $1",
      [this.diarioDaRepublica.feedUrl],
    );

    return rows[0];
  }

  async close() {
    for (const folder of this.temporary) rmSync(folder, { recursive: true, force: true });

    try {
      await this.diarioDaRepublica.close();
    } finally {
      await this.database.close();
    }
  }
}
