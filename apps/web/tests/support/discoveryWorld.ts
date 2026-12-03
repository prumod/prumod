import { randomUUID } from "node:crypto";
import { concursoTable, entidadeAdjudicanteTable, loteTable } from "@prumod/db/schema/concursos";
import { recolhaTable } from "@prumod/db/schema/recolha";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import type { CategoriaId } from "@prumod/shared/categorias";
import type { RecolhaRun } from "@prumod/shared/recolha";
import {
  Alvara,
  Company,
  CompanyLocation,
  Radius,
} from "../../src/server/modules/company/company.js";
import {
  DiscoveryView,
  InMemoryLoteRepository,
  InMemoryRecolhaRepository,
  ListLotesUseCase,
} from "../../src/pages/discovery/discovery.js";
import type {
  CandidateLote,
  LoteList,
  LoteRepository,
  RecolhaRepository,
  RecolhaRow,
} from "../../src/pages/discovery/discovery.js";
import {
  DrizzleLoteRepository,
  DrizzleRecolhaRepository,
} from "../../src/pages/discovery/discovery.server.js";
import { createDisposableDatabase } from "./disposableDatabase.js";
import type { DisposableDatabase } from "./disposableDatabase.js";

// The mean Earth radius the listing measures on, in km.
const EARTH_RADIUS_KM = 6371.0088;

const places = PlaceCatalogue.caop2025();

/** Where a lote is: the names an anúncio prints, a distance from the company, or no known place. */
export type PlaceSeed =
  | { distrito: string; concelho: string; freguesia: string }
  | { kmFromCompany: number }
  | { unplaced: "variosLocais" | "localizacaoDesconhecida" };

export type LoteSeed = {
  concurso: string;
  numero: number;
  obra: string;
  place: PlaceSeed;
  /** Null is «Valor não indicado no anúncio». */
  valorCents: number | null;
  categoria: CategoriaId | null;
};

export type ConcursoSeed = {
  publicationDate: string;
  deadline: Date | null;
  intencaoCancelamento: boolean;
  lotesAlterados: boolean;
};

/** Where the lotes and the recolha rows live: the in-memory repositories, or the disposable database read as cairn_web. */
export interface LoteStore {
  /** Replaces what the store holds with these lotes and recolha rows. */
  save(lotes: readonly CandidateLote[], recolhas: readonly RecolhaRow[]): Promise<void>;
  repository(): LoteRepository;
  recolhaRepository(): RecolhaRepository;
  close(): Promise<void>;
}

export class InMemoryLoteStore implements LoteStore {
  private lotes: readonly CandidateLote[] = [];
  private recolhas: readonly RecolhaRow[] = [];

  async save(lotes: readonly CandidateLote[], recolhas: readonly RecolhaRow[]) {
    this.lotes = lotes;
    this.recolhas = recolhas;
  }

  repository() {
    return new InMemoryLoteRepository(this.lotes);
  }

  recolhaRepository() {
    return new InMemoryRecolhaRepository(this.recolhas);
  }

  async close() {}
}

export class DatabaseLoteStore implements LoteStore {
  private constructor(private readonly database: DisposableDatabase) {}

  static async create() {
    return new DatabaseLoteStore(await createDisposableDatabase());
  }

