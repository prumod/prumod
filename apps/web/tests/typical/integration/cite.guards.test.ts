import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CitationOutsideRadius,
  CitationTargetNotFound,
  CiteUseCase,
  CommentUseCase,
  GetContextUseCase,
  InvalidCitationExcerpt,
  ScriptedAssistantRuntime,
  citeInputSchema,
  contextItemRefusalResponse,
  type CiteInputDto,
  type ContextView,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  FindLotesUseCase,
  GetCitableConcursoUseCase,
  type LoteRepository,
} from "../../../src/shared/modules/discovery/discovery.js";
import { Company, SearchRadius } from "../../../src/shared/modules/company/company.js";
import { createActionCatalogue } from "../../../src/compositionRoot.server.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import { isoDate } from "../../support/tables.js";
import {
  ANA_ID,
  DatabaseAssistantStore,
  MemoryAssistantStore,
  type AssistantStore,
  type World,
  contextFor,
  defaultCompany,
  ensureSeeded,
  places,
  EVERY_CONCURSO,
} from "../../support/assistantWorld.js";

// Typical test (risk decision; design «Comments and citations (context)», «Limits»): a citation
// refers only to a concurso, a lote and an anúncio that exist and that the company's radius
// admits, a refusal writes nothing, a lote that a smaller radius leaves outside is refused as
// outside the radius (403), and the context shows what the radius admits and no more. It runs on
// both adapters of ContextItemRepository and both adapters of LoteRepository. The scenarios of
// features/assistant/cite-an-excerpt.feature cover the happy path.

const ESCOLA = "Escola Básica de Marrazes";
const MERCADO = "Mercado Municipal de Pombal";
const MISTO = "Concurso Misto";
const ALTERACAO = "Escola Secundária de Leiria";
const BIBLIOTECA = "Biblioteca Municipal de Coimbra";

const LEIRIA = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const POMBAL = { distrito: "Leiria", concelho: "Pombal", freguesia: "todas" };
const COIMBRA = { distrito: "Coimbra", concelho: "Coimbra", freguesia: "Todas" };

function worldOf(store: AssistantStore): World {
  const world: World = {
    store,
    company: defaultCompany(),
    now: winterInstant(2, 12, 10, 0),
    concursos: [],
    seeded: false,
    runtime: new ScriptedAssistantRuntime(),
    dailyLimit: 20,
    injectionToolResults: [],
    externalRequests: 0,
  };

  const publicationDate = isoDate("02/12/2026");

  world.concursos.push(
    { titulo: ESCOLA, texto: `Anúncio público de ${ESCOLA}.`, publicationDate, ...LEIRIA },
    { titulo: MERCADO, texto: `Anúncio público de ${MERCADO}.`, publicationDate, ...POMBAL },
    {
      titulo: MISTO,
      texto: "Anúncio público com dois lotes.",
      publicationDate,
      ...LEIRIA,
      obra: "Obra Leiria",
      lotes: [{ obra: "Obra Pombal", ...POMBAL }],
    },
    {
      titulo: ALTERACAO,
      texto: "Anúncio público alterado.",
      publicationDate,
      ...LEIRIA,
      anuncios: [
        { numero: "3001/2026", publicationDate },
        {
          numero: "3002/2026",
          publicationDate,
          altera: true,
          descricaoAlteracoes: "Prazo prorrogado em 15 dias",
        },
      ],
    },
    {
      titulo: BIBLIOTECA,
      texto: `Anúncio público de ${BIBLIOTECA}.`,
      publicationDate,
      ...COIMBRA,
    },
  );

  return world;
}

/** A lote repository that notes the name of each method it runs, in order, and runs it. */
class RecordingLoteRepository implements LoteRepository {
  readonly calls: string[] = [];

  constructor(private readonly inner: LoteRepository) {}

  findCandidates(...args: Parameters<LoteRepository["findCandidates"]>) {
    this.calls.push("findCandidates");

    return this.inner.findCandidates(...args);
  }

  findLotes(...args: Parameters<LoteRepository["findLotes"]>) {
    this.calls.push("findLotes");

    return this.inner.findLotes(...args);
  }

  findEntidades(...args: Parameters<LoteRepository["findEntidades"]>) {
    this.calls.push("findEntidades");

    return this.inner.findEntidades(...args);
  }

