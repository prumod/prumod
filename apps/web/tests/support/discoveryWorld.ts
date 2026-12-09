import { randomUUID } from "node:crypto";
import {
  anuncioTable,
  concursoTable,
  entidadeAdjudicanteTable,
  loteTable,
} from "@prumod/db/schema/concursos";
import { recolhaTable } from "@prumod/db/schema/recolha";
import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import type { CategoriaId } from "@prumod/shared/categorias";
import type { Step } from "../../src/shared/actions/actions.js";
import type { RecolhaRun } from "@prumod/shared/recolha";
import {
  Alvara,
  Company,
  CompanyLocation,
  SearchRadius,
} from "../../src/shared/modules/company/company.js";
import {
  ChangeViewUseCase,
  DiscoveryView,
  GetComparisonUseCase,
  GetConcursoUseCase,
  InMemoryLoteCategoriaRepositorySpy,
  InMemoryLoteRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  SetLoteCategoriaUseCase,
  setLoteCategoriaRefusalStep,
} from "../../src/shared/modules/discovery/discovery.js";
import type {
  AnuncioRecord,
  ConcursoOutcome,
  ConcursoReadModel,
  LoteCategoriaRepository,
  LoteList,
  LoteRepository,
  PublicLoteReadModel,
  RecolhaRepository,
  RecolhaReadModel,
  SetLoteCategoriaInputDto,
} from "../../src/shared/modules/discovery/discovery.js";
import {
  DrizzleLoteCategoriaRepository,
  DrizzleLoteRepository,
  DrizzleRecolhaRepository,
} from "../../src/shared/modules/discovery/discovery.server.js";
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
  /** Null is «Prazo de execução não indicado no anúncio». */
  prazoExecucaoDias: number | null;
  categoria: CategoriaId | null;
};

/** One anúncio of a concurso as the Given table names it. */
export type AnuncioSeed = {
  /** True when this anúncio alters the concurso's original one: an alteração. */
  altera: boolean;
  numero: string | null;
  publicationDate: string;
  link: string | null;
  motivo: string | null;
  /** The alteração's «descrição das alterações», when it has one. */
  descricaoAlteracoes?: string | null;
};

export type ConcursoSeed = {
  entidade: string;
  plataforma: string | null;
  /** The current anúncio's text, without section 28. */
  texto?: string;
  publicationDate: string;
  deadline: Date | null;
  intencaoCancelamento: boolean;
  lotesAlterados: boolean;
  anuncios: AnuncioSeed[];
};

/** The person who acts in the scenarios: the manual categoria records who set it. */
export const ANA = { kind: "person", userId: "ana-user" } as const;

/** Where the lotes and the recolha rows live: the in-memory repositories, or the disposable database read as cairn_web. */
export interface LoteStore {
  /**
   * Replaces what the store holds with these lotes, concursos and recolha rows. The companies'
   * manual categorias go with the lotes they were set on.
   */
  save(
    lotes: readonly PublicLoteReadModel[],
    concursos: readonly ConcursoReadModel[],
    recolhas: readonly RecolhaReadModel[],
  ): Promise<void>;
  /** Makes the store know this company and Ana, as a row each, before the company writes. */
  ensureCompany(company: Company): Promise<void>;
  /** What the collector's recompute does: the lote's CPV categoria changes; no company's choice does. */
  updateCategoriaCpv(loteId: string, categoria: CategoriaId | null): Promise<void>;
  repository(): LoteRepository;
  categoriaRepository(): LoteCategoriaRepository;
  recolhaRepository(): RecolhaRepository;
  close(): Promise<void>;
}

export class MemoryLoteStore implements LoteStore {
  private lotes: readonly PublicLoteReadModel[] = [];
  private concursos: readonly ConcursoReadModel[] = [];
  private recolhas: readonly RecolhaReadModel[] = [];
  private categorias = new InMemoryLoteCategoriaRepositorySpy();

  async save(
    lotes: readonly PublicLoteReadModel[],
    concursos: readonly ConcursoReadModel[],
    recolhas: readonly RecolhaReadModel[],
  ) {
    this.lotes = lotes;
    this.concursos = concursos;
    this.recolhas = recolhas;
    this.categorias = new InMemoryLoteCategoriaRepositorySpy();
  }

