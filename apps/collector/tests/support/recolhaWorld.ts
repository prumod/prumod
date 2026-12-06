import { randomUUID } from "node:crypto";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  CollectAnunciosUseCase,
  FixedClock,
  FixtureAnuncioSource,
  InMemoryConcursoRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  InMemoryWriteBatchesSpy,
  lisbonDate,
  recolhaState,
  runRecolha,
} from "../../src/modules/recolha/recolha";
import type { AnuncioRead, RecolhaState } from "../../src/modules/recolha/recolha";
import { idIncmOf } from "./anuncios";

/** The recolha with its in-memory adapters and a fixture feed, on 2026-12-02 at 10:25 UTC. */
export class RecolhaWorld {
  readonly clock = new FixedClock(new Date("2026-12-02T10:25:00Z"));
  readonly source = new FixtureAnuncioSource("2026-12-02");
  readonly concursos = new InMemoryConcursoRepositorySpy();
  readonly recolhas = new InMemoryRecolhaRepositorySpy();
  readonly log: string[] = [];
  readonly places = PlaceCatalogue.caop2025();

  private readonly useCase = new CollectAnunciosUseCase({
    source: this.source,
    concursos: this.concursos,
    recolhas: this.recolhas,
    batches: new InMemoryWriteBatchesSpy(),
    places: this.places,
    clock: this.clock,
    newId: randomUUID,
  });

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
