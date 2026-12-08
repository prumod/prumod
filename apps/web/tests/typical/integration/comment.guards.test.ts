import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CiteUseCase,
  type CommentItemView,
  CommentUseCase,
  EditContextItemUseCase,
  GetContextUseCase,
  contextItemRefusalResponse,
  type ContextView,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  FindLotesUseCase,
  GetCitableConcursoUseCase,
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
  resolvePlace,
  EVERY_CONCURSO,
} from "../../support/assistantWorld.js";
import { ScriptedAssistantRuntime } from "../../../src/pages/discovery/modules/assistant/assistant.js";

// Typical test (risk decision; design «Comments and citations (context)», «Limits»): a comment
// refers only to lotes and places that exist and that the company's radius admits, a refusal writes
// nothing and never echoes what was typed, and the context view follows the lotes as they are now:
// a concurso that an alteração renames shows its new title, and a lote or place that a smaller
// radius leaves outside is not shown. It runs on both adapters of ContextItemRepository, because
// the Drizzle one reads the lotes' titles from its own query.

const LEIRIA = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const POMBAL = { distrito: "Leiria", concelho: "Pombal", freguesia: "todas" };
const FARO = { distrito: "Faro", concelho: "Faro", freguesia: "todas" };

const ESCOLA = "Escola Básica de Marrazes";
const MERCADO = "Mercado Municipal de Pombal";
const PISCINA = "Piscina Municipal de Faro";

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

  for (const [titulo, place] of [
    [ESCOLA, LEIRIA],
    [MERCADO, POMBAL],
    [PISCINA, FARO],
  ] as const) {
    world.concursos.push({
      titulo,
      texto: `Anúncio público de ${titulo}.`,
      publicationDate: isoDate("02/12/2026"),
      ...place,
    });
  }

  return world;
}

/** The comments of a view: this file's tests cover comments, so they read them as comments. */
function commentsOf(view: ContextView): CommentItemView[] {
  return view.items.flatMap((item) => (item.kind === "comment" ? [item] : []));
}

function services(world: World) {
  const contexts = world.store.contexts();
  const findLotes = new FindLotesUseCase({ lotes: world.store.lotes(), places });
  const comment = new CommentUseCase({ contexts, findLotes, places, newId: randomUUID });
  const concursos = new GetCitableConcursoUseCase({ lotes: world.store.lotes(), places });
  const cite = new CiteUseCase({ contexts, concursos, newId: randomUUID });

  return {
    contexts,
    comment,
    getContext: new GetContextUseCase({ contexts, findLotes, places, concursos }),
    catalogue: createActionCatalogue(world.store.companies(), undefined, { comment, cite }),
  };
}

/** The id of the one lote of a concurso, wherever it is: the listing hides one outside the radius. */
async function loteIdOf(world: World, word: string) {
  await ensureSeeded(world);

  const {
    lotes: [lote],
  } = await world.store.lotes().findByTitleWords([word], EVERY_CONCURSO);

  if (lote === undefined) throw new Error(`No lote has «${word}» in its title.`);

  return lote.id;
}

function placeIdOf(place: { distrito: string; concelho: string; freguesia: string }) {
  return resolvePlace(place).placeId;
}