  findByTitleWords(...args: Parameters<LoteRepository["findByTitleWords"]>) {
    this.calls.push("findByTitleWords");

    return this.inner.findByTitleWords(...args);
  }

  findConcurso(...args: Parameters<LoteRepository["findConcurso"]>) {
    this.calls.push("findConcurso");

    return this.inner.findConcurso(...args);
  }

  findConcursoSummaries(...args: Parameters<LoteRepository["findConcursoSummaries"]>) {
    this.calls.push("findConcursoSummaries");

    return this.inner.findConcursoSummaries(...args);
  }

  findLote(...args: Parameters<LoteRepository["findLote"]>) {
    this.calls.push("findLote");

    return this.inner.findLote(...args);
  }
}

function servicesOf(world: World, lotes: LoteRepository = world.store.lotes()) {
  const contexts = world.store.contexts();
  const findLotes = new FindLotesUseCase({ lotes, places });
  const concursos = new GetCitableConcursoUseCase({ lotes, places });
  const cite = new CiteUseCase({ contexts, concursos, newId: randomUUID });
  const comment = new CommentUseCase({ contexts, findLotes, places, newId: randomUUID });

  return {
    contexts,
    cite,
    getContext: new GetContextUseCase({ contexts, findLotes, places, concursos }),
    catalogue: createActionCatalogue(world.store.companies(), undefined, { comment, cite }),
  };
}

/** The summaries of these concursos, as the discovery boundary gives them to the company's radius. */
function summariesOf(world: World, company: Company, concursoIds: readonly string[]) {
  const concursos = new GetCitableConcursoUseCase({ lotes: world.store.lotes(), places });

  return concursos.executeMany(contextOf(world, company), concursoIds);
}

/** The lote of a concurso whose title holds `word` and whose obra is `obra`. */
async function loteOf(world: World, word: string, obra: string) {
  await ensureSeeded(world);

  const lote = (await world.store.lotes().findByTitleWords([word], EVERY_CONCURSO)).lotes.find(
    (each) => each.obra === obra,
  );

  if (lote === undefined) throw new Error(`No lote of «${word}» has the obra «${obra}».`);

  return lote;
}

async function concursoIdOf(world: World, word: string) {
  await ensureSeeded(world);

  const {
    lotes: [lote],
  } = await world.store.lotes().findByTitleWords([word], EVERY_CONCURSO);

  if (lote === undefined) throw new Error(`No concurso has «${word}» in its title.`);

  return lote.concurso.id;
}

async function anuncioIdOf(world: World, concursoId: string, numero: string) {
  const found = await world.store.lotes().findConcurso(world.company.id, concursoId);
  const anuncio = found?.concurso.anuncios.find((each) => each.numero === numero);

  if (anuncio === undefined) throw new Error(`No anúncio ${numero} of the concurso.`);

  return anuncio.id;
}

function contextOf(world: World, company: Company = world.company) {
  return { ...contextFor(world), company };
}

/** The error of a citation that the use case refuses; a citation that is stored fails the test. */
async function refusalOf(world: World, input: CiteInputDto, company?: Company) {
  await ensureSeeded(world);

  const outcome = await servicesOf(world).cite.execute(contextOf(world, company), input);

  if (outcome.isOk) throw new Error("The citation was saved.");

  return outcome.error;
}

async function citeOf(world: World, input: CiteInputDto, company?: Company) {
  await ensureSeeded(world);

  const outcome = await servicesOf(world).cite.execute(contextOf(world, company), input);

  if (!outcome.isOk) throw new Error(outcome.error.message);

  return outcome.value;
}

async function unsentOf(world: World) {
  return servicesOf(world).contexts.unsentOf(world.company.id, ANA_ID);
}

async function viewOf(world: World, company?: Company): Promise<ContextView> {
  await ensureSeeded(world);

  return (await servicesOf(world).getContext.execute(contextOf(world, company))).getOrThrow();
}

/** The company with a smaller radius: the same company, as the profile update leaves it. */
function withRadius(company: Company, radiusKm: number) {
  return new Company(
    company.id,
    company.name,
    company.morada,
    company.location,
    SearchRadius.make(radiusKm),
    company.alvara,
  );
}