  async save(lotes: readonly CandidateLote[], recolhas: readonly RecolhaRow[]) {
    const { admin, db } = this.database;

    await admin.query(
      "DELETE FROM lote; DELETE FROM concurso; DELETE FROM entidade_adjudicante; DELETE FROM recolha_item; DELETE FROM recolha",
    );

    if (recolhas.length > 0)
      await db.insert(recolhaTable).values(
        recolhas.map((recolha) => ({
          publicationDate: recolha.publicationDate,
          lastOutcome: recolha.lastOutcome,
          lastRunAt: new Date(`${recolha.publicationDate}T10:00:00Z`),
          empreitadaAnuncios: recolha.empreitadaAnuncios,
        })),
      );

    if (lotes.length === 0) return;

    const [entidade] = await db
      .insert(entidadeAdjudicanteTable)
      .values({
        nipcFlag: true,
        designacao: "Município de teste",
        designacaoNormalizada: "municipio de teste",
      })
      .returning({ id: entidadeAdjudicanteTable.id });

    const concursos = new Map(lotes.map((lote) => [lote.concurso.id, lote.concurso]));

    await db.insert(concursoTable).values(
      [...concursos.values()].map((concurso) => ({
        id: concurso.id,
        entidadeId: entidade!.id,
        titulo: concurso.titulo,
        texto: "",
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline,
        alterado: false,
        intencaoCancelamento: concurso.intencaoCancelamento,
        lotesAlterados: concurso.lotesAlterados,
      })),
    );

    await db.insert(loteTable).values(
      lotes.map((lote) => ({
        id: lote.id,
        concursoId: lote.concurso.id,
        numero: lote.numero,
        obra: lote.obra,
        placeKind: lote.placeKind,
        placeId: lote.placeId,
        distritoCode: lote.distritoCode,
        localAnuncio: [],
        latitude: lote.latitude,
        longitude: lote.longitude,
        pointApproximate: lote.pointApproximate,
        valorCents: lote.valorCents,
        categoriaCpv: lote.categoriaCpv,
      })),
    );
  }

  repository() {
    return new DrizzleLoteRepository(createDb({ DATABASE_URL: this.database.urlAs("cairn_web") }));
  }

  recolhaRepository() {
    return new DrizzleRecolhaRepository(
      createDb({ DATABASE_URL: this.database.urlAs("cairn_web") }),
    );
  }

  async close() {
    await this.database.close();
  }
}

/** The installation's company in Leiria, which the scenarios' Background describes. */
export function companyInLeiria(radiusKm: number, name = "Prumod de teste") {
  return new Company(
    randomUUID(),
    name,
    "Rua de teste, 1",
    CompanyLocation.of("Leiria", 39.7436, -8.8071),
    Radius.of(radiusKm),
    Alvara.empty(),
  );
}

type Resolved = Pick<
  CandidateLote,
  "placeKind" | "placeId" | "distritoCode" | "latitude" | "longitude" | "pointApproximate"
>;

const todos = /^todos$/i;
const todas = /^todas$/i;

/** Places a lote like the collector does, from the names an anúncio prints. */
function resolve(place: PlaceSeed, company: Company): Resolved {
  if ("unplaced" in place)
    return {
      placeKind: place.unplaced,
      placeId: null,
      distritoCode: null,
      latitude: null,
      longitude: null,
      pointApproximate: false,
    };

  if ("kmFromCompany" in place) {
    // A lote due north of the company: a meridian arc is exactly distance / radius radians long.
    const degrees = ((place.kmFromCompany / EARTH_RADIUS_KM) * 180) / Math.PI;

    return {
      placeKind: "freguesia",
      placeId: "100934",
      distritoCode: "10",
      latitude: company.location.latitude + degrees,
      longitude: company.location.longitude,
      pointApproximate: false,
    };
  }

  if (todos.test(place.distrito))
    return {
      placeKind: "todoPais",
      placeId: "pais:todo",
      distritoCode: null,
      latitude: null,
      longitude: null,
      pointApproximate: false,
    };

  const distrito = places.findDistrito(place.distrito);

  if (distrito === undefined) throw new Error("Unknown distrito: " + place.distrito);

  if (todos.test(place.concelho))
    return {
      placeKind: "todoDistrito",
      placeId: `${distrito.id}:todo`,
      distritoCode: distrito.id,
      latitude: null,
      longitude: null,
      pointApproximate: false,
    };

  const concelho = places.findConcelho(distrito.id, place.concelho);
  const concelhoPoint = concelho && places.pointOf(concelho.id);

  if (concelho === undefined || concelhoPoint === undefined)
    throw new Error("Unknown concelho: " + place.concelho);

  if (todas.test(place.freguesia))
    return {
      placeKind: "todoConcelho",
      placeId: `${concelho.id}:todo`,
      distritoCode: distrito.id,
      latitude: concelhoPoint.latitude,
      longitude: concelhoPoint.longitude,
      pointApproximate: false,
    };

  const freguesia = places.findFreguesia(concelho.id, place.freguesia);
  const freguesiaPoint = freguesia && places.pointOf(freguesia.id);

  // A freguesia that the CAOP does not have, such as a união das freguesias, uses the concelho's point.
  if (freguesia === undefined || freguesiaPoint === undefined)
    return {
      placeKind: "freguesiaPorIdentificar",
      placeId: `${concelho.id}:porIdentificar`,
      distritoCode: distrito.id,
      latitude: concelhoPoint.latitude,
      longitude: concelhoPoint.longitude,
      pointApproximate: true,
    };

  return {
    placeKind: "freguesia",
    placeId: freguesia.id,
    distritoCode: distrito.id,
    latitude: freguesiaPoint.latitude,
    longitude: freguesiaPoint.longitude,
    pointApproximate: false,
  };
}