async function unsentOf(world: World) {
  return services(world).contexts.unsentOf(world.company.id, ANA_ID);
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

  async function refusalOf(world: World, input: { loteIds: string[] } | { placeIds: string[] }) {
    await ensureSeeded(world);

    const outcome = await services(world).comment.execute(contextFor(world), {
      ...input,
      text: "Vale a pena ver",
    });

    if (outcome.isOk) throw new Error("The comment was saved.");

    return outcome.error;
  }

  describe("a refused comment", () => {
    it("refuses a lote outside the radius with 403, and writes nothing", async () => {
      const world = newWorld();
      const refusal = await refusalOf(world, { loteIds: [await loteIdOf(world, "piscina")] });

      expect(refusal._tag).toBe("CommentTargetOutsideRadius");
      expect(contextItemRefusalResponse(refusal).status).toBe(403);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses a lote that does not exist with 404, and writes nothing", async () => {
      const world = newWorld();
      const refusal = await refusalOf(world, { loteIds: [randomUUID()] });

      expect(refusal._tag).toBe("CommentTargetNotFound");
      expect(contextItemRefusalResponse(refusal).status).toBe(404);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses a place outside the radius with 403, and writes nothing", async () => {
      const world = newWorld();
      const refusal = await refusalOf(world, { placeIds: [placeIdOf(FARO)] });

      expect(refusal._tag).toBe("CommentTargetOutsideRadius");
      expect(contextItemRefusalResponse(refusal).status).toBe(403);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses a place that does not exist with 404, and writes nothing", async () => {
      const world = newWorld();
      const refusal = await refusalOf(world, { placeIds: ["ZZ99"] });

      expect(refusal._tag).toBe("CommentTargetNotFound");
      expect(contextItemRefusalResponse(refusal).status).toBe(404);
      expect(await unsentOf(world)).toEqual([]);
    });

    it("refuses with the reasons outsideRadius and notFound through the catalogue", async () => {
      const world = newWorld();

      await ensureSeeded(world);

      const { catalogue } = services(world);

      const outside = await catalogue.execute("comment", contextFor(world), {
        loteIds: [await loteIdOf(world, "piscina")],
        text: "",
      });

      const unknown = await catalogue.execute("comment", contextFor(world), {
        placeIds: ["ZZ99"],
        text: "",
      });

      expect(outside).toMatchObject({ outcome: "refused", reason: "outsideRadius" });
      expect(unknown).toMatchObject({ outcome: "refused", reason: "notFound" });
      expect(await unsentOf(world)).toEqual([]);
    });

    it("never echoes the id that was typed", async () => {
      const world = newWorld();
      const unknownLote = randomUUID();

      const loteRefusal = await refusalOf(world, { loteIds: [unknownLote] });
      const placeRefusal = await refusalOf(world, { placeIds: ["ZZ99"] });

      expect(loteRefusal.message).not.toContain(unknownLote);
      expect(placeRefusal.message).not.toContain("ZZ99");
      expect(await contextItemRefusalResponse(placeRefusal).text()).not.toContain("ZZ99");
      expect(await contextItemRefusalResponse(loteRefusal).text()).not.toContain(unknownLote);
    });
  });

  describe("the author of a comment", () => {
    it("is the assistant when the assistant comments, and the person when the person does", async () => {
      const world = newWorld();

      await ensureSeeded(world);

      const { comment, contexts } = services(world);
      const input = { placeIds: [placeIdOf(LEIRIA)], text: "Vale a pena ver" };

      // The assistant's items go to its request's batch; here the batch writes straight to the store.
      const byAssistant = await comment.execute(
        { ...contextFor(world), actor: { kind: "assistant", userId: ANA_ID }, unsent: contexts },
        input,
      );

      const byPerson = await comment.execute(contextFor(world), input);

      expect(byAssistant.isOk && byAssistant.value.author).toBe("assistant");
      expect(byPerson.isOk && byPerson.value.author).toBe("person");

      expect(
        (await contexts.unsentOf(world.company.id, ANA_ID)).map((item) => item.author).sort(),
      ).toEqual(["assistant", "person"]);
    });

    it("becomes the person when the person edits the assistant's comment", async () => {
      const world = newWorld();

      await ensureSeeded(world);

      const { comment, contexts } = services(world);

      // The assistant's items go to its request's batch; here the batch writes straight to the store.
      const byAssistant = await comment.execute(
        { ...contextFor(world), actor: { kind: "assistant", userId: ANA_ID }, unsent: contexts },
        { placeIds: [placeIdOf(LEIRIA)], text: "Vale a pena ver" },
      );

      if (!byAssistant.isOk) throw new Error(byAssistant.error.message);

      const edited = await new EditContextItemUseCase(contexts).execute(contextFor(world), {
        id: byAssistant.value.id,
        text: "Corrigido pela Ana",
      });

      expect(edited.isOk && edited.value.author).toBe("person");

      expect((await contexts.find(world.company.id, ANA_ID, byAssistant.value.id))?.author).toBe(
        "person",
      );
    });
  });

  describe("the context of a person", () => {
    async function commented(world: World) {
      await ensureSeeded(world);

      const { catalogue } = services(world);

      const onLotes = await catalogue.execute("comment", contextFor(world), {
        loteIds: [await loteIdOf(world, "pombal")],
        text: "Do mercado",
      });

      const onPlaces = await catalogue.execute("comment", contextFor(world), {
        placeIds: [placeIdOf(LEIRIA), placeIdOf(POMBAL)],
        text: "Dos locais",
      });

      expect(onLotes.outcome).toBe("applied");
      expect(onPlaces.outcome).toBe("applied");
    }

    const view = async (world: World, company = world.company): Promise<ContextView> =>
      (await services(world).getContext.execute({ ...contextFor(world), company })).getOrThrow();

    it("shows the comment with the title that an alteração gave the concurso", async () => {
      const world = newWorld();

      await commented(world);
      await world.store.renameConcurso(MERCADO, "Mercado Municipal de Pombal (alterado)");

      const shown = await view(world);
      const [onLotes] = commentsOf(shown).filter((item) => item.targetKind === "lotes");

      expect(onLotes?.targets.map((target) => target.label)).toEqual([
        "Lote 1 de «Mercado Municipal de Pombal (alterado)»",
      ]);
      expect(JSON.stringify(shown)).not.toContain("«Mercado Municipal de Pombal»");
    });

    it("keeps a lote that a smaller radius leaves outside, with only its concurso, distance and radius", async () => {
      const world = newWorld();

      await commented(world);

      const shown = await view(world, withRadius(world.company, 10));
      const loteItem = commentsOf(shown).find((item) => item.targetKind === "lotes");

      expect(loteItem?.targets).toHaveLength(1);
      expect(loteItem?.targets[0]).toMatchObject({
        id: await loteIdOf(world, "pombal"),
        name: MERCADO,
        outsideRadius: true,
      });
      expect(loteItem?.targets[0]?.label).toMatch(
        /^«Mercado Municipal de Pombal» · fora do raio \(\d+ km; raio de 10 km\)$/,
      );
      expect(JSON.stringify(loteItem?.targets)).not.toContain("Lote 1");
    });

    it("keeps a place that a smaller radius leaves outside, by its name", async () => {
      const world = newWorld();

      await commented(world);

      const shown = await view(world, withRadius(world.company, 10));
      const placeItem = commentsOf(shown).find((item) => item.targetKind === "places");

      expect(placeItem?.targets.map(({ id, outsideRadius }) => ({ id, outsideRadius }))).toEqual(
        expect.arrayContaining([
          { id: placeIdOf(LEIRIA), outsideRadius: false },
          { id: placeIdOf(POMBAL), outsideRadius: true },
        ]),
      );
      expect(placeItem?.targets).toHaveLength(2);

      const pombal = placeItem?.targets.find((target) => target.id === placeIdOf(POMBAL));

      expect(pombal?.label).toBe(`${pombal?.name} · fora do raio`);
    });

    it("marks only the lotes and places that the radius admits", async () => {
      const world = newWorld();

      await commented(world);

      const shown = await view(world, withRadius(world.company, 10));

      expect(shown.marks.loteIds).toEqual([]);
      expect(shown.marks.placeIds).toEqual([placeIdOf(LEIRIA)]);
    });
  });
}

describe("The comment guards on the in-memory ContextItemRepository", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("The comment guards on the Drizzle ContextItemRepository", () => {
  bind(() => DatabaseAssistantStore.create());
});
