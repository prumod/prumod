import type { Company } from "../../../../../shared/modules/company/company.js";
import type {
  DiscoveryActionContext,
  DiscoveryView,
} from "../../../../../shared/modules/discovery/discovery.js";
import type {
  ActionCatalogue,
  ActionContext,
  ActionEntry,
  ActionInputPayload,
  ActionKind,
  RefusalReason,
  Step,
} from "../../../../../shared/actions/actions.js";
import type {
  ToolDefinition,
  ToolExecutor,
} from "../infra/outgoing/assistantRuntime/assistant.runtime.js";
import type { AssistantMode } from "../domain/assistantMode.js";
import type { RecordedStep, StoredAssistantStep } from "../domain/conversation.js";
import type { ContextItemSink } from "../repos/contextItem/contextItem.repository.js";
import type { ContextActionContext } from "./requestContextItems.js";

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

/** The most queries one tool call makes unless its catalogue entry says otherwise (design «Assistant loop», Limits). */
const QUERIES_PER_TOOL_CALL = 2;

const SUBREQUEST_NOTE = "Limite de pedidos externos atingido neste pedido.";

const INVALID_INPUT_NOTE = "Os argumentos fornecidos para a ação são inválidos.";

/** Which limit left no more actions for this request. */
export type ActionsExhaustedBy = "actionLimit" | "subrequestLimit";

type GuardedCall = { readonly result: ActionInputPayload; readonly step: RecordedStep };

/** A confirmed change as it would apply now: its step, and the write that applies it (none for a refusal). */
export type PreparedStep = {
  readonly step: RecordedStep;
  readonly write?: () => Promise<void>;
};

/** The step of a confirmed change that «Desligado» refuses: nothing is read or written. */
export function dataChangesOffStep(action: string, input: ActionInputPayload): RecordedStep {
  return {
    action,
    kind: "data",
    input,
    outcome: "refused",
    reason: "dataChangesOff",
    effect: DATA_CHANGES_OFF_EFFECT,
  };
}

type DiscoveryActionEntry = ActionEntry<DiscoveryActionContext<Company>, unknown, DiscoveryView>;

export type GuardedToolsOptions = {
  readonly catalogue: ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>;
  readonly context: ActionContext<Company>;
  /** The current DiscoveryView for view actions; updated after each view action runs. */
  readonly view?: DiscoveryView;
  readonly allowedKinds?: readonly ActionKind[];
  /** A permanent restriction cannot be changed in the person's settings or by sending a new request. */
  readonly restrictedActionEffect?: string;
  /** What the person chose for data changes; «Confirmar» when not given. */
  readonly mode?: AssistantMode;
  readonly maxActions?: number;
  /**
   * The steps the request's message already took before this run: a confirmation resumes within
   * their slots, and counts as actions those that reached their action.
   */
  readonly earlierSteps?: readonly Pick<StoredAssistantStep, "refusedByGuard">[];
  /** Subrequests the request has already made or reserved before the first tool call. */
  readonly subrequestsSpent?: number;
  /** The subrequests the whole request may make; the Worker's limit unless a test lowers it. */
  readonly subrequestLimit?: number;
  /** Where the comments and citations the assistant writes wait for the request's batch. */
  readonly unsent?: ContextItemSink;
};

/**
 * What a refused call says when the request may not run the action: the resumed request of a
 * confirmation allows only reads and data changes. Comments and citations stay allowed in every mode,
 * so the sentence names the confirmation, not the mode.
 */
export function notAllowedHereEffect(action: string): string {
  return `A ação «${action}» não pode ser feita numa confirmação: envie-a num pedido novo.`;
}

/**
 * Single boundary through which the assistant inspects and calls catalogue actions
 * (design «Assistant loop», «Action catalogue»).
 * Enforces allowed action kinds, Zod input validation, assistant actor attribution,
 * the 10-action ceiling (including refused calls), step recording, and the tool-result size cap.
 * Each call takes its slot in the count before it awaits, so parallel calls in one model step
 * cannot pass the ceiling together.
 * Counts the request's subrequests the same way: every call pays for the model call that follows
 * it, and a call that runs pays for the queries its catalogue entry declares. A call that would leave less than
 * SUBREQUEST_RESERVE is refused as a step, so the final reply, the write and the alert event
 * still fit under the Worker's limit.
 */