/** Lisbon wall time on 2026-12 and 2026-11 dates, which is UTC: no daylight saving in winter. */
export function winterInstant(day: number, month: number, hour: number, minute: number) {
  return new Date(Date.UTC(2026, month - 1, day, hour, minute));
}

/**
 * The discovery listing as the scenarios use it: the lotes and concursos the Given steps describe
 * are saved in the store, then ListLotesUseCase lists them, for the view's search, for the company
 * on 2026-12-02 at 10:00.
 */
export class DiscoveryWorld {
  now = winterInstant(2, 12, 10, 0);
  private readonly lotes: LoteSeed[] = [];
  private readonly concursos = new Map<string, ConcursoSeed>();
  private readonly recolhas = new Map<string, RecolhaRun>();

  /** What the person has chosen to see; the Given steps that name a filter or a sort change it. */
  view = DiscoveryView.initial();

  constructor(
    public company: Company,
    private readonly store: LoteStore,
  ) {}

  /** The recolha of a publication date, by its latest run. A date never set has no run. */
  recolha(publicationDate: string, run: RecolhaRun) {
    this.recolhas.set(publicationDate, run);
  }

  concurso(titulo: string): ConcursoSeed {
    const found = this.concursos.get(titulo) ?? {
      publicationDate: "2026-12-02",
      deadline: winterInstant(14, 12, 17, 0),
      intencaoCancelamento: false,
      lotesAlterados: false,
    };

    this.concursos.set(titulo, found);

    return found;
  }

  addLote(seed: Partial<LoteSeed> & Pick<LoteSeed, "concurso" | "place">) {
    this.concurso(seed.concurso);
    this.lotes.push({
      numero: 1,
      obra: seed.concurso,
      valorCents: 22_000_000,
      categoria: "1",
      ...seed,
    });
  }

  lote(concurso: string, numero: number) {
    const found = this.lotes.find((each) => each.concurso === concurso && each.numero === numero);

    if (found === undefined)
      throw new Error(`The scenario has no lote ${numero} of «${concurso}».`);

    return found;
  }

  async list(): Promise<LoteList> {
    const ids = new Map<string, string>();

    const candidates = this.lotes.map((seed): CandidateLote => {
      const concurso = this.concurso(seed.concurso);
      const concursoId = ids.get(seed.concurso) ?? randomUUID();

      ids.set(seed.concurso, concursoId);

      return {
        id: randomUUID(),
        numero: seed.numero,
        obra: seed.obra,
        ...resolve(seed.place, this.company),
        valorCents: seed.valorCents,
        categoriaCpv: seed.categoria,
        concurso: {
          id: concursoId,
          titulo: seed.concurso,
          publicationDate: concurso.publicationDate,
          deadline: concurso.deadline,
          intencaoCancelamento: concurso.intencaoCancelamento,
          lotesAlterados: concurso.lotesAlterados,
        },
      };
    });

    await this.store.save(
      candidates,
      [...this.recolhas].map(([publicationDate, run]) => ({ publicationDate, ...run })),
    );

    return new ListLotesUseCase({
      lotes: this.store.repository(),
      recolhas: this.store.recolhaRepository(),
      places,
    }).execute({ company: this.company, now: this.now }, this.view.search);
  }
}