  async ensureCompany() {}

  async updateCategoriaCpv(loteId: string, categoria: CategoriaId | null) {
    this.lotes = this.lotes.map((lote) =>
      lote.id === loteId ? { ...lote, categoriaCpv: categoria } : lote,
    );
  }

  repository() {
    return new InMemoryLoteRepositorySpy(this.lotes, this.concursos, this.categorias);
  }

  categoriaRepository() {
    return this.categorias;
  }

  recolhaRepository() {
    return new InMemoryRecolhaRepositorySpy(this.recolhas);
  }

  async close() {}
}

/** The anúncio ids, so an alteração can name the original it alters. */
function withAnuncioIds(concurso: ConcursoReadModel) {
  return concurso.anuncios.map((anuncio) => ({ anuncio, id: randomUUID() }));
}

export class DatabaseLoteStore implements LoteStore {
  private constructor(private readonly database: DisposableDatabase) {}

  static async create() {
    return new DatabaseLoteStore(await createDisposableDatabase());
  }

  async save(
    lotes: readonly PublicLoteReadModel[],
    concursos: readonly ConcursoReadModel[],
    recolhas: readonly RecolhaReadModel[],
  ) {
    const { admin, db } = this.database;

    await admin.query(
      "DELETE FROM lote_categoria_manual; DELETE FROM lote; DELETE FROM anuncio; DELETE FROM concurso; DELETE FROM entidade_adjudicante; DELETE FROM recolha_item; DELETE FROM recolha",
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

    if (concursos.length === 0) return;

    const entidadeOf = new Map<string, string>();

    for (const lote of lotes) {
      entidadeOf.set(lote.concurso.entidadeDesignacao, lote.concurso.entidadeId);
    }

    for (const concurso of concursos) {
      if (!entidadeOf.has(concurso.entidade)) {
        entidadeOf.set(concurso.entidade, randomUUID());
      }
    }

    await db.insert(entidadeAdjudicanteTable).values(
      [...entidadeOf].map(([designacao, id]) => ({
        id,
        nipcFlag: true,
        designacao,
        designacaoNormalizada: designacao.toLowerCase(),
      })),
    );

    await db.insert(concursoTable).values(
      concursos.map((concurso) => ({
        id: concurso.id,
        entidadeId: entidadeOf.get(concurso.entidade)!,
        titulo: concurso.titulo,
        plataforma: concurso.plataforma,
        texto: concurso.texto,
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline,
        alterado: concurso.alterado,
        intencaoCancelamento: concurso.intencaoCancelamento,
        lotesAlterados: concurso.lotesAlterados,
      })),
    );

    // The original anúncios first, then the alterações that name them.
    const anuncios = concursos.flatMap((concurso) =>
      withAnuncioIds(concurso).map(({ anuncio, id }, index, all) => ({
        id,
        concursoId: concurso.id,
        anuncio,
        index,
        isLast: index === all.length - 1,
        origin: all.find((each) => !each.anuncio.altera)?.id ?? null,
      })),
    );

    const origins = anuncios.filter((each) => !each.anuncio.altera);
    const alterations = anuncios.filter((each) => each.anuncio.altera);

    const insertAnuncios = (rows: typeof anuncios) => {
      if (rows.length === 0) return Promise.resolve();

      return db.insert(anuncioTable).values(
        rows.map((row) => {
          if (row.anuncio.altera && row.origin === null)
            throw new Error("An alteração needs an original anúncio in the scenario.");

          return {
            id: row.id,
            concursoId: row.concursoId,
            fonte: "dr",
            identificacao: row.id,
            numero: row.anuncio.numero,
            publicationDate: row.anuncio.publicationDate,
            link: row.anuncio.link,
            altersAnuncioId: row.anuncio.altera ? row.origin : null,
            motivo: row.anuncio.altera ? row.anuncio.motivo : null,
            isCurrent: row.isLast,
          };
        }),
      );
    };

    await insertAnuncios(origins);
    await insertAnuncios(alterations);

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
        prazoExecucaoDias: lote.prazoExecucaoDias,
        categoriaCpv: lote.categoriaCpv,
      })),
    );
  }

  async ensureCompany(company: Company) {
    const { admin } = this.database;

    await admin.query(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES ($1, 'Ana', 'ana@exemplo.test', true) ON CONFLICT (id) DO NOTHING`,
      [ANA.userId],
    );

    await admin.query(
      `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
      [
        company.id,
        company.name,
        company.morada,
        company.location.value,
        company.location.latitude,
        company.location.longitude,
        company.radius,
      ],
    );
  }

  async updateCategoriaCpv(loteId: string, categoria: CategoriaId | null) {
    await this.database.admin.query("UPDATE lote SET categoria_cpv = $2 WHERE id = $1", [
      loteId,
      categoria,
    ]);
  }

  repository() {
    return new DrizzleLoteRepository(createDb({ DATABASE_URL: this.database.urlAs("cairn_web") }));
  }

  categoriaRepository() {
    return new DrizzleLoteCategoriaRepository(
      createDb({ DATABASE_URL: this.database.urlAs("cairn_web") }),
    );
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
    CompanyLocation.make({ label: "Leiria", latitude: 39.7436, longitude: -8.8071 }),
    SearchRadius.make(radiusKm),
    Alvara.empty(),
  );
}

