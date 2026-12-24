import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/assistant/assistant-limits.feature";
import {
  AssistantUnavailable,
  ScriptedAssistantRuntime,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { DiscoveryView, viewDtoOf } from "../../../src/shared/modules/discovery/discovery.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import {
  ANA_ID,
  type AssistantStore,
  BRUNO_ID,
  DatabaseAssistantStore,
  MemoryAssistantStore,
  type World,
  askAna,
  askThroughControlledAiSdk,
  at10,
  contextFor,
  defaultCompany,
  ensureSeeded,
  makeSendUseCase,
  getConversationOf,
} from "../../support/assistantWorld.js";
import {
  answersEverySearchThenCountsThem,
  overloadedEveryTime,
  unavailableModelResponses,
} from "../../support/controlledModelResponses.js";

function bind(createStore: () => Promise<AssistantStore>) {
  let store: AssistantStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  const addConcurso = (world: World, titulo: string, concelho: string, freguesia: string) => {
    world.concursos.push({
      titulo,
      texto: `Anúncio público de ${titulo}.`,
      publicationDate: "2026-12-02",
      distrito: "Leiria",
      concelho,
      freguesia,
    });
  };

  const assistantAnswer = (world: World) => {
    if (world.lastResult === undefined) throw new Error("No request was sent.");

    if (world.lastResult.isOk) return world.lastResult.value.message.reply;

    expect(world.lastResult.error).toBeInstanceOf(AssistantUnavailable);

    return world.lastResult.error.message;
  };

  const conversationOfAna = async (world: World) =>
    (await getConversationOf(world).execute(contextFor(world, ANA_ID))).getOrThrow();

  const askAs = async (world: World, userId: string, text: string) => {
    await ensureSeeded(world);

    world.lastResult = await makeSendUseCase(world).execute(contextFor(world, userId), {
      text,
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });
  };

  const acceptedAndModelCalled = (world: World) => {
    expect(world.lastResult?.isOk).toBe(true);
    expect(world.runtime.calls).toHaveLength(1);
  };

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      (): World => {
        if (store === undefined) throw new Error("Assistant store was not initialized.");

        return {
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
      },
    )
    .scenario(
      "Quando o modelo não responde, o assistente diz o motivo e a conversa não guarda o pedido",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem o concurso «Mercado Municipal de Pombal» publicado em 02/12/2026")(
      (world: World) => addConcurso(world, "Mercado Municipal de Pombal", "Pombal", "Todas"),
    )
    .and("que o modelo do assistente responde com «<motivo do modelo>»")(
      (world: World, { rawExample }) => {
        world.controlledResponder = unavailableModelResponses.get(rawExample["motivo do modelo"]!);

        if (world.controlledResponder === undefined) {
          throw new Error(`No controlled response for «${rawExample["motivo do modelo"]!}».`);
        }
      },
    )
    .when("a Ana pergunta ao assistente «o que há hoje até 30 km?»")((world: World) =>
      askThroughControlledAiSdk(world, "o que há hoje até 30 km?"),
    )
    .then("a resposta do assistente é «<resposta>»")((world: World, { rawExample }) => {
      expect(assistantAnswer(world)).toBe(rawExample["resposta"]);
    })
    .and("a conversa da Ana continua vazia")(async (world: World) => {
      expect((await conversationOfAna(world)).messages).toHaveLength(0);
    })
    .scenario(
      "Uma falha antes de qualquer ação repete o pedido ao modelo uma vez e depois diz que não está disponível",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o modelo do assistente responde «sobrecarregado» a todos os pedidos")(
      (world: World) => {
        world.controlledResponder = overloadedEveryTime;
      },
    )
    .when("a Ana pergunta ao assistente «o que há hoje até 30 km?»")((world: World) =>
      askThroughControlledAiSdk(world, "o que há hoje até 30 km?"),
    )
    .then("o modelo do assistente recebeu 2 pedidos")((world: World) => {
      expect(world.controlledSeen?.count).toBe(2);
    })
    .and("a resposta do assistente é «O assistente não está disponível agora.»")((world: World) => {
      expect(assistantAnswer(world)).toBe("O assistente não está disponível agora.");
    })
    .and("a conversa da Ana continua vazia")(async (world: World) => {
      expect((await conversationOfAna(world)).messages).toHaveLength(0);
    })
    .scenario(
      "Ao chegar ao limite de 10 ações, a resposta diz o que foi feito e o que ficou por fazer",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem o concurso «Escola Básica de Marrazes» publicado em 02/12/2026")(
      (world: World) =>
        addConcurso(
          world,
          "Escola Básica de Marrazes",
          "Leiria",
          "União das freguesias de Marrazes e Barosa",
        ),
    )
    .and("que o modelo do assistente tenta executar 11 pesquisas seguidas")((world: World) => {
      world.controlledResponder = answersEverySearchThenCountsThem(11);
    })
    .when("a Ana pergunta ao assistente «pesquisa várias vezes»")((world: World) =>
      askThroughControlledAiSdk(world, "pesquisa várias vezes"),
    )
    .then("o 11.º passo fica recusado com o motivo «actionLimit»")((world: World) => {
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      const { steps } = world.lastResult.value.message;

      expect(steps).toHaveLength(11);
      expect(steps.slice(0, 10).every((step) => step.outcome === "applied")).toBe(true);
      expect(steps[10]).toMatchObject({
        action: "searchLotes",
        outcome: "refused",
        reason: "actionLimit",
      });
    })
    .and("a resposta do assistente diz que fez 10 pesquisas")((world: World) => {
      expect(assistantAnswer(world)).toContain("Fiz 10 pesquisas");
    })
    .and("a resposta do assistente diz que a 11.ª pesquisa ficou por fazer")((world: World) => {
      expect(assistantAnswer(world)).toContain("A 11.ª pesquisa ficou por fazer");
    })
    .scenario("O limite diário conta só os pedidos de cada pessoa")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o limite diário de pedidos ao assistente é de 20")((world: World) => {
      world.dailyLimit = 20;
    })
    .and("que a Ana já fez 20 pedidos ao assistente hoje")((world: World) => {
      world.dailyUsageSeed = 20;
    })
    .when("o Bruno pergunta ao assistente «o que há hoje até 30 km?»")((world: World) =>
      askAs(world, BRUNO_ID, "o que há hoje até 30 km?"),
    )
    .then("o pedido do Bruno é aceite e o modelo do assistente é chamado para ele")(
      acceptedAndModelCalled,
    )
    .scenario("O limite diário recomeça à meia-noite de Lisboa")
    .given("que o limite diário de pedidos ao assistente é de 20")((world: World) => {
      world.dailyLimit = 20;
    })
    .and("que a Ana fez 20 pedidos ao assistente em 02/12/2026")((world: World) => {
      world.dailyUsageSeed = 20;
    })
    .and("que são 00:05 de 03/12/2026, hora de Lisboa")((world: World) => {
      world.now = winterInstant(3, 12, 0, 5);
    })
    .when("a Ana pergunta ao assistente «o que há hoje até 30 km?»")((world: World) =>
      askAna(world, "o que há hoje até 30 km?"),
    )
    .then("o pedido da Ana é aceite e o modelo do assistente é chamado para ela")(
      acceptedAndModelCalled,
    )
    .scenario(
      "No verão, o limite diário recomeça à meia-noite de Lisboa, quando em UTC ainda é o dia anterior",
    )
    .given("que o limite diário de pedidos ao assistente é de 20")((world: World) => {
      world.dailyLimit = 20;
    })
    .and("que a Ana fez 20 pedidos ao assistente em 14/07/2026")((world: World) => {
      world.dailyUsageSeed = 20;
      world.dailyUsageDay = "2026-07-14";
    })
    .and("que são 00:05 de 15/07/2026, hora de Lisboa, e 23:05 de 14/07/2026 em UTC")(
      (world: World) => {
        world.now = new Date(Date.UTC(2026, 6, 14, 23, 5));
      },
    )
    .when("a Ana pergunta ao assistente «o que há hoje até 30 km?»")((world: World) =>
      askAna(world, "o que há hoje até 30 km?"),
    )
    .then("o pedido da Ana é aceite e o modelo do assistente é chamado para ela")(
      acceptedAndModelCalled,
    )
    .run({ includeTags: ["@backend"] });
}

describe("In-memory assistant repositories", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("Drizzle assistant repositories (cairn_web)", () => {
  bind(() => DatabaseAssistantStore.create());
});
