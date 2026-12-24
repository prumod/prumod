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

export const MAX_TOOL_RESULT_CHARS = 12_000;

const TRUNCATION_NOTE = "Resultado truncado: o resultado completo excede o tamanho máximo.";

const DEFAULT_ALLOWED_KINDS: readonly ActionKind[] = ["read"];

export const DATA_CHANGES_OFF_EFFECT =
  "Alterações de dados estão desativadas. Pode ativá-las em «Opções».";

export const SUBREQUEST_LIMIT = 50;

export const SUBREQUEST_RESERVE = 3;

const QUERIES_PER_TOOL_CALL = 2;

const SUBREQUEST_NOTE = "Limite de pedidos externos atingido neste pedido.";

const INVALID_INPUT_NOTE = "Os argumentos fornecidos para a ação são inválidos.";

export type ActionsExhaustedBy = "actionLimit" | "subrequestLimit";

type GuardedCall = { readonly result: ActionInputPayload; readonly step: RecordedStep };

export type PreparedStep = {
  readonly step: RecordedStep;
  readonly write?: () => Promise<void>;
};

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
  readonly view?: DiscoveryView;
  readonly allowedKinds?: readonly ActionKind[];
  readonly restrictedActionEffect?: string;
  readonly mode?: AssistantMode;
  readonly maxActions?: number;
  readonly earlierSteps?: readonly Pick<StoredAssistantStep, "refusedByGuard">[];
  readonly subrequestsSpent?: number;
  readonly subrequestLimit?: number;
  readonly unsent?: ContextItemSink;
};

export function notAllowedHereEffect(action: string): string {
  return `A ação «${action}» não pode ser feita numa confirmação: envie-a num pedido novo.`;
}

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

  company(): Company {
    return this.context.company;
  }

  useCompany(company: Company): void {
    this.context = { ...this.context, company };
    this.pay(1);
  }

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

  actionsRun(): number {
    return this.actionsBefore + ranActions(this.slots);
  }

  steps(): readonly RecordedStep[] {
    return this.slots.filter((step) => step !== undefined);
  }

  limitRefused(): boolean {
    return this.subrequestsExhausted || this.slotsBefore + this.slots.length > this.maxActions;
  }

  remainingActions(): number {
    if (this.subrequestsExhausted) return 0;

    return Math.max(0, this.maxActions - this.slotsBefore - this.slots.length);
  }

  hasPendingConfirmation(): boolean {
    return this.steps().some((step) => step.confirmation === "pending");
  }

  exhaustedBy(): ActionsExhaustedBy | null {
    if (this.subrequestsExhausted) return "subrequestLimit";

    return this.slotsBefore + this.slots.length >= this.maxActions ? "actionLimit" : null;
  }

  subrequests(): number {
    return this.subrequestsSpent;
  }

  spend(count: number): void {
    this.pay(count);
  }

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

    const executed =
      entry.kind === "data"
        ? await this.catalogue.preview(name, callContext, rawInput)
        : await this.catalogue.call(name, callContext, rawInput);

    if (executed.view !== undefined) this.currentView = executed.view;

    const step = recordedStep(executed.step, rawInput, entry.kind);

    this.slots[slot] = step;

    return { result: capResult(executed.result), step };
  }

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

  reject(name: string, rawInput: ActionInputPayload): GuardedCall {
    const admitted = this.admit(name, rawInput);

    if ("refused" in admitted) return admitted.refused;

    return this.refuse(name, admitted.entry.kind, rawInput, "invalidInput", INVALID_INPUT_NOTE);
  }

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
    this.pay(1);

    return {
      step,
      result: { outcome: "refused", reason, effect } satisfies ActionInputPayload,
    };
  }
}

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

  while (JSON.stringify({ ...capped, partial }).length > MAX_TOOL_RESULT_CHARS) {
    partial = partial.slice(0, partial.length - 100);
  }

  return { ...capped, partial };
}

function ranActions(steps: readonly (Pick<RecordedStep, "refusedByGuard"> | undefined)[]): number {
  return steps.filter((step) => step?.refusedByGuard !== true).length;
}
