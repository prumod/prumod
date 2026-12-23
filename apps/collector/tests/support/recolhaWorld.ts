import { randomUUID } from "node:crypto";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  CollectAnunciosUseCase,
  FixedClock,
  FixtureAnuncioSource,
  InMemoryConcursoRepositorySpy,
  InMemoryCpvTableStateRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  Concurso,
  CpvTable,
  entidadeKey,
  InMemoryWriteBatchesSpy,
  lisbonDate,
  recolhaState,
  ReplayUnreadUseCase,
  runRecolha,
  runReplay,
} from "../../src/modules/recolha/recolha";
import type { AnuncioRead, ParsedAnuncio, RecolhaState } from "../../src/modules/recolha/recolha";
import { idIncmOf } from "./anuncios";

/** The recolha with its in-memory adapters and a fixture feed, on 2026-12-02 at 10:25 UTC. */
export class RecolhaWorld {
  readonly clock = new FixedClock(new Date("2026-12-02T10:25:00Z"));
  readonly source = new FixtureAnuncioSource("2026-12-02");
  readonly concursos = new InMemoryConcursoRepositorySpy();
  readonly recolhas = new InMemoryRecolhaRepositorySpy();
  readonly log: string[] = [];
  readonly places = PlaceCatalogue.caop2025();
  readonly cpvState = new InMemoryCpvTableStateRepositorySpy();
  private readonly batches = new InMemoryWriteBatchesSpy();
  private cpvTable = CpvTable.current();

  private get useCase() {
    return new CollectAnunciosUseCase({
      source: this.source,
      concursos: this.concursos,
      recolhas: this.recolhas,
      batches: this.batches,
      cpvState: this.cpvState,
      places: this.places,
      cpvTable: this.cpvTable,
      clock: this.clock,
      newId: randomUUID,
    });
  }

  /** The CPV table of the next run: the fixed table changed, as a release of the table does. */
  useCpvTable(table: CpvTable) {
    this.cpvTable = table;
  }

  /**
   * The concurso an earlier recolha stored from these anúncios, the first an original or an
   * alteração and each other joined in turn. The earlier run is not replayed: its result is put
   * in the repository, as the database holds it.
   */
  async holds(anuncios: readonly [ParsedAnuncio, ...ParsedAnuncio[]], collectedAt: Date) {
    const [first, ...others] = anuncios;

    const context = {
      places: this.places,
      cpvTable: this.cpvTable,
      collectedAt,
      newId: randomUUID,
    };

    const concurso = others.reduce(
      (joined, anuncio) => joined.applyAnuncio(anuncio, context).getOrThrow(),
      Concurso.fromFirstAnuncio(first, {
        ...context,
        entidade: {
          ...entidadeKey(first.entidade.designacao, first.entidade.nipcRaw),
          id: randomUUID(),
        },
      }).getOrThrow(),
    );

    const batch = this.batches.open();

    this.concursos.saveNew(concurso, batch);
    await batch.commit();

    return concurso;
  }

  /**
   * An item an earlier recolha stored as «por ler» for `reason`, with the anúncio the Diário would
   * give if it were read again.
   */
  leaveUnread(numero: string, reason: string, publicationDate: string, anuncio: ParsedAnuncio) {
    const identificacao = idIncmOf(numero);
    const at = new Date(publicationDate + "T10:00:00Z");
    const batch = this.batches.open();

    this.recolhas.recordRun({ publicationDate, lastOutcome: "ok", lastRunAt: at }, batch);
    this.recolhas.saveItem(
      {
        fonte: "dr",
        identificacao,
        publicationDate,
        link: `https://files.diariodarepublica.pt/cp_hora/fixture/${identificacao}.pdf`,
        status: "porLer",
        lastError: reason,
        firstSeenAt: at,
        lastAttemptAt: at,
      },
      batch,
    );
    this.source.publish(identificacao, { kind: "empreitada", anuncio });

    return batch.commit();
  }

  /** Stores one more empreitada of a date without counting it, as an interrupted replay leaves it. */
  async storeUncounted(numero: string, publicationDate: string) {
    const identificacao = idIncmOf(numero);
    const at = this.clock.now();
    const batch = this.batches.open();

    this.recolhas.saveItem(
      {
        fonte: "dr",
        identificacao,
        publicationDate,
        link: `https://files.diariodarepublica.pt/cp_hora/fixture/${identificacao}.pdf`,
        status: "empreitada",
        lastError: null,
        firstSeenAt: at,
        lastAttemptAt: at,
      },
      batch,
    );
    await batch.commit();
  }

  /** The replay of the «por ler» items, as the job runs it: the exit code. */
  async replay() {
    return runReplay(
      new ReplayUnreadUseCase({
        source: this.source,
        concursos: this.concursos,
        recolhas: this.recolhas,
        batches: this.batches,
        places: this.places,
        cpvTable: this.cpvTable,
        clock: this.clock,
        newId: randomUUID,
      }),
      (line) => this.log.push(line),
    );
  }

  publish(numero: string, read: AnuncioRead) {
    this.source.publish(idIncmOf(numero), read);
  }

  async collect() {
    return runRecolha(this.useCase, (line) => this.log.push(line));
  }

  async concursoWith(numero: string) {
    return this.concursos.findByAnuncio("dr", idIncmOf(numero));
  }

  async stateOf(date: string): Promise<RecolhaState> {
    return recolhaState(await this.recolhas.find(date), date, lisbonDate(this.clock.now()));
  }
}

const estados = {
  "correu com concursos": "correuComConcursos",
  "correu sem concursos": "correuSemConcursos",
  falhou: "falhou",
  "ainda não correu": "aindaNaoCorreu",
} as const satisfies Record<string, RecolhaState>;

/** The state a scenario names, as «correu com concursos». */
export function estadoNamed(text: string): RecolhaState {
  const found = Object.entries(estados).find(([name]) => name === text);

  if (found === undefined) throw new Error("Unknown recolha state: " + text);

  return found[1];
}
