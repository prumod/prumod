import { PlaceCatalogue } from "@prumod/shared/places";
import {
  InMemoryAssistantPreferenceRepositorySpy,
  GuardedTools,
  InMemoryConversationRepositorySpy,
  ScriptedAssistantRuntime,
  InMemoryAlertClientSpy,
  SendMessageUseCase,
  type ConversationMessageView,
  type RecordedStep,
} from "../../src/pages/discovery/modules/assistant/assistant.js";
import { createActionCatalogue } from "../../src/compositionRoot.server.js";
import type { ActionContext, ActionInputPayload } from "../../src/shared/actions/actions.js";
import { InMemoryCompanyRepositorySpy } from "../../src/shared/modules/company/company.js";
import type { Company } from "../../src/shared/modules/company/company.js";
import {
  FindConcursoUseCase,
  GetComparisonUseCase,
  GetConcursoUseCase,
  ListLotesUseCase,
  defaultSearch,
  lisbonDateTime,
} from "../../src/shared/modules/discovery/discovery.js";
import { DiscoveryWorld } from "./discoveryWorld.js";
import type { LoteStore } from "./discoveryWorld.js";

const places = PlaceCatalogue.caop2025();

const USER_ID = "user-ana";

/** «28/10/2026 17:00» → that instant on Lisbon's clocks, in summer or winter time. */
export function lisbonInstant(text: string) {
  const [date, time] = text.split(" ");
  const [day, month, year] = (date ?? "").split("/").map(Number);
  const [hour, minute] = (time ?? "").split(":").map(Number);
  const wallClock = Date.UTC(year!, month! - 1, day!, hour!, minute!);

  // Lisbon is at UTC or at UTC+1: the instant is the one that Lisbon's clocks read as the text.
  const instant = [0, 1]
    .map((offsetHours) => new Date(wallClock - offsetHours * 3_600_000))
    .find((candidate) => lisbonDateTime(candidate) === text);

  if (instant === undefined) throw new Error(`${text} does not exist on Lisbon's clocks.`);

  return instant;
}

/** A prazo de entrega as the Given tables write it: an instant, or «não indicado» for none. */
export function lisbonDeadlineOf(text: string) {
  return text === "não indicado" ? null : lisbonInstant(text);
}

/** Strips the narrow no-break spaces that Intl writes in «412 000 €», so tests compare plain text. */
export function plain(text: string) {
  return text.replaceAll(/[  ]/g, " ");
}

/**
 * The guidance scenarios' world: the concursos the Given steps describe, in either LoteRepository
 * adapter, read through the action catalogue by GuardedTools (as a tool call) or through
 * SendMessageUseCase with the scripted runtime (as a request to the assistant). The conversation
 * is in memory: no guidance rule depends on how it is stored.
 */
export class GuidanceWorld {
  readonly discovery: DiscoveryWorld;
  readonly conversations = new InMemoryConversationRepositorySpy();
  readonly runtime = new ScriptedAssistantRuntime();
  /** The concurso the last Given named, which «desse concurso» refers to. */
  lastConcurso = "";
  step: RecordedStep | undefined;
  result: ActionInputPayload | undefined;
  message: ConversationMessageView | undefined;

  constructor(company: Company, store: LoteStore) {
    this.discovery = new DiscoveryWorld(company, store);
  }

  set now(instant: Date) {
    this.discovery.now = instant;
  }

  private async composed() {
    const { lotes, recolhas } = await this.discovery.repositories();
    const { company, now } = this.discovery;
    const listLotes = new ListLotesUseCase({ lotes, recolhas, places });

    const catalogue = createActionCatalogue(new InMemoryCompanyRepositorySpy([company]), {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes, places }),
      concursos: {
        getConcurso: new GetConcursoUseCase({ lotes, places }),
        findConcurso: new FindConcursoUseCase({ lotes, places, listLotes }),
      },
    });

    const context: ActionContext<Company> = {
      company,
      actor: { kind: "person", userId: USER_ID },
      now,
    };

    return { catalogue, context, listLotes };
  }

  /** The assistant calls one tool, through the guard that every request uses. */
  async callTool(name: string, input: ActionInputPayload) {
    const { catalogue, context } = await this.composed();
    const called = await new GuardedTools({ catalogue, context }).call(name, input);

    this.step = called.step;
    this.result = called.result;
  }

  /** The person writes a request to the assistant, as the panel would send the first one. */
  async ask(text: string) {
    const { catalogue, context, listLotes } = await this.composed();

    const sent = await new SendMessageUseCase({
      conversations: this.conversations,
      preferences: new InMemoryAssistantPreferenceRepositorySpy(),
      alerts: new InMemoryAlertClientSpy(),
      listLotes,
      catalogue,
      runtime: this.runtime,
    }).execute(context, { text, view: defaultSearch, position: 1 });

    if (!sent.isOk) throw new Error(`The request was refused: ${sent.error.message}`);

    this.message = sent.value.message;
  }
}
