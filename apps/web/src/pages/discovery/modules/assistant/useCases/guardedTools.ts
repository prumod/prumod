import type { Company } from "../../../../../shared/modules/company/company.js";
import type {
  DiscoveryActionContext,
  DiscoveryView,
} from "../../../../../shared/modules/discovery/discovery.js";
import type {
  ActionCatalogue,
  ActionContext,
  ActionInputPayload,
  ActionKind,
  DataChange,
  RefusalReason,
  Step,
} from "../../../../../shared/actions/actions.js";
import type {
  ToolDefinition,
  ToolExecutor,
} from "../infra/outgoing/assistantRuntime/assistant.runtime.js";
import type { AssistantMode } from "../domain/assistantMode.js";
import type { RecordedStep, StoredDataChange } from "../domain/conversation.js";

const DEFAULT_MAX_ACTIONS = 10;

/** Largest serialized tool result handed to the model; longer results are cut (design «Model input»). */
export const MAX_TOOL_RESULT_CHARS = 12_000;

const TRUNCATION_NOTE = "Resultado truncado: o resultado completo excede o tamanho máximo.";

const DEFAULT_ALLOWED_KINDS: readonly ActionKind[] = ["read"];

/** What a refused data change says, and where the person turns data changes on again (decision #280-2). */
export const DATA_CHANGES_OFF_EFFECT =
  "Alterações de dados estão desativadas. Pode ativá-las em «Opções».";

/** Subrequests one invocation may make on Cloudflare Workers Free; every database query and model call is one. */
export const SUBREQUEST_LIMIT = 50;

/**
 * Kept for the end of the request: the final model call, the write that stores the turn (or ends
 * the claim) and the alert event (design «Assistant loop», Limits).
 */
export const SUBREQUEST_RESERVE = 3;

/** The most queries one tool call makes (design «Assistant loop», Limits). */
const QUERIES_PER_TOOL_CALL = 2;

const SUBREQUEST_NOTE = "Limite de pedidos externos atingido neste pedido.";

export type GuardedToolsOptions = {
  readonly catalogue: ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>;
  readonly context: ActionContext<Company>;
  /** The current DiscoveryView for view actions; updated after each view action runs. */
  readonly view?: DiscoveryView;
  readonly allowedKinds?: readonly ActionKind[];
  /** What the person chose for data changes; «Confirmar» when not given. */
  readonly mode?: AssistantMode;
  readonly maxActions?: number;
  /** The actions the request's message already ran before this run: a confirmation resumes within them. */
  readonly actionsRun?: number;
  /** Subrequests the request has already made or reserved before the first tool call. */
  readonly subrequestsSpent?: number;
  /** The subrequests the whole request may make; the Worker's limit unless a test lowers it. */
  readonly subrequestLimit?: number;
};

/**
 * Single boundary through which the assistant inspects and calls catalogue actions
 * (design «Assistant loop», «Action catalogue»).
 * Enforces allowed action kinds, Zod input validation, assistant actor attribution,
 * the 10-action ceiling (including refused calls), step recording, and the tool-result size cap.
 * Each call takes its slot in the count before it awaits, so parallel calls in one model step
 * cannot pass the ceiling together.
 * Counts the request's subrequests the same way: every call pays for the model call that follows
 * it, and a call that runs pays for its queries. A call that would leave less than
 * SUBREQUEST_RESERVE is refused as a step, so the final reply, the write and the alert event
 * still fit under the Worker's limit.
 */
export class GuardedTools implements ToolExecutor {
  private readonly catalogue: ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>;
  private readonly context: ActionContext<Company>;
  private currentView: DiscoveryView | undefined;
  private readonly allowedKinds: ReadonlySet<ActionKind>;
  private readonly maxActions: number;
  private readonly mode: AssistantMode;
  private readonly actionsBefore: number;
  /** One slot per call, taken synchronously; a slot stays empty until its call finishes. */
  private readonly slots: (RecordedStep | undefined)[] = [];
  private readonly subrequestLimit: number;
  private subrequestsSpent: number;
  private subrequestsExhausted = false;