export class GuardedTools implements ToolExecutor {
  private readonly catalogue: ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>;
  private context: ContextActionContext<Company>;
  private currentView: DiscoveryView | undefined;
  private readonly allowedKinds: ReadonlySet<ActionKind>;
  private readonly restrictedActionEffect?: string;
  private readonly maxActions: number;
  private readonly mode: AssistantMode;
  private readonly slotsBefore: number;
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
      unsent: options.unsent,
    };
    this.currentView = options.view;
    this.allowedKinds = new Set(options.allowedKinds ?? DEFAULT_ALLOWED_KINDS);
    this.restrictedActionEffect = options.restrictedActionEffect;
    this.maxActions = options.maxActions ?? DEFAULT_MAX_ACTIONS;
    this.mode = options.mode ?? "confirm";
    this.slotsBefore = options.earlierSteps?.length ?? 0;
    this.actionsBefore = ranActions(options.earlierSteps ?? []);
    this.subrequestLimit = options.subrequestLimit ?? SUBREQUEST_LIMIT;
    this.subrequestsSpent = options.subrequestsSpent ?? 0;
  }

  companyId(): string {
    return this.context.company.id;
  }

  /** The company the actions run for, as it is now (after any `useCompany`). */
  company(): Company {
    return this.context.company;
  }

  /**
   * Replaces the company the actions run for, with its current state: the company a confirmation
   * finds at apply time, not the one the proposal saw. It counts the read that made it.
   */
  useCompany(company: Company): void {
    this.context = { ...this.context, company };
    this.pay(1);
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

  /**
   * The actions that ran in this request: every step the request's message holds from before this
   * run (a confirmation resumes within them) and each call of this run that reached its action,
   * whatever its domain answered. A call that a guard refused did not run.
   */
  actionsRun(): number {
    return this.actionsBefore + ranActions(this.slots);
  }

  steps(): readonly RecordedStep[] {
    return this.slots.filter((step) => step !== undefined);
  }

  /**
   * True once a call was refused for a limit: past the action ceiling, or over the subrequest
   * budget. Only the final reply is left; the model has read why its call did not run.
   */
  limitRefused(): boolean {
    return this.subrequestsExhausted || this.slotsBefore + this.slots.length > this.maxActions;
  }

  /** Zero once the action ceiling or the subrequest budget is reached: only the final reply is left. */
  remainingActions(): number {
    if (this.subrequestsExhausted) return 0;

    return Math.max(0, this.maxActions - this.slotsBefore - this.slots.length);
  }

  hasPendingConfirmation(): boolean {
    return this.steps().some((step) => step.confirmation === "pending");
  }

  /** The limit that left no more actions, or null while actions remain. */
  exhaustedBy(): ActionsExhaustedBy | null {
    if (this.subrequestsExhausted) return "subrequestLimit";

    return this.slotsBefore + this.slots.length >= this.maxActions ? "actionLimit" : null;
  }

  /** Subrequests counted so far, for the request's alert and for tests. */
  subrequests(): number {
    return this.subrequestsSpent;
  }

  /** Counts subrequests the loop makes outside a tool call, such as the summarising call. */
  spend(count: number): void {
    this.pay(count);
  }

  /**
   * Counts subrequests that no call to `call` pays for. Once only the reserve is left, no more
   * tool calls run, as when a refusal spends the budget: the next step is the final reply.
   */
  private pay(count: number): void {
    this.subrequestsSpent += count;

    if (this.subrequestsSpent + SUBREQUEST_RESERVE >= this.subrequestLimit) {
      this.subrequestsExhausted = true;
    }
  }

  async call(name: string, rawInput: ActionInputPayload): Promise<GuardedCall> {
    const admitted = this.admit(name, rawInput);

    if ("refused" in admitted) return admitted.refused;

    const { entry } = admitted;
    const parsed = entry.inputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return this.refuse(name, entry.kind, rawInput, "invalidInput", INVALID_INPUT_NOTE);
    }

    const cost = 1 + (entry.queries?.(parsed.data) ?? QUERIES_PER_TOOL_CALL);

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
   * The change a confirmed step makes, planned now from the data as it is, with the input the run
   * stored, and the write that applies it (none for a refusal). It reads whatever the mode: the
   * confirmation decides what «Desligado» allows, and settling an unfinished change needs the data
   * either way. It takes no slot of its own, because the pending step already holds one.
   */
  async prepare(name: string, rawInput: ActionInputPayload): Promise<PreparedStep> {
    const entry = this.catalogue.get(name);

    if (entry === undefined || entry.kind !== "data") {
      return {
        step: {
          action: name,
          kind: "data",
          input: rawInput,
          outcome: "refused",
          reason: "notFound",
          effect: `Ação desconhecida: ${name}.`,
        },
      };
    }

    this.pay(1 + QUERIES_PER_TOOL_CALL);

    const prepared = await this.catalogue.prepare(name, this.context, rawInput);
    const step = recordedStep(prepared.step, rawInput, "data");

    return prepared.write === undefined ? { step } : { step, write: prepared.write };
  }

  /**
   * Refuses, as a step, a call the model runtime rejected before it could run (an unknown tool, or
   * input it could not read), with the same limits as `call`. It takes its slot at once.
   */
  reject(name: string, rawInput: ActionInputPayload): GuardedCall {
    const admitted = this.admit(name, rawInput);

    if ("refused" in admitted) return admitted.refused;

    return this.refuse(name, admitted.entry.kind, rawInput, "invalidInput", INVALID_INPUT_NOTE);
  }

  /**
   * The catalogue entry of a call that may go on, or its refusal: past the ceiling, an unknown
   * action, or a kind not allowed.
   */
  private admit(
    name: string,
    rawInput: ActionInputPayload,
  ): { readonly refused: GuardedCall } | { readonly entry: DiscoveryActionEntry } {
    const entry = this.catalogue.get(name);
    const kind: ActionKind = entry?.kind ?? "read";

    if (this.slotsBefore + this.slots.length >= this.maxActions) {
      return {
        refused: this.refuse(
          name,
          kind,
          rawInput,
          "actionLimit",
          `Limite de ${this.maxActions} ações atingido.`,
        ),
      };
    }

    if (!entry) {
      return {
        refused: this.refuse(name, "read", rawInput, "notFound", `Ação desconhecida: ${name}.`),
      };
    }

    if (entry.kind === "data" && (this.mode === "off" || !this.allowedKinds.has("data"))) {
      return {
        refused: this.refuse(
          name,
          entry.kind,
          rawInput,
          "dataChangesOff",
          this.restrictedActionEffect ?? DATA_CHANGES_OFF_EFFECT,
        ),
      };
    }

    if (this.allowedKinds.has(entry.kind)) return { entry };

    return {
      refused: this.refuse(
        name,
        entry.kind,
        rawInput,
        "notFound",
        this.restrictedActionEffect ?? notAllowedHereEffect(name),
      ),
    };
  }

  private refuse(
    action: string,
    kind: ActionKind,
    input: ActionInputPayload,
    reason: RefusalReason,
    effect: string,
  ): GuardedCall {
    const step: RecordedStep = {
      action,
      kind,
      input,
      outcome: "refused",
      reason,
      effect,
      refusedByGuard: true,
    };

    this.slots.push(step);
    // The model call that reads this refusal; refusals spend too.
    this.pay(1);

    return {
      step,
      result: { outcome: "refused", reason, effect } satisfies ActionInputPayload,
    };
  }
}

/** The step as the conversation records it: the model's input, its kind, and whether it waits for the person. */
function recordedStep(step: Step, input: ActionInputPayload, kind: ActionKind): RecordedStep {
  const recorded: RecordedStep = { ...step, input, kind };

  return step.outcome === "awaitingConfirmation"
    ? { ...recorded, confirmation: "pending" }
    : recorded;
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

/** The steps that reached their action, whatever it answered; a slot still running counts. */
function ranActions(steps: readonly (Pick<RecordedStep, "refusedByGuard"> | undefined)[]): number {
  return steps.filter((step) => step?.refusedByGuard !== true).length;
}
