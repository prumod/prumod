import { randomUUID } from "node:crypto";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  InMemoryAssistantPreferenceRepositorySpy,
  CommentUseCase,
  GetContextUseCase,
  GuardedTools,
  InMemoryContextItemRepositorySpy,
  InMemoryConversationRepositorySpy,
  ScriptedAssistantRuntime,
  InMemoryAlertClientSpy,
  SendMessageUseCase,
  type ConversationMessageView,
  type RecordedStep,
  type SendMessageInputDto,
  type SendMessageReply,
} from "../../src/pages/discovery/modules/assistant/assistant.js";
import { createActionCatalogue } from "../../src/compositionRoot.server.js";
import type { ActionContext, ActionInputPayload } from "../../src/shared/actions/actions.js";
import { InMemoryCompanyRepositorySpy } from "../../src/shared/modules/company/company.js";
import type { Company } from "../../src/shared/modules/company/company.js";
import {
  DiscoveryView,
  FindConcursoUseCase,
  FindLotesUseCase,
  GetCitableConcursoUseCase,
  GetComparisonUseCase,
  GetConcursoUseCase,
  ListLotesUseCase,
  lisbonDate,
  lisbonDateTime,
  viewDtoOf,
} from "../../src/shared/modules/discovery/discovery.js";
import { DiscoveryWorld } from "./discoveryWorld.js";
import type { LoteStore } from "./discoveryWorld.js";

const places = PlaceCatalogue.caop2025();

const USER_ID = "user-ana";

export function lisbonInstant(text: string) {
  const [date, time] = text.split(" ");
  const [day, month, year] = (date ?? "").split("/").map(Number);
  const [hour, minute] = (time ?? "").split(":").map(Number);
  const wallClock = Date.UTC(year!, month! - 1, day!, hour!, minute!);

  const instant = [0, 1]
    .map((offsetHours) => new Date(wallClock - offsetHours * 3_600_000))
    .find((candidate) => lisbonDateTime(candidate) === text);

  if (instant === undefined) throw new Error(`${text} does not exist on Lisbon's clocks.`);

  return instant;
}

export function lisbonDeadlineOf(text: string) {
  return text === "não indicado" ? null : lisbonInstant(text);
}

export function plain(text: string) {
  return text.replaceAll(/[  ]/g, " ");
}

export class GuidanceWorld {
  readonly discovery: DiscoveryWorld;
  readonly contexts = new InMemoryContextItemRepositorySpy();
  readonly conversations = new InMemoryConversationRepositorySpy(this.contexts);
  readonly runtime = new ScriptedAssistantRuntime();
  lastConcurso = "";
  step: RecordedStep | undefined;
  steps: RecordedStep[] = [];
  result: ActionInputPayload | undefined;
  refused: Awaited<ReturnType<SendMessageUseCase["execute"]>> | undefined;
  results: ActionInputPayload[] = [];
  message: ConversationMessageView | undefined;
  reply: SendMessageReply | undefined;
  toolView: DiscoveryView | undefined;
  constructor(company: Company, store: LoteStore) {
    this.discovery = new DiscoveryWorld(company, store);
  }

  set now(instant: Date) {
    this.discovery.now = instant;
  }

  private async contextDependencies() {
    const { lotes } = await this.discovery.repositories();
    const findLotes = new FindLotesUseCase({ lotes, places });
    const concursos = new GetCitableConcursoUseCase({ lotes, places });

    return {
      contexts: this.contexts,
      comment: new CommentUseCase({
        contexts: this.contexts,
        findLotes,
        places,
        newId: () => randomUUID(),
      }),
      contextViews: new GetContextUseCase({
        contexts: this.contexts,
        findLotes,
        places,
        concursos,
      }),
    };
  }

  private async composed() {
    const { lotes, recolhas } = await this.discovery.repositories();
    const { company, now } = this.discovery;
    const listLotes = new ListLotesUseCase({ lotes, recolhas, places });
    const companies = new InMemoryCompanyRepositorySpy([company]);

    const catalogue = createActionCatalogue(companies, {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
      findConcurso: new FindConcursoUseCase({ lotes, places, listLotes }),
    });

    const context: ActionContext<Company> = {
      company,
      actor: { kind: "person", userId: USER_ID },
      now,
    };

    return { catalogue, companies, context, listLotes };
  }

  async callTool(name: string, input: ActionInputPayload) {
    await this.callTools([{ name, input }]);
  }

  async callTools(calls: readonly { readonly name: string; readonly input: ActionInputPayload }[]) {
    const { catalogue, context } = await this.composed();

    const tools = new GuardedTools({
      catalogue,
      context,
      view: this.discovery.view,
      allowedKinds: ["read", "view"],
    });

    this.results = [];
    this.steps = [];

    for (const { name, input } of calls) {
      const called = await tools.call(name, input);

      this.step = called.step;
      this.steps.push(called.step);
      this.result = called.result;
      this.results.push(called.result);
    }

    this.toolView = tools.view();
  }

  async ask(text: string) {
    const { catalogue, companies, context, listLotes } = await this.composed();

    const sent = await new SendMessageUseCase({
      ...(await this.contextDependencies()),
      conversations: this.conversations,
      companies,
      preferences: new InMemoryAssistantPreferenceRepositorySpy(),
      alerts: new InMemoryAlertClientSpy(),
      listLotes,
      catalogue,
      runtime: this.runtime,
    }).execute(context, { text, view: viewDtoOf(this.discovery.view), position: 1 });

    if (!sent.isOk) throw new Error(`The request was refused: ${sent.error.message}`);

    this.message = sent.value.message;
    this.reply = sent.value;
  }

  async askWithWireView(text: string, view: ActionInputPayload) {
    const { catalogue, companies, context, listLotes } = await this.composed();

    // SAFETY: the test sends what a forged client sends; the use case parses it at its boundary.
    const forged: SendMessageInputDto = {
      text,
      view: view as SendMessageInputDto["view"],
      position: 1,
    };

    return new SendMessageUseCase({
      ...(await this.contextDependencies()),
      conversations: this.conversations,
      companies,
      preferences: new InMemoryAssistantPreferenceRepositorySpy(),
      alerts: new InMemoryAlertClientSpy(),
      listLotes,
      catalogue,
      runtime: this.runtime,
    }).execute(context, forged);
  }

  returnedView() {
    if (this.reply === undefined) throw new Error("The assistant gave no answer.");

    return DiscoveryView.of(this.reply.view.search, this.reply.view.selection);
  }

  async tableOf(view: DiscoveryView) {
    const { lotes, recolhas } = await this.discovery.repositories();
    const listLotes = new ListLotesUseCase({ lotes, recolhas, places });

    const list = (
      await listLotes.execute(
        { company: this.discovery.company, now: this.discovery.now },
        DiscoveryView.listing(view),
      )
    ).getOrThrow();

    return list.groups.map((group) => group.titulo);
  }

  async toolResults(toolName: string) {
    const loaded = await this.conversations.load(
      this.discovery.company.id,
      USER_ID,
      lisbonDate(this.discovery.now),
    );

    return loaded.messages
      .flatMap((message) => message.runs)
      .flatMap((run) => run.modelMessages)
      .flatMap((message) =>
        message.role === "tool" && message.toolName === toolName ? [message.result] : [],
      );
  }
}