  constructor(options: GuardedToolsOptions) {
    this.catalogue = options.catalogue;
    this.context = {
      company: options.context.company,
      actor: { kind: "assistant", userId: options.context.actor.userId },
      now: options.context.now,
    };
    this.currentView = options.view;
    this.allowedKinds = new Set(options.allowedKinds ?? DEFAULT_ALLOWED_KINDS);
    this.maxActions = options.maxActions ?? DEFAULT_MAX_ACTIONS;
    this.mode = options.mode ?? "confirm";
    this.actionsBefore = options.actionsRun ?? 0;
    this.subrequestLimit = options.subrequestLimit ?? SUBREQUEST_LIMIT;
    this.subrequestsSpent = options.subrequestsSpent ?? 0;
  }

  /** The view after the view actions executed so far, or undefined when none was supplied. */
  view(): DiscoveryView | undefined {
    return this.currentView;
  }

  definitions(): readonly ToolDefinition[] {
    const allowed: ToolDefinition[] = [];

    for (const entry of this.catalogue.list()) {
      if (!this.allowedKinds.has(entry.kind)) continue;

      allowed.push({
        name: entry.name,
        description: entry.description,
        inputSchema: entry.inputSchema,
      });
    }

    return allowed;
  }

  steps(): readonly RecordedStep[] {
    return this.slots.filter((step) => step !== undefined);
  }

  /** Zero once the action ceiling or the subrequest budget is reached: only the final reply is left. */
  remainingActions(): number {
    if (this.subrequestsExhausted) return 0;

    return Math.max(0, this.maxActions - this.actionsBefore - this.slots.length);
  }

  hasPendingConfirmation(): boolean {
    return this.steps().some((step) => step.confirmation === "pending");
  }

  /** Subrequests counted so far, for the request's alert and for tests. */
  subrequests(): number {
    return this.subrequestsSpent;
  }

  /** Counts subrequests the loop makes outside a tool call, such as the summarising call. */
  spend(count: number): void {
    this.subrequestsSpent += count;
  }

  async call(
    name: string,
    rawInput: ActionInputPayload,
  ): Promise<{ readonly result: ActionInputPayload; readonly step: RecordedStep }> {
    const entry = this.catalogue.get(name);
    const kind: ActionKind = entry?.kind ?? "read";

    if (this.actionsBefore + this.slots.length >= this.maxActions) {
      return this.refuse(
        name,
        kind,
        rawInput,
        "actionLimit",
        `Limite de ${this.maxActions} ações atingido.`,
      );
    }

    if (!entry) {
      return this.refuse(name, "read", rawInput, "notFound", `Ação desconhecida: ${name}.`);
    }

    if (entry.kind === "data" && (this.mode === "off" || !this.allowedKinds.has("data"))) {
      return this.refuse(name, entry.kind, rawInput, "dataChangesOff", DATA_CHANGES_OFF_EFFECT);
    }

    if (!this.allowedKinds.has(entry.kind)) {
      return this.refuse(
        name,
        entry.kind,
        rawInput,
        "notFound",
        `A ação «${name}» não está disponível neste modo.`,
      );
    }

    const parsed = entry.inputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return this.refuse(
        name,
        entry.kind,
        rawInput,
        "invalidInput",
        "Os argumentos fornecidos para a ação são inválidos.",
      );
    }

    const cost = 1 + QUERIES_PER_TOOL_CALL;

    if (this.subrequestsSpent + cost + SUBREQUEST_RESERVE > this.subrequestLimit) {
      this.subrequestsExhausted = true;

      return this.refuse(name, entry.kind, rawInput, "actionLimit", SUBREQUEST_NOTE);
    }

    this.subrequestsSpent += cost;

    const slot = this.slots.push(undefined) - 1;

    const callContext: DiscoveryActionContext<Company> =
      this.currentView === undefined ? this.context : { ...this.context, view: this.currentView };

