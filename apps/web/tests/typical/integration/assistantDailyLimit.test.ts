import { describe, expect, it } from "vitest";
import {
  DailyRequestLimitReached,
  InMemoryAlertClientSpy,
  InMemoryAssistantPreferenceRepositorySpy,
  InMemoryConversationRepositorySpy,
  ScriptedAssistantRuntime,
  SendMessageUseCase,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { createActionCatalogue } from "../../../src/compositionRoot.server.js";
import { InMemoryCompanyRepositorySpy } from "../../../src/shared/modules/company/company.js";
import {
  GetComparisonUseCase,
  GetConcursoUseCase,
  InMemoryLoteRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  DiscoveryView,
  viewDtoOf,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  ANA_ID,
  contextDependencies,
  defaultCompany,
  places,
} from "../../support/assistantWorld.js";

// Typical test of the assistant's daily request limit in Lisbon summer time (#268): the
// acceptance scenario «O limite diário recomeça à meia-noite de Lisboa» runs in December, when
// Lisbon keeps UTC, so a day counted in UTC would still pass it.

const company = defaultCompany();

/** Ana's request at `now`, after she made 20 requests on 02/07/2026 (Lisbon). */
async function askAfterTwentyOnSecondOfJuly(now: Date) {
  const conversations = new InMemoryConversationRepositorySpy();

  conversations.setUsage(company.id, ANA_ID, "2026-07-02", 20);

  const lotes = new InMemoryLoteRepositorySpy([]);

  const listLotes = new ListLotesUseCase({
    lotes,
    recolhas: new InMemoryRecolhaRepositorySpy([]),
    places,
  });

  const companies = new InMemoryCompanyRepositorySpy([company]);

  return new SendMessageUseCase({
    ...contextDependencies(lotes),
    conversations,
    preferences: new InMemoryAssistantPreferenceRepositorySpy(),
    alerts: new InMemoryAlertClientSpy(),
    listLotes,
    companies,
    catalogue: createActionCatalogue(companies, {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
    }),
    runtime: new ScriptedAssistantRuntime(),
    dailyLimit: 20,
  }).execute(
    { company, actor: { kind: "person", userId: ANA_ID }, now },
    { text: "o que há hoje?", view: viewDtoOf(DiscoveryView.initial()), position: 1 },
  );
}

describe("the daily request limit in Lisbon summer time (UTC+1)", () => {
  it("starts again at 00:05 of 03/07/2026 in Lisbon, still 02/07 in UTC", async () => {
    const sent = await askAfterTwentyOnSecondOfJuly(new Date("2026-07-02T23:05:00Z"));

    // result verification
    expect(sent.isOk).toBe(true);
  });

  it("still refuses at 23:55 of 02/07/2026 in Lisbon (22:55 UTC)", async () => {
    const sent = await askAfterTwentyOnSecondOfJuly(new Date("2026-07-02T22:55:00Z"));

    // result verification
    expect(sent.isOk ? null : sent.error).toBeInstanceOf(DailyRequestLimitReached);
  });
});
