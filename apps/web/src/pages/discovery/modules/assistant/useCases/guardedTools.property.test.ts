import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createActionCatalogue } from "../../../../../compositionRoot.server.js";
import {
  InMemoryCompanyRepositorySpy,
  type CompanyRepository,
} from "../../../../../shared/modules/company/company.js";
import {
  DiscoveryView,
  FindConcursoUseCase,
  FindLotesUseCase,
  GetCitableConcursoUseCase,
  GetComparisonUseCase,
  GetConcursoUseCase,
  InMemoryLoteCategoriaRepositorySpy,
  ListLotesUseCase,
  SetLoteCategoriaUseCase,
} from "../../../../../shared/modules/discovery/discovery.js";
import { MemoryAssistantStore, places } from "../../../../../../tests/support/assistantWorld.js";
import { companyInLeiria, winterInstant } from "../../../../../../tests/support/discoveryWorld.js";
import {
  assertGeneratorsComplete,
  toolCallArbitrary,
  toolInputGenerators,
  type ToolCall,
} from "../../../../../../tests/properties/assistantToolGenerators.js";
import { InMemoryContextItemRepositorySpy } from "../repos/contextItem/InMemoryContextItemRepositorySpy.js";
import { CiteUseCase } from "./cite/cite.useCase.js";
import { CommentUseCase } from "./comment/comment.useCase.js";
import { GuardedTools, type GuardedToolsOptions } from "./guardedTools.js";

const MAX_ACTIONS = 10;

const company = companyInLeiria(100);
const store = new MemoryAssistantStore();

await store.reset(
  company,
  ["Escola de Pombal", "Mercado de Pombal"].map((titulo) => ({
    titulo,
    texto: titulo,
    publicationDate: "2026-12-02",
    distrito: "Leiria",
    concelho: "Pombal",
    freguesia: "Pombal",
  })),
);

const lotes = store.lotes();

const candidates = await lotes.findCandidates(company.id, {
  box: { minLatitude: -90, maxLatitude: 90, minLongitude: -180, maxLongitude: 180 },
  publicationDate: {},
  deadlineNotBefore: null,
});

const generators = toolInputGenerators({
  concursoIds: candidates.map((lote) => lote.concurso.id),
  loteIds: candidates.map((lote) => lote.id),
  placeIds: candidates.flatMap((lote) => lote.placeId ?? []),
  titles: candidates.map((lote) => lote.concurso.titulo),
});

function catalogueWith(
  companies: CompanyRepository,
  categorias: InMemoryLoteCategoriaRepositorySpy,
  contexts = new InMemoryContextItemRepositorySpy(),
) {
  const listLotes = new ListLotesUseCase({ lotes, recolhas: store.recolhas(), places });

  return createActionCatalogue(
    companies,
    {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
      findConcurso: new FindConcursoUseCase({ lotes, places, listLotes }),
      setLoteCategoria: new SetLoteCategoriaUseCase({ lotes, categorias, places }),
    },
    {
      comment: new CommentUseCase({
        contexts,
        findLotes: new FindLotesUseCase({ lotes, places }),
        places,
        newId: () => crypto.randomUUID(),
      }),
      cite: new CiteUseCase({
        contexts,
        concursos: new GetCitableConcursoUseCase({ lotes, places }),
        newId: () => crypto.randomUUID(),
      }),
    },
  );
}

async function run(
  calls: readonly ToolCall[],
  options: Pick<GuardedToolsOptions, "mode" | "allowedKinds">,
) {
  const companies = new InMemoryCompanyRepositorySpy([company]);
  const categorias = new InMemoryLoteCategoriaRepositorySpy();
  const contexts = new InMemoryContextItemRepositorySpy();
  const catalogue = catalogueWith(companies, categorias, contexts);

  const tools = new GuardedTools({
    ...options,
    catalogue,
    view: DiscoveryView.initial(),
    unsent: contexts,
    context: {
      company,
      actor: { kind: "person", userId: "person-1" },
      now: winterInstant(2, 12, 10, 0),
    },
    maxActions: MAX_ACTIONS,
    subrequestLimit: Number.MAX_SAFE_INTEGER,
  });

  for (const call of calls) await tools.call(call.action, call.input);

  return {
    tools,
    writes: [
      ...companies.callsTo("save"),
      ...categorias.callsTo("set"),
      ...categorias.callsTo("remove"),
    ],
    dataSteps: tools.steps().filter((step) => catalogue.get(step.action)?.kind === "data"),
  };
}

const catalogue = catalogueWith(
  new InMemoryCompanyRepositorySpy([company]),
  new InMemoryLoteCategoriaRepositorySpy(),
);

const calls = fc.array(toolCallArbitrary(generators), { maxLength: 25 });

const allKinds = ["read", "view", "context", "data"] as const;

const changesDisabled = fc.constantFrom<Pick<GuardedToolsOptions, "mode" | "allowedKinds">>(
  { mode: "off", allowedKinds: allKinds },
  { mode: "confirm", allowedKinds: ["read", "view", "context"] },
);

describe("the assistant tool guard", () => {
  it("has a hand-written generator for every catalogue action", () => {
    assertGeneratorsComplete(
      catalogue.list().map((entry) => entry.name),
      generators,
    );
  });

  it("fails when a catalogue action has no generator", () => {
    expect(() => assertGeneratorsComplete(["newAction"], {})).toThrow(/Missing: newAction/);
  });

  it("generates input that every action accepts", () => {
    const rejected = catalogue
      .list()
      .filter((entry) =>
        fc
          .sample(generators[entry.name]!, { seed: 583, numRuns: 100 })
          .every((input) => !entry.inputSchema.safeParse(input).success),
      );

    expect(rejected.map((entry) => entry.name)).toEqual([]);
  });

  it("never runs a data change when changes are off or not allowed", async () => {
    await fc.assert(
      fc.asyncProperty(calls, changesDisabled, async (generated, options) => {
        const { tools, writes, dataSteps } = await run(generated, options);

        expect(writes).toEqual([]);
        expect(tools.hasPendingConfirmation()).toBe(false);
        expect(
          dataSteps.filter(
            (step) => step.reason !== "dataChangesOff" && step.reason !== "actionLimit",
          ),
        ).toEqual([]);
      }),
    );
  });

  it("never writes a data change before confirmation", async () => {
    await fc.assert(
      fc.asyncProperty(calls, async (generated) => {
        const { writes, dataSteps } = await run(generated, {
          mode: "confirm",
          allowedKinds: allKinds,
        });

        expect(writes).toEqual([]);
        expect(dataSteps.filter((step) => step.outcome === "applied")).toEqual([]);
      }),
    );
  });

  it("never runs more actions than the limit", async () => {
    const long = fc.array(toolCallArbitrary(generators), {
      minLength: MAX_ACTIONS + 1,
      maxLength: 25,
      size: "max",
    });

    await fc.assert(
      fc.asyncProperty(long, async (generated) => {
        const { tools } = await run(generated, { mode: "confirm", allowedKinds: allKinds });

        expect(tools.actionsRun()).toBeLessThanOrEqual(MAX_ACTIONS);
        expect(
          tools
            .steps()
            .slice(MAX_ACTIONS)
            .filter((step) => step.reason !== "actionLimit"),
        ).toEqual([]);
      }),
    );
  });
});