    // A data change in «Confirmar» is only previewed: nothing is written until the person answers.
    const executed =
      entry.kind === "data"
        ? await this.catalogue.preview(name, callContext, rawInput)
        : await this.catalogue.call(name, callContext, rawInput);

    if (executed.view !== undefined) this.currentView = executed.view;

    const step = recordedStep(executed.step, rawInput, entry.kind);

    this.slots[slot] = step;

    return { result: capResult(executed.result), step };
  }

  /**
   * Applies a data change the person confirmed, with the input the run stored: the old value is
   * read now, and «Desligado» by now refuses it. It takes no slot of its own, because the pending
   * step already holds one.
   */
  async apply(
    name: string,
    rawInput: ActionInputPayload,
  ): Promise<{ readonly result: ActionInputPayload; readonly step: RecordedStep }> {
    const entry = this.catalogue.get(name);

    if (entry === undefined || entry.kind !== "data") {
      const step: RecordedStep = {
        action: name,
        kind: "data",
        input: rawInput,
        outcome: "refused",
        reason: "notFound",
        effect: `Ação desconhecida: ${name}.`,
      };

      return { step, result: { outcome: "refused", reason: "notFound", effect: step.effect } };
    }

    if (this.mode === "off") {
      const step: RecordedStep = {
        action: name,
        kind: "data",
        input: rawInput,
        outcome: "refused",
        reason: "dataChangesOff",
        effect: DATA_CHANGES_OFF_EFFECT,
      };

      return {
        step,
        result: { outcome: "refused", reason: "dataChangesOff", effect: step.effect },
      };
    }

    this.subrequestsSpent += 1 + QUERIES_PER_TOOL_CALL;

    const callContext: DiscoveryActionContext<Company> = this.context;
    const executed = await this.catalogue.call(name, callContext, rawInput);

    return {
      step: recordedStep(executed.step, rawInput, "data"),
      result: capResult(executed.result),
    };
  }

  private refuse(
    action: string,
    kind: ActionKind,
    input: ActionInputPayload,
    reason: RefusalReason,
    effect: string,
  ) {
    const step: RecordedStep = {
      action,
      kind,
      input,
      outcome: "refused",
      reason,
      effect,
    };

    this.slots.push(step);
    // The model call that reads this refusal.
    this.subrequestsSpent += 1;

    return {
      step,
      result: { outcome: "refused", reason, effect } satisfies ActionInputPayload,
    };
  }
}

/** The step as the conversation stores it: the model's input, its kind, and what waits for the person. */
function recordedStep(step: Step, input: ActionInputPayload, kind: ActionKind): RecordedStep {
  const { dataChanges, ...rest } = step;
  const recorded: RecordedStep = { ...rest, input, kind };

  if (dataChanges === undefined) return withConfirmation(recorded);

  return withConfirmation({ ...recorded, dataChanges: dataChanges.map(storedDataChange) });
}

/** A data change that waits for the person is recorded as pending. */
function withConfirmation(step: RecordedStep): RecordedStep {
  return step.outcome === "awaitingConfirmation" ? { ...step, confirmation: "pending" } : step;
}

function storedDataChange({ value: _value, ...change }: DataChange): StoredDataChange {
  return change;
}

function capResult(result: ActionInputPayload): ActionInputPayload {
  const serialized = JSON.stringify(result);

  if (serialized.length <= MAX_TOOL_RESULT_CHARS) return result;

  const capped = { truncated: true, note: TRUNCATION_NOTE, partial: "" };
  const room = MAX_TOOL_RESULT_CHARS - JSON.stringify(capped).length;
  let partial = serialized.slice(0, room);

  // Escaping can lengthen the partial text, so shorten it until the whole result fits.
  while (JSON.stringify({ ...capped, partial }).length > MAX_TOOL_RESULT_CHARS) {
    partial = partial.slice(0, partial.length - 100);
  }

  return { ...capped, partial };
}