type Resolved = Pick<
  PublicLoteReadModel,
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

const ORDINARY_CONCURSO: ConcursoSeed = {
  entidade: "Município de teste",
  plataforma: null,
  publicationDate: "2026-12-02",
  deadline: winterInstant(14, 12, 17, 0),
  intencaoCancelamento: false,
  lotesAlterados: false,
  anuncios: [],
};

/**
 * The discovery as the scenarios use it: the lotes and concursos the Given steps describe are
 * saved in the store, then the listing or the consulta reads them, for the view and the company
 * on 2026-12-02 at 10:00.
 */
export class DiscoveryWorld {
  now = winterInstant(2, 12, 10, 0);
  private readonly lotes: LoteSeed[] = [];
  private readonly concursos = new Map<string, ConcursoSeed>();
  private readonly recolhas = new Map<string, RecolhaRun>();
  private readonly ids = new Map<string, string>();
  private readonly loteIds = new Map<string, string>();
  private readonly anuncioIds = new Map<string, string>();
  private readonly entidadeIds = new Map<string, string>();
  /** What the store holds now: the world saves again only when a Given changed it. */
  private saved: string | undefined;

  /** What the person has chosen to see; the Given steps that name a filter or a sort change it. */
  view = DiscoveryView.initial();

  constructor(
    public company: Company,
    private readonly store: LoteStore,
  ) {}

  setAlvara(alvara: Alvara) {
    this.company = new Company(
      this.company.id,
      this.company.name,
      this.company.morada,
      this.company.location,
      this.company.radius,
      alvara,
    );
  }

  entidadeIdOf(designacao: string) {
    const found = this.entidadeIds.get(designacao) ?? randomUUID();

    this.entidadeIds.set(designacao, found);

    return found;
  }

  /** The recolha of a publication date, by its latest run. A date never set has no run. */
  recolha(publicationDate: string, run: RecolhaRun) {
    this.recolhas.set(publicationDate, run);
  }

  concurso(titulo: string): ConcursoSeed {
    const found = this.concursos.get(titulo) ?? { ...ORDINARY_CONCURSO, anuncios: [] };

    this.concursos.set(titulo, found);

    return found;
  }