function bind(createStore: () => Promise<AssistantStore>) {
  let store: AssistantStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  function newWorld() {
    if (store === undefined) throw new Error("The assistant store was not created.");

    return worldOf(store);
  }

  describe("a refused citation", () => {
    it("refuses a concurso outside the radius with 403, and stores nothing", async () => {
      const world = newWorld();

      const refusal = await refusalOf(world, {
        concursoId: await concursoIdOf(world, "biblioteca"),
        field: "titulo",
        excerpt: "Biblioteca Municipal",
      });

      expect(refusal).toBeInstanceOf(CitationOutsideRadius);
      expect(contextItemRefusalResponse(refusal).status).toBe(403);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses an unknown concurso with 404, and stores nothing", async () => {
      const world = newWorld();

      const refusal = await refusalOf(world, {
        concursoId: randomUUID(),
        field: "titulo",
        excerpt: "Escola",
      });

      expect(refusal).toBeInstanceOf(CitationTargetNotFound);
      expect(contextItemRefusalResponse(refusal).status).toBe(404);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses the obra of a lote that belongs to another concurso with 404", async () => {
      const world = newWorld();
      const lote = await loteOf(world, "misto", "Obra Pombal");

      const refusal = await refusalOf(world, {
        concursoId: await concursoIdOf(world, "marrazes"),
        field: "obra",
        loteId: lote.id,
        excerpt: "Obra Pombal",
      });

      expect(refusal).toBeInstanceOf(CitationTargetNotFound);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses the descrição das alterações of an anúncio that is not an alteração with 404", async () => {
      const world = newWorld();
      const concursoId = await concursoIdOf(world, "secundaria");

      const refusal = await refusalOf(world, {
        concursoId,
        field: "descricaoAlteracoes",
        anuncioId: await anuncioIdOf(world, concursoId, "3001/2026"),
        excerpt: "Prazo",
      });

      expect(refusal).toBeInstanceOf(CitationTargetNotFound);
      expect(contextItemRefusalResponse(refusal).status).toBe(404);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses an anúncio of another concurso with 404", async () => {
      const world = newWorld();

      const refusal = await refusalOf(world, {
        concursoId: await concursoIdOf(world, "secundaria"),
        field: "descricaoAlteracoes",
        anuncioId: await anuncioIdOf(world, await concursoIdOf(world, "marrazes"), "1001/2026"),
        excerpt: "Prazo",
      });

      expect(refusal).toBeInstanceOf(CitationTargetNotFound);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses the obra of a lote that the radius leaves outside with 403, not 404", async () => {
      const world = newWorld();
      const lote = await loteOf(world, "misto", "Obra Pombal");

      const refusal = await refusalOf(
        world,
        { concursoId: lote.concurso.id, field: "obra", loteId: lote.id, excerpt: "Obra Pombal" },
        withRadius(world.company, 10),
      );

      expect(refusal).toBeInstanceOf(CitationOutsideRadius);
      expect(contextItemRefusalResponse(refusal).status).toBe(403);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("says the lote is outside the radius when the concurso is inside it", async () => {
      const world = newWorld();
      const lote = await loteOf(world, "misto", "Obra Pombal");

      const refusal = await refusalOf(
        world,
        { concursoId: lote.concurso.id, field: "obra", loteId: lote.id, excerpt: "Obra Pombal" },
        withRadius(world.company, 10),
      );

      expect(refusal.message).toBe("O lote está fora do raio de pesquisa da empresa.");
    });

    it("refuses a note of more than 2 000 characters with the note's message, and stores nothing", async () => {
      const world = newWorld();

      const refusal = await refusalOf(world, {
        concursoId: await concursoIdOf(world, "marrazes"),
        field: "titulo",
        excerpt: "Escola Básica",
        note: "a".repeat(2001),
      });

      expect(refusal.message).toBe("A nota pode ter no máximo 2 000 caracteres.");
      expect(await unsentOf(world)).toEqual([]);
    });

    it("says the concurso is outside the radius when the concurso is outside it", async () => {
      const world = newWorld();

      const refusal = await refusalOf(world, {
        concursoId: await concursoIdOf(world, "biblioteca"),
        field: "titulo",
        excerpt: "Biblioteca Municipal",
      });

      expect(refusal.message).toBe("O concurso está fora do raio de pesquisa da empresa.");
    });

    it("refuses an excerpt that is only whitespace with 400, and stores nothing", async () => {
      const world = newWorld();

      const refusal = await refusalOf(world, {
        concursoId: await concursoIdOf(world, "marrazes"),
        field: "titulo",
        excerpt: "   ",
      });

      expect(refusal).toBeInstanceOf(InvalidCitationExcerpt);
      expect(contextItemRefusalResponse(refusal).status).toBe(400);
      expect(await unsentOf(world)).toEqual([]);
    });
  });

  describe("the source of a citation", () => {
    it("the cite result names the concurso, the anúncio, the field and the lote, and no excerpt", async () => {
      const world = newWorld();

      await ensureSeeded(world);

      const concursoId = await concursoIdOf(world, "marrazes");

      const { result } = await servicesOf(world).catalogue.call("cite", contextFor(world), {
        concursoId,
        field: "titulo",
        excerpt: "Escola Básica",
      });

      expect(result).toMatchObject({
        outcome: "applied",
        source: {
          concursoId,
          anuncioId: await anuncioIdOf(world, concursoId, "1001/2026"),
          field: "titulo",
          loteId: null,
        },
      });
      expect(result).not.toHaveProperty("excerpt");
    });

    it("cites the descrição of the alteração that gave it, with that anúncio as its source", async () => {
      const world = newWorld();
      const concursoId = await concursoIdOf(world, "secundaria");
      const anuncioId = await anuncioIdOf(world, concursoId, "3002/2026");

      const item = await citeOf(world, {
        concursoId,
        field: "descricaoAlteracoes",
        anuncioId,
        excerpt: "Prazo prorrogado",
      });

      expect(item.content).toMatchObject({
        kind: "citation",
        citation: { source: { anuncioId, field: "descricaoAlteracoes" } },
      });
    });
  });

  describe("the input of cite", () => {
    it("rejects an excerpt that is only whitespace", () => {
      const parsed = citeInputSchema.safeParse({
        concursoId: randomUUID(),
        field: "titulo",
        excerpt: " \n ",
      });

      expect(parsed.success).toBe(false);
    });

    it("rejects an empty excerpt and one of 1 001 characters with the Portuguese message", () => {
      const message = "O excerto tem de ter entre 1 e 1 000 caracteres.";

      for (const excerpt of ["", "a".repeat(1001)]) {
        const parsed = citeInputSchema.safeParse({
          concursoId: randomUUID(),
          field: "titulo",
          excerpt,
        });

        expect(parsed.success).toBe(false);
        expect(parsed.error?.issues.map((issue) => issue.message)).toContain(message);
      }
    });

    it("rejects a note of 2 001 characters with the note's message, and accepts one of 2 000", () => {
      const input = { concursoId: randomUUID(), field: "titulo", excerpt: "Escola" };

      const over = citeInputSchema.safeParse({ ...input, note: "a".repeat(2001) });
      const atLimit = citeInputSchema.safeParse({ ...input, note: "a".repeat(2000) });

      expect(over.error?.issues.map((issue) => issue.message)).toEqual([
        "A nota pode ter no máximo 2 000 caracteres.",
      ]);
      expect(atLimit.success).toBe(true);
    });

    it("rejects a field outside the closed list", () => {
      const parsed = citeInputSchema.safeParse({
        concursoId: randomUUID(),
        field: "nome",
        excerpt: "Escola",
      });

      expect(parsed.success).toBe(false);
    });
  });

  describe("a citation that the radius leaves outside", () => {
    it("keeps the citation of a lote that a smaller radius leaves outside, with the concurso's title, its distance and the radius only", async () => {
      const world = newWorld();
      const lote = await loteOf(world, "misto", "Obra Pombal");

      const item = await citeOf(world, {
        concursoId: lote.concurso.id,
        field: "obra",
        loteId: lote.id,
        excerpt: "Obra Pombal",
        note: "Confirmar",
      });

      const view = await viewOf(world, withRadius(world.company, 10));
      const shown = view.items.find((each) => each.id === item.id);

      expect(shown).toMatchObject({ kind: "citation", excerpt: null, outsideRadius: true });
      expect(shown?.kind === "citation" && shown.origin).toMatch(
        /^«Concurso Misto» · fora do raio \(\d+ km; raio de 10 km\)$/,
      );
      expect(JSON.stringify(shown)).not.toContain("Obra Pombal");
      expect(JSON.stringify(shown)).not.toContain("Obra Leiria");
    });

    it("shows a citation of a concurso that the radius leaves outside without its excerpt", async () => {
      const world = newWorld();
      const concursoId = await concursoIdOf(world, "mercado");
      const item = await citeOf(world, { concursoId, field: "titulo", excerpt: "Mercado" });

      const view = await viewOf(world, withRadius(world.company, 10));
      const shown = view.items.find((each) => each.id === item.id);

      expect(shown).toMatchObject({ kind: "citation", excerpt: null, outsideRadius: true });
      expect(shown?.kind === "citation" && shown.origin).toMatch(
        /^«Mercado Municipal de Pombal» · fora do raio \(\d+ km; raio de 10 km\)$/,
      );
    });

    it("shows the origin and the excerpt of a citation that the radius admits", async () => {
      const world = newWorld();

      const item = await citeOf(world, {
        concursoId: await concursoIdOf(world, "marrazes"),
        field: "titulo",
        excerpt: "Escola Básica",
      });

      const shown = (await viewOf(world)).items.find((each) => each.id === item.id);

      expect(shown).toMatchObject({
        kind: "citation",
        excerpt: "Escola Básica",
        origin: "Escola Básica de Marrazes · Anúncio 1001/2026 · título",
        outsideRadius: false,
      });
    });
  });

  describe("the context reads each cited concurso in one batch", () => {
    it("never calls findConcurso for the citations, and reads no texto", async () => {
      const world = newWorld();

      const escola = await citeOf(world, {
        concursoId: await concursoIdOf(world, "marrazes"),
        field: "titulo",
        excerpt: "Escola Básica",
      });

      const mercado = await citeOf(world, {
        concursoId: await concursoIdOf(world, "mercado"),
        field: "titulo",
        excerpt: "Mercado",
      });

      const recorder = new RecordingLoteRepository(world.store.lotes());

      const view = (
        await servicesOf(world, recorder).getContext.execute(contextOf(world))
      ).getOrThrow();

      expect(recorder.calls.filter((call) => call === "findConcurso")).toEqual([]);
      expect(recorder.calls.filter((call) => call === "findConcursoSummaries")).toHaveLength(1);

      const origins = view.items.map((item) => item.id);

      expect(origins).toEqual(expect.arrayContaining([escola.id, mercado.id]));

      const [summary] = await world.store
        .lotes()
        .findConcursoSummaries([await concursoIdOf(world, "marrazes")]);

      expect(summary).toBeDefined();
      expect(summary).not.toHaveProperty("texto");
    });
  });

  describe("the citable summaries at the discovery boundary keep only what the radius admits", () => {
    it("gives no numero for a lote outside the radius, and keeps the anúncios of a concurso with a lote inside", async () => {
      const world = newWorld();
      const concursoId = await concursoIdOf(world, "misto");
      const leiria = await loteOf(world, "misto", "Obra Leiria");
      const pombal = await loteOf(world, "misto", "Obra Pombal");

      const [everything] = await summariesOf(world, world.company, [concursoId]);
      const [redacted] = await summariesOf(world, withRadius(world.company, 10), [concursoId]);

      const numeroOf = (summary: typeof everything, loteId: string) =>
        summary?.lotes.find((lote) => lote.id === loteId)?.numero;

      expect(numeroOf(everything, pombal.id)).not.toBeNull();
      expect(numeroOf(redacted, pombal.id)).toBeNull();
      expect(numeroOf(redacted, leiria.id)).toBe(numeroOf(everything, leiria.id));
      expect(redacted?.lotes.find((lote) => lote.id === pombal.id)).toMatchObject({
        insideRadius: false,
      });
      expect(redacted?.anuncios).toEqual(everything?.anuncios);
    });

    it("gives no anúncios and no numero for a concurso the radius leaves wholly outside", async () => {
      const world = newWorld();
      const concursoId = await concursoIdOf(world, "mercado");

      const [everything] = await summariesOf(world, world.company, [concursoId]);
      const [redacted] = await summariesOf(world, withRadius(world.company, 10), [concursoId]);

      expect(everything?.anuncios).not.toHaveLength(0);
      expect(everything?.lotes.every((lote) => lote.numero !== null)).toBe(true);
      expect(redacted).toMatchObject({ titulo: MERCADO, anuncios: [] });
      expect(redacted?.lotes).toEqual([
        expect.objectContaining({ insideRadius: false, numero: null }),
      ]);
    });
  });
}

describe("The citation guards on the in-memory adapters", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("The citation guards on the Drizzle adapters", () => {
  bind(() => DatabaseAssistantStore.create());
});
