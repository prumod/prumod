import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/assistant/assistant-data-changes.feature";
import {
  CONFIRM_QUESTION,
  ScriptedAssistantRuntime,
  confirmChangesStatusOf,
  type ConversationMessageView,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import {
  ANA_ID,
  BRUNO_ID,
  DatabaseAssistantStore,
  MemoryAssistantStore,
  answer,
  askAna,
  askAs,
  askNext,
  at10,
  defaultCompany,
  ensureSeeded,
  type AssistantStore,
} from "../../support/assistantWorld.js";
import {
  NEW_NAME,
  ORIGINAL_NAME,
  answerPending,
  askForNewName,
  categoriaModel,
  chooseMode,
  companyName,
  confirmedMessage,
  conversationOf,
  expectNotPending,
  lastMessageOf,
  loteOf,
  searchesThenRenameModel,
  stepOf,
  type DataWorld,
} from "../../support/dataChangesWorld.js";

// High-value acceptance tests binding the @backend scenarios of
// features/assistant/assistant-data-changes.feature on both repository adapter pairs: in-memory, and
// Drizzle on disposable Postgres accessed as cairn_web.

const CATEGORIA_1 = "1.ª Edifícios e património construído";

function bind(createStore: () => Promise<AssistantStore>) {
  let store: AssistantStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  const escola = (world: DataWorld) => {
    world.concursos.push({
      titulo: "Escola Básica de Marrazes",
      texto: "Anúncio público de Escola Básica de Marrazes.",
      publicationDate: "2026-12-02",
      distrito: "Leiria",
      concelho: "Leiria",
      freguesia: "Marrazes e Barosa",
    });
  };

  const unclassified = (world: DataWorld) => {
    const last = world.concursos.at(-1);

    if (last === undefined) throw new Error("Expected a concurso before its categoria.");

    world.concursos[world.concursos.length - 1] = { ...last, categoriaCpv: null };
  };

  const pendingName = async (world: DataWorld) => {
    await askForNewName(world);
  };

  const pendingNameStep = async (world: DataWorld) => {
    const message = await lastMessageOf(world);

    return stepOf(message, "updateCompanyProfile");
  };

  const expectChange = (
    message: ConversationMessageView,
    action: string,
    from: { text: string; origin?: string },
    to: { text: string; origin?: string },
  ) => {
    // result verification
    expect(
      stepOf(message, action).dataChanges.map(({ from, to }) => ({ from, to })),
    ).toContainEqual({ from, to });
  };

  const loteCategoria = async (world: DataWorld) => {
    const lote = await loteOf(world, "Escola Básica de Marrazes", 1);
    const manual = await world.store.categorias().find(world.company.id, lote.id);

    return manual === null
      ? { categoria: lote.categoriaCpv ?? "porClassificar", origem: "cpv" }
      : { categoria: manual, origem: "manual" };
  };

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      (): DataWorld => {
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
      "Com o modo «Confirmar» por omissão, uma alteração de dados espera «Confirmar?» e não muda nada",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o modo de alterações da Ana é o modo por omissão, «Confirmar»")(
      async (world: DataWorld) => {
        await ensureSeeded(world);

        // state verification
        expect((await conversationOf(world)).mode).toBe("confirm");
      },
    )
    .when("a Ana pede ao assistente «muda o nome da empresa para Prumod Leiria»")(askForNewName)
    .then(
      "o assistente executa o passo «updateCompanyProfile» com o resultado «awaitingConfirmation»",
    )(async (world: DataWorld) => {
      const step = await pendingNameStep(world);

      // result verification
      expect(step.outcome).toBe("awaitingConfirmation");
      expect(step.confirmation).toBe("pending");
    })
    .and("a conversa da Ana mostra a pergunta «Confirmar?»")(async (world: DataWorld) => {
      const message = await lastMessageOf(world);

      // state verification
      expect(message.outcome).toBe("awaitingConfirmation");
      expect(message.reply).toBe(CONFIRM_QUESTION);
    })
    .and("o nome da empresa continua a ser «Prumod de teste»")(async (world: DataWorld) => {
      // state verification
      expect(await companyName(world)).toBe(ORIGINAL_NAME);
    })
    .scenario("Ao confirmar, o assistente aplica a alteração e continua o mesmo pedido")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(escola)
    .and("que o modo de alterações da Ana é «Confirmar»")(async (world: DataWorld) => {
      await chooseMode(world, "confirm");
    })
    .when(
      "a Ana pede ao assistente «muda o nome da empresa para Prumod Leiria e mostra o que há hoje até 30 km»",
    )(async (world: DataWorld) => {
      await askAna(
        world,
        "muda o nome da empresa para Prumod Leiria e mostra o que há hoje até 30 km",
      );
    })
    .and("a Ana confirma a alteração do nome")((world: DataWorld) => answerPending(world, true))
    .then(
      "o passo «updateCompanyProfile» mostra a alteração de «Prumod de teste» para «Prumod Leiria»",
    )((world: DataWorld) =>
      expectChange(
        confirmedMessage(world),
        "updateCompanyProfile",
        { text: ORIGINAL_NAME },
        { text: NEW_NAME },
      ),
    )
    .and("o nome da empresa passa a ser «Prumod Leiria»")(async (world: DataWorld) => {
      // state verification
      expect(await companyName(world)).toBe(NEW_NAME);
    })
    .and("o assistente executa depois o passo «searchLotes» com o resultado «applied»")(
      (world: DataWorld) => {
        const { steps } = confirmedMessage(world);
        const renamed = steps.findIndex((step) => step.action === "updateCompanyProfile");
        const searched = steps.findIndex((step) => step.action === "searchLotes");

        // result verification
        expect(steps[renamed]?.outcome).toBe("applied");
        expect(searched).toBeGreaterThan(renamed);
        expect(steps[searched]?.outcome).toBe("applied");
      },
    )
    .scenario(
      "Depois de confirmar, uma ação sobre o que é mostrado aplica-se logo e a vista fica na resposta",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(escola)
    .and("que o modo de alterações da Ana é «Confirmar»")(async (world: DataWorld) => {
      await chooseMode(world, "confirm");
    })
    .when(
      "a Ana pede ao assistente «muda o nome da empresa para Prumod Leiria e mostra só os concursos até 30 km»",
    )(async (world: DataWorld) => {
      await askAna(
        world,
        "muda o nome da empresa para Prumod Leiria e mostra só os concursos até 30 km",
      );
    })
    .and("a Ana confirma a alteração do nome")((world: DataWorld) => answerPending(world, true))
    .then("o assistente executa depois o passo «setFilters» com o resultado «applied»")(
      (world: DataWorld) => {
        const { steps } = confirmedMessage(world);
        const renamed = steps.findIndex((step) => step.action === "updateCompanyProfile");
        const filtered = steps.findIndex((step) => step.action === "setFilters");

        // result verification
        expect(steps[renamed]?.outcome).toBe("applied");
        expect(filtered).toBeGreaterThan(renamed);
        expect(steps[filtered]?.kind).toBe("view");
        expect(steps[filtered]?.outcome).toBe("applied");
      },
    )
    .and("a vista devolvida pela confirmação filtra por distância até 30 km")(
      (world: DataWorld) => {
        // state verification
        expect(
          world.confirmed?.isOk ? world.confirmed.value.view.search.distanceKm : undefined,
        ).toBe(30);
      },
    )
    .scenario("Uma alteração sem resposta fica «Não confirmada» quando a pessoa faz um novo pedido")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana tem a alteração do nome «Prumod Leiria» à espera de «Confirmar?»")(pendingName)
    .when("a Ana pergunta ao assistente «e os concursos de hoje?»")(async (world: DataWorld) => {
      await askNext(world, "e os concursos de hoje?");
    })
    .then("o passo da alteração do nome fica «Não confirmada»")(async (world: DataWorld) => {
      const [first] = (await conversationOf(world)).messages;

      // state verification
      expect(first && stepOf(first, "updateCompanyProfile").confirmation).toBe("naoConfirmada");
    })
    .and("o nome da empresa continua a ser «Prumod de teste»")(async (world: DataWorld) => {
      // state verification
      expect(await companyName(world)).toBe(ORIGINAL_NAME);
    })
    .scenario(
      "Com o modo «Desligado», uma alteração é recusada com «dataChangesOff» e a resposta diz onde a pessoa liga as alterações",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana escolheu o modo «Desligado»")(async (world: DataWorld) => {
      await chooseMode(world, "off");
    })
    .when("a Ana pede ao assistente «muda o nome da empresa para Prumod Leiria»")(askForNewName)
    .then("o passo «updateCompanyProfile» é recusado com o motivo «dataChangesOff»")(
      async (world: DataWorld) => {
        const step = await pendingNameStep(world);

        // result verification
        expect(step.outcome).toBe("refused");
        expect(step.reason).toBe("dataChangesOff");
      },
    )
    .and(
      "o efeito do passo e a resposta do assistente indicam «Opções» para ligar as alterações de dados",
    )(async (world: DataWorld) => {
      const message = await lastMessageOf(world);

      // result verification
      expect(stepOf(message, "updateCompanyProfile").effect).toContain("«Opções»");
      expect(message.reply).toContain("«Opções»");
    })
    .and("o nome da empresa continua a ser «Prumod de teste»")(async (world: DataWorld) => {
      // state verification
      expect(await companyName(world)).toBe(ORIGINAL_NAME);
    })
    .scenario("Com o modo «Desligado», as ações sobre o que é mostrado aplicam-se logo")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana escolheu o modo «Desligado»")(async (world: DataWorld) => {
      await chooseMode(world, "off");

      // The mode is really «Desligado»: the data scenario above shows it refuses a data change.
      expect(await world.store.preferences().modeOf(world.company.id, ANA_ID)).toBe("off");
    })
    .when("a Ana pede ao assistente «mostra só os concursos até 30 km»")(
      async (world: DataWorld) => {
        await askAna(world, "mostra só os concursos até 30 km");
      },
    )
    .then("o passo «setFilters» termina com o resultado «applied»")(async (world: DataWorld) => {
      // result verification
      expect(stepOf(await lastMessageOf(world), "setFilters").outcome).toBe("applied");
    })
    .and("a vista devolvida filtra por distância até 30 km")((world: DataWorld) => {
      // state verification
      expect(
        world.lastResult?.isOk ? world.lastResult.value.view.search.distanceKm : undefined,
      ).toBe(30);
    })
    .scenario("O modo de alterações é de cada pessoa")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana escolheu o modo «Desligado»")(async (world: DataWorld) => {
      await chooseMode(world, "off");
    })
    .when("o Bruno pede ao assistente «muda o nome da empresa para Prumod Leiria»")(
      async (world: DataWorld) => {
        await askAs(world, BRUNO_ID, "muda o nome da empresa para Prumod Leiria");
      },
    )
    .then(
      "o passo «updateCompanyProfile» fica com o resultado «awaitingConfirmation» para o Bruno",
    )(async (world: DataWorld) => {
      const step = stepOf(await lastMessageOf(world, BRUNO_ID), "updateCompanyProfile");

      // result verification
      expect(step.outcome).toBe("awaitingConfirmation");
    })
    .scenario(
      "Confirmar uma alteração que já não está pendente é recusado e não aplica nada outra vez",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana tem a alteração do nome «Prumod Leiria» à espera de «Confirmar?»")(pendingName)
    .and("que a Ana já confirmou essa alteração")((world: DataWorld) => answerPending(world, true))
    .when("a Ana confirma a mesma alteração outra vez")(async (world: DataWorld) => {
      if (world.answered === undefined) throw new Error("Expected an earlier confirmation.");

      await answer(world, world.answered.stepIds, true, world.answered.position);
    })
    .then("o servidor responde com o código 409")((world: DataWorld) => {
      const error = expectNotPending(world);

      // result verification
      expect(confirmChangesStatusOf(error)).toBe(409);
    })
    .and("o nome da empresa continua a ser «Prumod Leiria»")(async (world: DataWorld) => {
      // state verification
      expect(await companyName(world)).toBe(NEW_NAME);
    })
    .scenario("Confirmar depois de mudar o modo para «Desligado» não altera dados")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a Ana tem a alteração do nome «Prumod Leiria» à espera de «Confirmar?»")(pendingName)
    .and("que a Ana muda o modo para «Desligado»")(async (world: DataWorld) => {
      await chooseMode(world, "off");
    })
    .when("a Ana confirma a alteração do nome")((world: DataWorld) => answerPending(world, true))
    .then("o passo «updateCompanyProfile» é recusado com o motivo «dataChangesOff»")(
      (world: DataWorld) => {
        const step = stepOf(confirmedMessage(world), "updateCompanyProfile");

        // result verification
        expect(step.outcome).toBe("refused");
        expect(step.reason).toBe("dataChangesOff");
      },
    )
    .and("o nome da empresa continua a ser «Prumod de teste»")(async (world: DataWorld) => {
      // state verification
      expect(await companyName(world)).toBe(ORIGINAL_NAME);
    })
    .scenario(
      "Mudar a categoria de um lote pelo assistente, depois de confirmar, mostra a categoria antiga e a nova",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(escola)
    .and("que a categoria do CPV do lote 1 é «Por classificar»")(unclassified)
    .when(
      "a Ana pede ao assistente «põe o lote 1 de Escola Básica de Marrazes na categoria 1.ª Edifícios e património construído»",
    )(async (world: DataWorld) => {
      world.customRuntime = categoriaModel(world, "Escola Básica de Marrazes", 1, "1");
      await askAna(world, `põe o lote 1 de Escola Básica de Marrazes na categoria ${CATEGORIA_1}`);
    })
    .and("a Ana confirma a alteração da categoria")((world: DataWorld) =>
      answerPending(world, true),
    )
    .then(
      "o passo «setLoteCategoria» mostra a alteração de «Por classificar», com origem «CPV», para «1.ª Edifícios e património construído», com origem «manual»",
    )((world: DataWorld) =>
      expectChange(
        confirmedMessage(world),
        "setLoteCategoria",
        { text: "Por classificar", origin: "CPV" },
        { text: CATEGORIA_1, origin: "manual" },
      ),
    )
    .and(
      "o lote 1 de «Escola Básica de Marrazes» mostra a categoria «1.ª Edifícios e património construído» com origem «manual»",
    )(async (world: DataWorld) => {
      // state verification
      expect(await loteCategoria(world)).toEqual({ categoria: "1", origem: "manual" });
    })
    .scenario(
      "Repor a categoria do CPV de um lote pelo assistente, depois de confirmar, volta à categoria do CPV",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(escola)
    .and("que a categoria do CPV do lote 1 é «Por classificar»")(unclassified)
    .and(
      "que a empresa definiu a categoria do lote 1 como «1.ª Edifícios e património construído»",
    )(async (world: DataWorld) => {
      await ensureSeeded(world);

      const lote = await loteOf(world, "Escola Básica de Marrazes", 1);

      await world.store.categorias().set({
        companyId: world.company.id,
        loteId: lote.id,
        categoria: "1",
        setBy: { kind: "person", userId: ANA_ID },
      });
    })
    .when(
      "a Ana pede ao assistente «repõe a categoria do CPV do lote 1 de Escola Básica de Marrazes»",
    )(async (world: DataWorld) => {
      world.customRuntime = categoriaModel(world, "Escola Básica de Marrazes", 1, null);
      await askAna(world, "repõe a categoria do CPV do lote 1 de Escola Básica de Marrazes");
    })
    .and("a Ana confirma a reposição da categoria")((world: DataWorld) =>
      answerPending(world, true),
    )
    .then(
      "o passo «setLoteCategoria» mostra a alteração de «1.ª Edifícios e património construído», com origem «manual», para «Por classificar», com origem «CPV»",
    )((world: DataWorld) =>
      expectChange(
        confirmedMessage(world),
        "setLoteCategoria",
        { text: CATEGORIA_1, origin: "manual" },
        { text: "Por classificar", origin: "CPV" },
      ),
    )
    .and(
      "o lote 1 de «Escola Básica de Marrazes» mostra a categoria «Por classificar» com origem «CPV»",
    )(async (world: DataWorld) => {
      // state verification
      expect(await loteCategoria(world)).toEqual({ categoria: "porClassificar", origem: "cpv" });
    })
    .scenario("Uma confirmação continua o pedido dentro dos mesmos 10 passos")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(escola)
    .and(
      "que o modelo do assistente pede 9 pesquisas, depois a alteração do nome e, depois da confirmação, mais uma pesquisa",
    )((world: DataWorld) => {
      world.customRuntime = searchesThenRenameModel(9);
    })
    .when("a Ana pede ao assistente «pesquisa, muda o nome e pesquisa outra vez»")(
      async (world: DataWorld) => {
        await askAna(world, "pesquisa, muda o nome e pesquisa outra vez");
      },
    )
    .and("a Ana confirma a alteração do nome")((world: DataWorld) => answerPending(world, true))
    .then("o passo «updateCompanyProfile» é o 10.º passo do pedido, com o resultado «applied»")(
      (world: DataWorld) => {
        const step = confirmedMessage(world).steps[9];

        // result verification
        expect(step?.action).toBe("updateCompanyProfile");
        expect(step?.outcome).toBe("applied");
      },
    )
    .and("a pesquisa seguinte é recusada com o motivo «actionLimit»")((world: DataWorld) => {
      const step = confirmedMessage(world).steps[10];

      // result verification
      expect(step?.action).toBe("searchLotes");
      expect(step?.outcome).toBe("refused");
      expect(step?.reason).toBe("actionLimit");
    })
    .run({ includeTags: ["@backend"] });
}

describe("In-memory assistant repositories", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("Drizzle assistant repositories (cairn_web)", () => {
  bind(() => DatabaseAssistantStore.create());
});
