import { randomUUID } from "node:crypto";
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
  discoveryRowsOf,
  insertDiscoveryRows,
} from "../../src/shared/modules/discovery/discovery.server.js";
import type {
  AnuncioSeed,
  ConcursoSeed,
  LoteSeed,
  PlaceSeed,
} from "../../src/shared/modules/discovery/discovery.server.js";
import { createDisposableDatabase } from "./disposableDatabase.js";
import type { DisposableDatabase } from "./disposableDatabase.js";

const places = PlaceCatalogue.caop2025();

export type { AnuncioSeed, ConcursoSeed, LoteSeed, PlaceSeed };

export const ANA = { kind: "person", userId: "ana-user" } as const;

export interface LoteStore {
  save(
    lotes: readonly PublicLoteReadModel[],
    concursos: readonly ConcursoReadModel[],
    recolhas: readonly RecolhaReadModel[],
  ): Promise<void>;
  ensureCompany(company: Company): Promise<void>;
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

    await insertDiscoveryRows(db, {
      lotes: [...lotes],
      concursos: [...concursos],
      recolhas: [...recolhas],
    });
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

export class DiscoveryWorld {
  now = winterInstant(2, 12, 10, 0);
  private readonly lotes: LoteSeed[] = [];
  private readonly concursos = new Map<string, ConcursoSeed>();
  private readonly recolhas = new Map<string, RecolhaRun>();
  private readonly ids = new Map<string, string>();
  private readonly loteIds = new Map<string, string>();
  private readonly anuncioIds = new Map<string, string>();
  private readonly entidadeIds = new Map<string, string>();
  private saved: string | undefined;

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

  ensureLote(concurso: string, place: PlaceSeed) {
    if (!this.lotes.some((each) => each.concurso === concurso))
      this.addLote({ concurso, numero: 1, place });
  }

  idOf(titulo: string) {
    const found = this.ids.get(titulo) ?? randomUUID();

    this.ids.set(titulo, found);

    return found;
  }

  loteIdOf(concurso: string, numero = 1): string {
    const key = `${concurso}#${numero}`;
    const found = this.loteIds.get(key) ?? randomUUID();

    this.loteIds.set(key, found);

    return found;
  }

  anuncioIdOf(concurso: string, numero: string | null): string {
    const key = `${concurso}#${numero ?? ""}`;
    const found = this.anuncioIds.get(key) ?? randomUUID();

    this.anuncioIds.set(key, found);

    return found;
  }

  private snapshot() {
    const {
      lotes: candidates,
      concursos,
      recolhas,
    } = discoveryRowsOf(
      {
        company: this.company,
        concursos: this.concursos,
        lotes: this.lotes,
        recolhas: this.recolhas,
      },
      {
        concurso: (titulo) => this.idOf(titulo),
        lote: (titulo, numero) => this.loteIdOf(titulo, numero),
        anuncio: (titulo, numero) => this.anuncioIdOf(titulo, numero),
        entidade: (designacao) => this.entidadeIdOf(designacao),
      },
    );

    return {
      candidates,
      concursos,
      recolhas,
      signature: JSON.stringify({ candidates, concursos, recolhas }),
    };
  }

  private async persist(): Promise<LoteRepository> {
    const { candidates, concursos, recolhas, signature } = this.snapshot();

    if (signature !== this.saved) {
      await this.store.save(candidates, concursos, recolhas);
      this.saved = signature;
    }

    return this.store.repository();
  }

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

  async list(company: Company = this.company): Promise<LoteList> {
    const listLotes = await this.listLotesUseCase();

    return (
      await listLotes.execute({ company, now: this.now }, DiscoveryView.listing(this.view))
    ).getOrThrow();
  }

  async listedLote(concurso: string, numero: number, company: Company = this.company) {
    const list = await this.list(company);

    return list.groups
      .find((group) => group.titulo === concurso)
      ?.lotes.find((lote) => lote.numero === numero);
  }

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

  async chosenCategoria(concurso: string, numero: number, company: Company = this.company) {
    return this.store.categoriaRepository().find(company.id, this.loteIdOf(concurso, numero));
  }

  async recomputeCategoriaCpv(concurso: string, numero: number, categoria: CategoriaId | null) {
    await this.persist();

    const seed = this.lote(concurso, numero);

    seed.categoria = categoria;
    await this.store.updateCategoriaCpv(this.loteIdOf(concurso, numero), categoria);
    this.saved = this.snapshot().signature;
  }

  async getComparisonUseCase(): Promise<GetComparisonUseCase> {
    const lotes = await this.persist();

    return new GetComparisonUseCase({ lotes, places });
  }

  async changeViewUseCase(): Promise<ChangeViewUseCase> {
    const lotes = await this.persist();

    return new ChangeViewUseCase({
      listLotes: await this.listLotesUseCase(),
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
      places,
    });
  }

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

  async open(titulo: string): Promise<ConcursoOutcome> {
    this.view = DiscoveryView.openConcurso(this.view, this.idOf(titulo));

    const outcome = await this.consulta(titulo);

    this.view = DiscoveryView.withConsultaOutcome(this.view, outcome);

    return outcome;
  }
}