  addLote(seed: Partial<LoteSeed> & Pick<LoteSeed, "concurso" | "place">) {
    this.concurso(seed.concurso);
    this.lotes.push({
      numero: 1,
      obra: seed.concurso,
      valorCents: 22_000_000,
      prazoExecucaoDias: null,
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

  /** A concurso without lotes has one implicit lote, numbered 1 (design «Concurso and its lotes»). */
  ensureLote(concurso: string, place: PlaceSeed) {
    if (!this.lotes.some((each) => each.concurso === concurso))
      this.addLote({ concurso, numero: 1, place });
  }

  idOf(titulo: string) {
    const found = this.ids.get(titulo) ?? randomUUID();

    this.ids.set(titulo, found);

    return found;
  }

  /** Stable UUID for one seeded lote, shared between Given setup and persisted queries. */
  loteIdOf(concurso: string, numero = 1): string {
    const key = `${concurso}#${numero}`;
    const found = this.loteIds.get(key) ?? randomUUID();

    this.loteIds.set(key, found);

    return found;
  }

  /** Stable UUID for one seeded anúncio, shared between Given setup and persisted queries. */
  anuncioIdOf(concurso: string, numero: string | null): string {
    const key = `${concurso}#${numero ?? ""}`;
    const found = this.anuncioIds.get(key) ?? randomUUID();

    this.anuncioIds.set(key, found);

    return found;
  }

  private concursoRecords(): ConcursoReadModel[] {
    return [...this.concursos].map(([titulo, seed]) => ({
      id: this.idOf(titulo),
      titulo,
      entidade: seed.entidade,
      plataforma: seed.plataforma,
      texto: seed.texto ?? "",
      publicationDate: seed.publicationDate,
      deadline: seed.deadline,
      alterado: seed.anuncios.some((anuncio) => anuncio.altera),
      intencaoCancelamento: seed.intencaoCancelamento,
      lotesAlterados: seed.lotesAlterados,
      anuncios: seed.anuncios
        .toSorted((one, other) => one.publicationDate.localeCompare(other.publicationDate))
        .map((anuncio, index, all): AnuncioRecord => ({
          id: this.anuncioIdOf(titulo, anuncio.numero),
          // The chain head: the last anúncio in publication order (the DatabaseLoteStore marks the same one).
          isCurrent: index === all.length - 1,
          numero: anuncio.numero,
          publicationDate: anuncio.publicationDate,
          link: anuncio.link,
          altera: anuncio.altera,
          motivo: anuncio.motivo,
          descricaoAlteracoes: anuncio.descricaoAlteracoes ?? null,
        })),
    }));
  }

  /** What the Given steps describe, as the store would hold it. */
  private snapshot() {
    const concursos = this.concursoRecords();
    const titulos = new Map(concursos.map((concurso) => [concurso.titulo, concurso]));

    const candidates = this.lotes.map((seed): PublicLoteReadModel => {
      const concurso = titulos.get(seed.concurso)!;

      return {
        id: this.loteIdOf(seed.concurso, seed.numero),
        numero: seed.numero,
        obra: seed.obra,
        ...resolve(seed.place, this.company),
        valorCents: seed.valorCents,
        prazoExecucaoDias: seed.prazoExecucaoDias,
        categoriaCpv: seed.categoria,
        concurso: {
          id: concurso.id,
          titulo: concurso.titulo,
          entidadeId: this.entidadeIdOf(concurso.entidade),
          entidadeDesignacao: concurso.entidade,
          publicationDate: concurso.publicationDate,
          deadline: concurso.deadline,
          alterado: concurso.alterado,
          intencaoCancelamento: concurso.intencaoCancelamento,
          lotesAlterados: concurso.lotesAlterados,
        },
      };
    });

    const recolhas = [...this.recolhas].map(([publicationDate, run]) => ({
      publicationDate,
      ...run,
    }));

    return {
      candidates,
      concursos,
      recolhas,
      signature: JSON.stringify({ candidates, concursos, recolhas }),
    };
  }

  /** Saves what the Given steps describe, unless it is saved already, and returns the repository that reads it. */
  private async persist(): Promise<LoteRepository> {
    const { candidates, concursos, recolhas, signature } = this.snapshot();

    if (signature !== this.saved) {
      await this.store.save(candidates, concursos, recolhas);
      this.saved = signature;
    }

    return this.store.repository();
  }

  /** Saves what the Given steps describe and returns the repositories that read it. */
  async repositories() {
    return { lotes: await this.persist(), recolhas: this.store.recolhaRepository() };
  }

  async listLotesUseCase(): Promise<ListLotesUseCase> {
    const lotes = await this.persist();

    return new ListLotesUseCase({
      lotes,
      recolhas: this.store.recolhaRepository(),
      places,
    });
  }

  /** The listing of the world's company, or of another company that also has these lotes. */
  async list(company: Company = this.company): Promise<LoteList> {
    const listLotes = await this.listLotesUseCase();

    return (
      await listLotes.execute({ company, now: this.now }, DiscoveryView.listing(this.view))
    ).getOrThrow();
  }

  /** The company's lote in the listing, with the categoria it sees and the origin of it. */
  async listedLote(concurso: string, numero: number, company: Company = this.company) {
    const list = await this.list(company);

    return list.groups
      .find((group) => group.titulo === concurso)
      ?.lotes.find((lote) => lote.numero === numero);
  }

  /** The company sets the categoria of a lote, or removes it with null, through the use case. */
  async setLoteCategoria(
    concurso: string,
    numero: number,
    categoria: SetLoteCategoriaInputDto["categoria"],
    company: Company = this.company,
  ): Promise<Step> {
    const lotes = await this.persist();

    await this.store.ensureCompany(company);

    const input = { loteId: this.loteIdOf(concurso, numero), categoria };

    const result = await new SetLoteCategoriaUseCase({
      lotes,
      categorias: this.store.categoriaRepository(),
      places,
    }).execute({ company, actor: ANA, now: this.now }, input);

    return result.match({
      ok: ({ step }) => step,
      err: (exception) => setLoteCategoriaRefusalStep(input, exception),
    });
  }

  /** The categoria the company chose for a lote, read from the repository; null when it chose none. */
  async chosenCategoria(concurso: string, numero: number, company: Company = this.company) {
    return this.store.categoriaRepository().find(company.id, this.loteIdOf(concurso, numero));
  }

  /** The CPV table changes: the lote's categoria of the CPV is now this one, and no company's choice moves. */
  async recomputeCategoriaCpv(concurso: string, numero: number, categoria: CategoriaId | null) {
    await this.persist();

    const seed = this.lote(concurso, numero);

    seed.categoria = categoria;
    await this.store.updateCategoriaCpv(this.loteIdOf(concurso, numero), categoria);
    // The store now holds what the seeds say, so the next read does not save over it.
    this.saved = this.snapshot().signature;
  }

  /** The comparison read of the lotes the Given steps describe, as the server answers it. */
  async getComparisonUseCase(): Promise<GetComparisonUseCase> {
    const lotes = await this.persist();

    return new GetComparisonUseCase({ lotes, places });
  }

  /** The use case that runs the view actions, over the lotes the Given steps describe. */
  async changeViewUseCase(): Promise<ChangeViewUseCase> {
    const lotes = await this.persist();

    return new ChangeViewUseCase({
      listLotes: await this.listLotesUseCase(),
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
      places,
    });
  }

  /** The consulta of a concurso, as the server answers it. */
  async consulta(titulo: string): Promise<ConcursoOutcome> {
    const lotes = await this.persist();

    const result = await new GetConcursoUseCase({ lotes, places }).execute(
      { company: this.company, now: this.now },
      this.idOf(titulo),
    );

    return result.match({
      ok: (concurso): ConcursoOutcome => ({ outcome: "shown", concurso }),
      err: (exception): ConcursoOutcome =>
        exception.match({
          ConcursoNotFound: (e): ConcursoOutcome => ({
            outcome: "refused",
            reason: "notFound",
            radiusKm: e.radiusKm,
          }),
          ConcursoOutsideRadius: (e): ConcursoOutcome => ({
            outcome: "refused",
            reason: "outsideRadius",
            radiusKm: e.radiusKm,
          }),
        }),
    });
  }

  /**
   * The person opens a concurso: the view names it, the consulta answers, and a refusal drops it
   * from the view, as the page does.
   */
  async open(titulo: string): Promise<ConcursoOutcome> {
    this.view = DiscoveryView.openConcurso(this.view, this.idOf(titulo));

    const outcome = await this.consulta(titulo);

    this.view = DiscoveryView.withConsultaOutcome(this.view, outcome);

    return outcome;
  }
}
