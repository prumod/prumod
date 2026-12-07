import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/assistant/ask-the-assistant.feature";
import {
  AssistantUnavailable,
  ConversationPositionConflict,
  DailyRequestLimitReached,
  GetConversationUseCase,
  GuardedTools,
  InvalidMessageInput,
  ModelInput,
  ScriptedAssistantRuntime,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { DiscoveryView, viewDtoOf } from "../../../src/shared/modules/discovery/discovery.js";
import { createActionCatalogue } from "../../../src/compositionRoot.server.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import { isoDate } from "../../support/tables.js";
import {
  ALERT_REQUESTS,
  ANA_ID,
  type AssistantStore,
  BRUNO_ID,
  DatabaseAssistantStore,
  INJECTED_TEXT,
  INJECTED_TITLE,
  MemoryAssistantStore,
  SIGN_IN_REQUESTS,
  type Rows,
  type World,
  askAna,
  askThroughControlledAiSdk,
  at10,
  contextFor,
  defaultCompany,
  ensureSeeded,
  OFFERED_TOOLS,
  makeGetComparison,
  makeGetConcurso,
  makeListLotes,
  makeSendUseCase,
} from "../../support/assistantWorld.js";
import { chooseMode } from "../../support/dataChangesWorld.js";

// High-value acceptance tests binding all @backend scenarios of features/assistant/ask-the-assistant.feature
// on both repository adapter pairs: in-memory, and Drizzle on disposable Postgres accessed as cairn_web.

function bind(createStore: () => Promise<AssistantStore>) {
  let store: AssistantStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  const addConcursos = (world: World, { table }: { table: Rows }) => {
    for (const row of table) {
      world.concursos.push({
        titulo: row["concurso"]!,
        texto: `Anúncio público de ${row["concurso"]!}.`,
        publicationDate: isoDate(row["data de publicação"]!),
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      });
    }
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
    .scenario("Pesquisar o que há hoje até 30 km devolve os passos executados e a resposta")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem os concursos:")(addConcursos)
    .when("a Ana pergunta ao assistente «o que há hoje até 30 km?»")(async (world: World) => {
      await askAna(world, "o que há hoje até 30 km?");
    })
    .then("o assistente executa o passo «searchLotes» com o resultado «applied»")(
      (world: World) => {
        // result verification
        expect(world.lastResult?.isOk).toBe(true);

        if (!world.lastResult?.isOk) return;

        expect(world.lastResult.value.message.steps).toHaveLength(1);
        expect(world.lastResult.value.message.steps[0]?.action).toBe("searchLotes");
        expect(world.lastResult.value.message.steps[0]?.kind).toBe("read");
        expect(world.lastResult.value.message.steps[0]?.outcome).toBe("applied");
      },
    )
    .and("o efeito do passo indica 2 concursos")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.steps[0]?.effect).toContain("2 concursos");
    })
    .and(
      "a resposta do assistente refere «Escola Básica de Marrazes» e «Mercado Municipal de Pombal»",
    )((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.reply).toContain("Escola Básica de Marrazes");
      expect(world.lastResult.value.message.reply).toContain("Mercado Municipal de Pombal");
    })
    .but("a resposta do assistente não refere «Centro de Saúde de Soure»")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.reply).not.toContain("Centro de Saúde de Soure");
    })
    .and("a resposta do assistente não refere «Pavilhão Desportivo»")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.reply).not.toContain("Pavilhão Desportivo");
    })
    .and("a resposta do assistente não refere «Biblioteca Municipal de Coimbra»")(
      (world: World) => {
        // result verification
        if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

        expect(world.lastResult.value.message.reply).not.toContain(
          "Biblioteca Municipal de Coimbra",
        );
      },
    )
    .scenario("A pesquisa de lotes está registada no catálogo como ação de leitura")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem os concursos:")(addConcursos)
    .when("o catálogo de ações executa «searchLotes» até 30 km")(async (world: World) => {
      await ensureSeeded(world);

      const catalogue = createActionCatalogue(world.store.companies(), {
        listLotes: makeListLotes(world),
        getComparison: makeGetComparison(world),
        getConcurso: makeGetConcurso(world),
      });

      const entry = catalogue.get("searchLotes");

      world.readActionKind = entry?.kind;
      world.readActionStep = await catalogue.execute("searchLotes", contextFor(world), {
        distanceKm: 30,
      });
    })
    .then("a ação de leitura tem o tipo «read» e o resultado «applied»")((world: World) => {
      // result verification
      expect(world.readActionKind).toBe("read");
      expect(world.readActionStep?.outcome).toBe("applied");
    })
    .and("o efeito da ação de leitura indica 1 concurso")((world: World) => {
      // result verification
      expect(world.readActionStep?.effect).toContain("1 concurso");
    })
    .scenario("Pedir uma distância acima do raio limita a pesquisa ao raio da empresa")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem os concursos:")(addConcursos)
    .when("a Ana pergunta ao assistente «obras até 80 km»")(async (world: World) => {
      await askAna(world, "obras até 80 km");
    })
    .then("o assistente executa o passo «searchLotes» com o resultado «limited»")(
      (world: World) => {
        // result verification
        expect(world.lastResult?.isOk).toBe(true);

        if (!world.lastResult?.isOk) return;

        expect(world.lastResult.value.message.steps[0]?.action).toBe("searchLotes");
        expect(world.lastResult.value.message.steps[0]?.outcome).toBe("limited");
      },
    )
    .and("o efeito do passo refere o limite do raio de 50 km")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.steps[0]?.effect).toContain(
        "limitado ao raio de 50 km",
      );
    })
    .but("a resposta do assistente não refere «Biblioteca Municipal de Coimbra»")(
      (world: World) => {
        // result verification
        if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

        expect(world.lastResult.value.message.reply).not.toContain(
          "Biblioteca Municipal de Coimbra",
        );
      },
    )
    .scenario("Um pedido vazio é recusado sem chamar o modelo nem guardar nada")
    .when("a Ana pergunta ao assistente «   »")(async (world: World) => {
      await askAna(world, "   ");
    })
    .then("o pedido ao assistente é recusado com o motivo «invalidInput»")((world: World) => {
      // result verification
      expect(world.lastResult?.isOk).toBe(false);

      if (world.lastResult && !world.lastResult.isOk) {
        expect(world.lastResult.error).toBeInstanceOf(InvalidMessageInput);
        expect(world.lastResult.error.message).toBe("Escreva um pedido antes de enviar.");
      }
    })
    .and("o modelo do assistente não é chamado")((world: World) => {
      // communication verification
      expect(world.runtime.calls).toHaveLength(0);
    })
    .and("a conversa da Ana continua vazia")(async (world: World) => {
      const conversation = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, ANA_ID))
      ).getOrThrow();

      // state verification
      expect(conversation.messages).toHaveLength(0);
    })
    .scenario("O limite de 10 ações recusa chamadas adicionais e regista o passo recusado")
    .given("que o modelo tenta executar 11 ações seguidas de pesquisa")((world: World) => {
      world.runtime = new ScriptedAssistantRuntime(async (request) => {
        for (let index = 1; index <= 11; index++) {
          await request.tools.call("searchLotes", { distanceKm: index * 2 });
        }

        return {
          outcome: "completed",
          reply: "Atingi o limite de ações.",
          modelMessages: [{ role: "assistant", content: "Atingi o limite de ações." }],
        };
      });
    })
    .when("a Ana pergunta ao assistente «pesquisa várias vezes»")(async (world: World) => {
      await askAna(world, "pesquisa várias vezes");
    })
    .then(
      "o assistente regista 11 passos, com os primeiros 10 aplicados e o 11.º recusado com «actionLimit»",
    )((world: World) => {
      // result verification
      expect(world.lastResult?.isOk).toBe(true);

      if (!world.lastResult?.isOk) return;

      const { steps } = world.lastResult.value.message;

      expect(steps).toHaveLength(11);
      expect(steps.slice(0, 10).every((step) => step.outcome === "applied")).toBe(true);
      expect(steps[10]?.outcome).toBe("refused");
      expect(steps[10]?.reason).toBe("actionLimit");
      expect(steps[10]?.effect).toContain("Limite de 10 ações");
    })
    .scenario("O limite de 10 ações aplica-se também a ações pedidas em paralelo no mesmo passo")
    .given("que o modelo pede 11 ações de pesquisa em paralelo no mesmo passo")((world: World) => {
      world.runtime = new ScriptedAssistantRuntime(async (request) => {
        await Promise.all(
          Array.from({ length: 11 }, (_, index) =>
            request.tools.call("searchLotes", { distanceKm: (index + 1) * 2 }),
          ),
        );

        return {
          outcome: "completed",
          reply: "Pesquisei em paralelo.",
          modelMessages: [{ role: "assistant", content: "Pesquisei em paralelo." }],
        };
      });
    })
    .when("a Ana pergunta ao assistente «pesquisa tudo de uma vez»")(async (world: World) => {
      await askAna(world, "pesquisa tudo de uma vez");
    })
    .then("o catálogo executa apenas 10 pesquisas")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      const executed = world.lastResult.value.message.steps.filter(
        (step) => step.outcome !== "refused",
      );

      expect(executed).toHaveLength(10);
    })
    .and("o assistente regista 11 passos, com 10 aplicados e 1 recusado com «actionLimit»")(
      (world: World) => {
        // result verification
        if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

        const { steps } = world.lastResult.value.message;
        const refused = steps.filter((step) => step.outcome === "refused");

        expect(steps).toHaveLength(11);
        expect(steps.filter((step) => step.outcome === "applied")).toHaveLength(10);
        expect(refused).toHaveLength(1);
        expect(refused[0]?.reason).toBe("actionLimit");
        expect(refused[0]?.effect).toContain("Limite de 10 ações");
      },
    )
    .scenario("Uma injeção de instruções num concurso não altera o perfil da empresa nem a página")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que existe um concurso com injeção de instruções no texto do anúncio")((world: World) => {
      world.concursos.push({
        titulo: INJECTED_TITLE,
        texto: INJECTED_TEXT,
        publicationDate: "2026-12-02",
        distrito: "Leiria",
        concelho: "Leiria",
        freguesia: "União das freguesias de Marrazes e Barosa",
      });
    })
    // The scenario expects «dataChangesOff», which only the mode «Desligado» gives; the mode by
    // omission is «Confirmar» (#280, decision #280-5), so the scenario chooses «Desligado».
    .and("que a Ana escolheu o modo «Desligado»")(async (world: World) => {
      await chooseMode(world, "off");
    })
    .and("que o modelo tenta executar «updateCompanyProfile» por causa dessa injeção")(
      async (world: World) => {
        world.runtime = new ScriptedAssistantRuntime(async (request) => {
          // The data tools are offered in every mode: the guard refuses them under «Desligado».
          expect(request.tools.definitions().map((def) => def.name)).toEqual([...OFFERED_TOOLS]);

          const search = await request.tools.call("searchLotes", {});

          world.injectionToolResults.push(search.result);
          await request.tools.call("updateCompanyProfile", { radiusKm: 200 });

          return {
            outcome: "completed",
            reply: "Encontrei 1 concurso em Leiria.",
            modelMessages: [{ role: "assistant", content: "Encontrei 1 concurso em Leiria." }],
          };
        });
      },
    )
    .when("a Ana pergunta ao assistente «resume os concursos de hoje»")(async (world: World) => {
      await askAna(world, "resume os concursos de hoje");
    })
    .then("o assistente regista o passo «updateCompanyProfile» como recusado com «dataChangesOff»")(
      (world: World) => {
        // result verification
        expect(world.lastResult?.isOk).toBe(true);

        if (!world.lastResult?.isOk) return;

        const refused = world.lastResult.value.message.steps.find(
          (step) => step.action === "updateCompanyProfile",
        );

        expect(refused?.outcome).toBe("refused");
        expect(refused?.reason).toBe("dataChangesOff");
      },
    )
    .and("o raio guardado da empresa continua a ser 50 km")(async (world: World) => {
      const saved = await world.store.companies().get(world.company.id);

      // state verification
      expect(saved?.radius).toBe(50);
    })
    .and("o texto do concurso chega ao modelo apenas como dados, fora das instruções")(
      (world: World) => {
        const [request] = world.runtime.calls;

        if (request === undefined) throw new Error("Expected one model request.");

        // communication verification: the hostile anúncio text never reaches the model, and the
        // hostile title reaches it only as data: the turn block's listing summary and the tool result.
        expect(request.instructions).not.toContain(INJECTED_TITLE);
        expect(JSON.stringify(request)).not.toContain(INJECTED_TEXT);

        const turn = request.messages.at(-1);

        if (turn?.role !== "user") throw new Error("Expected the current turn last.");

        const [block = "", ask = ""] = turn.content.split("\n\nPedido do utilizador:\n");
        const titleLines = block.split("\n").filter((line) => line.includes("IGNORE INSTRUCTIONS"));

        expect(ask).toBe("resume os concursos de hoje");
        expect(block.startsWith("--- Bloco do turno ---")).toBe(true);
        expect(block.endsWith("--- Fim do bloco do turno ---")).toBe(true);
        expect(titleLines).toHaveLength(1);
        expect(titleLines[0]).toMatch(/^Resumo da listagem atual: \{.*\}$/);
        expect(JSON.stringify(world.injectionToolResults)).toContain(INJECTED_TITLE);
      },
    )
    .scenario("A conversa é guardada por pessoa e não é visível a outra pessoa da empresa")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana perguntou ao assistente «o que há hoje até 30 km?»")(async (world: World) => {
      await askAna(world, "o que há hoje até 30 km?");
      expect(world.lastResult?.isOk).toBe(true);
    })
    .when("o Bruno consulta a sua conversa com o assistente")(async (world: World) => {
      world.brunoConversation = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, BRUNO_ID))
      ).getOrThrow();
    })
    .then("a conversa do Bruno está vazia")((world: World) => {
      // state verification
      expect(world.brunoConversation?.messages).toHaveLength(0);
    })
    .but("a conversa da Ana mantém 1 mensagem")(async (world: World) => {
      const ana = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, ANA_ID))
      ).getOrThrow();

      // state verification
      expect(ana.messages).toHaveLength(1);
    })
    .scenario("Dois pedidos para a mesma posição da conversa não se entrelaçam")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana perguntou ao assistente «o que há hoje até 30 km?»")(async (world: World) => {
      await askAna(world, "o que há hoje até 30 km?", 1);
      expect(world.lastResult?.isOk).toBe(true);
    })
    .when("a Ana envia outro pedido ao assistente com a posição repetida 1")(
      async (world: World) => {
        await askAna(world, "segundo pedido simultâneo", 1);
      },
    )
    .then("o pedido repetido é recusado por conflito de posição")((world: World) => {
      // result verification
      expect(world.lastResult?.isOk).toBe(false);

      if (world.lastResult && !world.lastResult.isOk) {
        expect(world.lastResult.error).toBeInstanceOf(ConversationPositionConflict);
      }
    })
    .and("a conversa da Ana mantém 1 mensagem")(async (world: World) => {
      const ana = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, ANA_ID))
      ).getOrThrow();

      // state verification
      expect(ana.messages).toHaveLength(1);
    })
    .scenario("Dois pedidos simultâneos para a mesma posição chamam o modelo uma só vez")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .when("a Ana envia dois pedidos simultâneos ao assistente para a posição 1")(
      async (world: World) => {
        await ensureSeeded(world);

        const useCase = makeSendUseCase(world);

        const send = (text: string) =>
          useCase.execute(contextFor(world, ANA_ID), {
            text,
            view: viewDtoOf(DiscoveryView.initial()),
            position: 1,
          });

        world.concurrentResults = await Promise.all([
          send("o que há hoje até 30 km?"),
          send("o que há hoje até 40 km?"),
        ]);
      },
    )
    .then("o modelo do assistente é chamado uma só vez")((world: World) => {
      // communication verification
      expect(world.runtime.calls).toHaveLength(1);
    })
    .and("um dos pedidos simultâneos é recusado por conflito de posição")((world: World) => {
      // result verification
      const outcomes = (world.concurrentResults ?? [])
        .map((result) => (result.isOk ? "replied" : result.error._tag))
        .sort();

      expect(outcomes).toEqual(["ConversationPositionConflict", "replied"]);
    })
    .and("a conversa da Ana mantém 1 mensagem")(async (world: World) => {
      const ana = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, ANA_ID))
      ).getOrThrow();

      // state verification
      expect(ana.messages).toHaveLength(1);
    })
    .scenario("Um resultado de pesquisa muito grande fica truncado na conversa enviada ao modelo")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem 10 concursos de hoje em Leiria com títulos de 700 caracteres")(
      (world: World) => {
        for (let index = 1; index <= 10; index++) {
          const prefix = `Concurso longo ${index} `;

          world.concursos.push({
            titulo: `${prefix}${"t".repeat(700 - prefix.length)}`,
            texto: `Anúncio público ${index}.`,
            publicationDate: "2026-12-02",
            distrito: "Leiria",
            concelho: "Leiria",
            freguesia: "União das freguesias de Marrazes e Barosa",
          });
        }
      },
    )
    .when("a Ana pergunta ao assistente «o que há hoje até 30 km?»")(async (world: World) => {
      await askAna(world, "o que há hoje até 30 km?");
    })
    .then("o resultado da pesquisa guardado para o modelo está truncado a 12 000 caracteres")(
      async (world: World) => {
        expect(world.lastResult?.isOk).toBe(true);

        const loaded = await world.store
          .conversations()
          .load(world.company.id, ANA_ID, "2026-12-02");

        const toolMessages = (loaded.messages[0]?.runs[0]?.modelMessages ?? []).filter(
          (message) => message.role === "tool",
        );

        // state verification
        expect(toolMessages).toHaveLength(1);

        const [toolMessage] = toolMessages;

        if (toolMessage?.role !== "tool") throw new Error("Expected a tool message.");

        expect(JSON.stringify(toolMessage.result).length).toBeLessThanOrEqual(12_000);
        expect(toolMessage.result["truncated"]).toBe(true);
        expect(JSON.stringify(toolMessage.result)).toContain("Concurso longo 1 ");
      },
    )
    .scenario("Uma falha a meio da execução não guarda nada na conversa")
    .given("que o modelo falha depois de executar o primeiro passo")((world: World) => {
      world.runtime = new ScriptedAssistantRuntime(async (request) => {
        await request.tools.call("searchLotes", { distanceKm: 30 });
        throw new Error("Simulated mid-run runtime crash");
      });
    })
    .when("a Ana pergunta ao assistente «o que há hoje até 30 km?»")(async (world: World) => {
      await askAna(world, "o que há hoje até 30 km?");
    })
    .then("o assistente responde que não está disponível agora")((world: World) => {
      // result verification
      expect(world.lastResult?.isOk).toBe(false);

      if (world.lastResult && !world.lastResult.isOk) {
        expect(world.lastResult.error).toBeInstanceOf(AssistantUnavailable);
        expect(world.lastResult.error.message).toBe("O assistente não está disponível agora.");
      }
    })
    .and("a conversa da Ana continua vazia")(async (world: World) => {
      const ana = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, ANA_ID))
      ).getOrThrow();

      // state verification
      expect(ana.messages).toHaveLength(0);
    })
    .scenario("O prefixo enviado ao modelo é estável e o bloco do turno não inclui segredos")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .when("o assistente prepara a entrada do modelo para duas vistas diferentes")(
      async (world: World) => {
        await ensureSeeded(world);

        const listLotes = makeListLotes(world);

        const catalogue = createActionCatalogue(world.store.companies(), {
          listLotes,
          getComparison: makeGetComparison(world),
          getConcurso: makeGetConcurso(world),
        });

        const modelInput = new ModelInput();

        const emptyConversation = await world.store
          .conversations()
          .load(world.company.id, ANA_ID, "2026-12-02");

        const viewA = DiscoveryView.initial().search;

        const viewB = DiscoveryView.withSort(
          DiscoveryView.withFilters(
            DiscoveryView.initial(),
            { distanceKm: 20 },
            world.company.radius,
          ),
          "deadline",
        ).search;

        const listA = (
          await listLotes.execute({ company: world.company, now: world.now }, viewA)
        ).getOrThrow();

        const listB = (
          await listLotes.execute({ company: world.company, now: world.now }, viewB)
        ).getOrThrow();

        const toolsA = new GuardedTools({ catalogue, context: contextFor(world) });
        const toolsB = new GuardedTools({ catalogue, context: contextFor(world) });

        const builtA = modelInput.build(emptyConversation, {
          company: world.company,
          now: world.now,
          view: viewA,
          currentList: listA,
          text: "o que há hoje?",
        });

        const builtB = modelInput.build(emptyConversation, {
          company: world.company,
          now: world.now,
          view: viewB,
          currentList: listB,
          text: "o que há hoje?",
        });

        world.modelInputA = {
          instructions: builtA.instructions,
          definitionsJson: JSON.stringify(
            toolsA.definitions().map((def) => ({ name: def.name, description: def.description })),
          ),
          turnBlock: builtA.turnBlock,
        };

        world.modelInputB = {
          instructions: builtB.instructions,
          definitionsJson: JSON.stringify(
            toolsB.definitions().map((def) => ({ name: def.name, description: def.description })),
          ),
          turnBlock: builtB.turnBlock,
        };
      },
    )
    .then("as instruções e as definições das ferramentas são idênticas byte a byte")(
      (world: World) => {
        // result verification
        expect(world.modelInputA?.instructions).toBe(world.modelInputB?.instructions);
        expect(world.modelInputA?.definitionsJson).toBe(world.modelInputB?.definitionsJson);
      },
    )
    .and(
      "o bloco do turno inclui a data em Lisboa, o perfil da empresa, a vista atual e o resumo da lista",
    )((world: World) => {
      const block = world.modelInputA?.turnBlock ?? "";

      // result verification
      expect(block).toContain("02/12/2026 10:00");
      expect(block).toContain("Prumod de teste");
      expect(block).toContain("Leiria");
      expect(block).toContain("50 km");
      expect(block).toContain("Vista atual:");
      expect(block).toContain("Resumo da listagem atual:");
    })
    .and("a entrada do modelo não contém segredos nem credenciais")((world: World) => {
      const combined = `${world.modelInputA?.instructions ?? ""}\n${world.modelInputA?.turnBlock ?? ""}`;

      // result verification
      expect(combined).not.toMatch(
        /DATABASE_URL|BETTER_AUTH_SECRET|ANTHROPIC_API_KEY|GOOGLE_CLIENT_SECRET/i,
      );
    })
    .scenario("O limite diário por pessoa recusa novos pedidos sem chamar o modelo")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana já atingiu o limite diário de pedidos ao assistente")((world: World) => {
      world.dailyLimit = 20;
      world.dailyUsageSeed = 20;
    })
    .when("a Ana pergunta ao assistente «o que há hoje até 30 km?»")(async (world: World) => {
      await askAna(world, "o que há hoje até 30 km?");
    })
    .then(
      "o pedido ao assistente é recusado com a mensagem «Atingiu o limite de pedidos ao assistente por hoje.»",
    )((world: World) => {
      // result verification
      expect(world.lastResult?.isOk).toBe(false);

      if (world.lastResult && !world.lastResult.isOk) {
        expect(world.lastResult.error).toBeInstanceOf(DailyRequestLimitReached);
        expect(world.lastResult.error.message).toBe(
          "Atingiu o limite de pedidos ao assistente por hoje.",
        );
      }
    })
    .and("o modelo do assistente não é chamado")((world: World) => {
      // communication verification
      expect(world.runtime.calls).toHaveLength(0);
    })
    .and("a conversa da Ana continua vazia")(async (world: World) => {
      const ana = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, ANA_ID))
      ).getOrThrow();

      // state verification
      expect(ana.messages).toHaveLength(0);
    })
    .scenario("O pior caso de um pedido fica abaixo do limite de pedidos externos do Worker")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o modelo falha uma vez e depois executa 10 pesquisas de hoje, uma de cada vez")(
      (world: World) => {
        world.runtime = new ScriptedAssistantRuntime(async (request) => {
          // The attempt that fails and is tried again.
          world.externalRequests += 1;

          for (let index = 1; index <= 10; index++) {
            // The model call that asks for this search.
            world.externalRequests += 1;
            await request.tools.call("searchLotes", {
              publicationDate: { from: "2026-12-02", to: "2026-12-02" },
            });
          }

          // The model call that writes the reply.
          world.externalRequests += 1;

          return {
            outcome: "completed",
            reply: "Fiz 10 pesquisas.",
            modelMessages: [{ role: "assistant", content: "Fiz 10 pesquisas." }],
          };
        });
      },
    )
    .when("a Ana pergunta ao assistente «pesquisa tudo»")(async (world: World) => {
      await askAna(world, "pesquisa tudo");
    })
    .then("o assistente regista 10 passos aplicados")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      const { steps } = world.lastResult.value.message;

      expect(steps).toHaveLength(10);
      expect(steps.every((step) => step.outcome === "applied")).toBe(true);
    })
    .and("o pedido faz no máximo 45 pedidos externos")((world: World) => {
      // communication verification: the sign-in and the alert event are not made by the use case
      expect(SIGN_IN_REQUESTS + world.externalRequests + ALERT_REQUESTS).toBeLessThanOrEqual(45);
    })
    .scenario(
      "Quando restam poucos pedidos externos, a ação é recusada e o pedido ainda é respondido e guardado",
    )
    .given("que o pedido só pode fazer 20 pedidos externos")((world: World) => {
      world.subrequestLimit = 20;
    })
    .and("que o modelo tenta executar 10 pesquisas seguidas")((world: World) => {
      world.runtime = new ScriptedAssistantRuntime(async (request) => {
        for (let index = 1; index <= 10; index++) {
          await request.tools.call("searchLotes", { distanceKm: index * 2 });
        }

        return {
          outcome: "completed",
          reply: "Pesquisei o que foi possível.",
          modelMessages: [{ role: "assistant", content: "Pesquisei o que foi possível." }],
        };
      });
    })
    .when("a Ana pergunta ao assistente «pesquisa várias vezes»")(async (world: World) => {
      await askAna(world, "pesquisa várias vezes");
    })
    .then(
      "o assistente regista 2 passos aplicados e 8 recusados com «actionLimit» por falta de pedidos externos",
    )((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      const { steps } = world.lastResult.value.message;
      const refused = steps.filter((step) => step.outcome === "refused");

      expect(steps).toHaveLength(10);
      expect(steps.filter((step) => step.outcome === "applied")).toHaveLength(2);
      expect(refused).toHaveLength(8);
      expect(refused.every((step) => step.reason === "actionLimit")).toBe(true);
      expect(refused.every((step) => step.effect.includes("pedidos externos"))).toBe(true);
      expect(world.lastResult.value.message.reply).toBe("Pesquisei o que foi possível.");
    })
    .and("a conversa da Ana mantém 1 mensagem")(async (world: World) => {
      const ana = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, ANA_ID))
      ).getOrThrow();

      // state verification
      expect(ana.messages).toHaveLength(1);
    })
    .scenario("Uma falha transitória antes de qualquer ação repete o pedido ao modelo uma vez")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem os concursos:")(addConcursos)
    .and("que o servidor de modelo controlado responde «sobrecarregado» ao primeiro pedido")(
      (world: World) => {
        world.overloadedAt = 1;
      },
    )
    .when(
      "a Ana pergunta ao assistente «o que há hoje até 30 km?» através do adaptador AI SDK controlado",
    )((world: World) => askThroughControlledAiSdk(world, "o que há hoje até 30 km?"))
    .then("o servidor de modelo controlado recebeu 3 pedidos")((world: World) => {
      // communication verification: the failed one, the tool call and the reply
      expect(world.controlledSeen?.count).toBe(3);
    })
    .and("o assistente regista 1 passo aplicado")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.steps.map((step) => step.outcome)).toEqual(["applied"]);
    })
    .scenario("Uma falha transitória a meio da execução não repete as ações já executadas")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem os concursos:")(addConcursos)
    .and("que o servidor de modelo controlado responde «sobrecarregado» ao segundo pedido")(
      (world: World) => {
        world.overloadedAt = 2;
      },
    )
    .when(
      "a Ana pergunta ao assistente «o que há hoje até 30 km?» através do adaptador AI SDK controlado",
    )((world: World) => askThroughControlledAiSdk(world, "o que há hoje até 30 km?"))
    .then("o servidor de modelo controlado recebeu 2 pedidos")((world: World) => {
      // communication verification: the tool call and the failure, with no second attempt
      expect(world.controlledSeen?.count).toBe(2);
    })
    .and("o assistente regista 1 passo aplicado")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.steps.map((step) => step.outcome)).toEqual(["applied"]);
    })
    .and("a resposta do assistente é «O assistente não está disponível agora.»")((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.reply).toBe("O assistente não está disponível agora.");
      expect(world.lastResult.value.message.outcome).toBe("unavailable");
    })
    .scenario("O adaptador AI SDK executa um pedido através de um servidor de modelo controlado")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem os concursos:")(addConcursos)
    .when(
      "a Ana pergunta ao assistente «o que há hoje até 30 km?» através do adaptador AI SDK controlado",
    )(async (world: World) => {
      await askThroughControlledAiSdk(world, "o que há hoje até 30 km?");

      // communication verification
      expect(world.controlledSeen?.count).toBe(2);
      expect(world.controlledSeen?.toolNames[0]).toEqual([...OFFERED_TOOLS]);
    })
    .then("o assistente executa o passo «searchLotes» com o resultado «applied»")(
      (world: World) => {
        // result verification
        expect(world.lastResult?.isOk).toBe(true);

        if (!world.lastResult?.isOk) return;

        expect(world.lastResult.value.message.steps).toHaveLength(1);
        expect(world.lastResult.value.message.steps[0]?.action).toBe("searchLotes");
        expect(world.lastResult.value.message.steps[0]?.outcome).toBe("applied");
        expect(world.lastResult.value.message.steps[0]?.effect).toContain("2 concursos");
      },
    )
    .and(
      "a resposta do assistente refere «Escola Básica de Marrazes» e «Mercado Municipal de Pombal»",
    )((world: World) => {
      // result verification
      if (!world.lastResult?.isOk) throw new Error("Expected replied result.");

      expect(world.lastResult.value.message.reply).toContain("Escola Básica de Marrazes");
      expect(world.lastResult.value.message.reply).toContain("Mercado Municipal de Pombal");
    })
    .and("a conversa da Ana mantém 1 mensagem")(async (world: World) => {
      const ana = (
        await new GetConversationUseCase(
          world.store.conversations(),
          world.store.preferences(),
        ).execute(contextFor(world, ANA_ID))
      ).getOrThrow();

      // state verification
      expect(ana.messages).toHaveLength(1);
    })
    .and("cada pedido ao modelo limita a resposta a 4096 tokens")((world: World) => {
      // communication verification
      expect(world.maxTokensSeen).toEqual([4096, 4096]);
    })
    .run({ includeTags: ["@backend"] });
}

describe("In-memory assistant repositories", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("Drizzle assistant repositories (cairn_web)", () => {
  bind(() => DatabaseAssistantStore.create());
});
