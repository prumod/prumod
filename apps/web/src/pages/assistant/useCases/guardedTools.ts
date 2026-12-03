import type { Company } from "../../../server/modules/company/company.js";
import type {
  ActionCatalogue,
  ActionContext,
  ActionInputPayload,
  ActionKind,
  RefusalReason,
} from "../../../shared/actions/actions.js";
import type { ToolDefinition, ToolExecutor } from "./assistant.runtime.js";
import type { RecordedStep } from "./conversation.types.js";

const DEFAULT_MAX_ACTIONS = 10;

/** Largest serialized tool result handed to the model; longer results are cut (design «Model input»). */
export const MAX_TOOL_RESULT_CHARS = 12_000;

const TRUNCATION_NOTE = "Resultado truncado: o resultado completo excede o tamanho máximo.";

const DEFAULT_ALLOWED_KINDS: readonly ActionKind[] = ["read"];

export type GuardedToolsOptions = {
  readonly catalogue: ActionCatalogue<ActionContext<Company>>;
  readonly context: ActionContext<Company>;
  readonly allowedKinds?: readonly ActionKind[];
  readonly maxActions?: number;
};

/**
 * Single boundary through which the assistant inspects and calls catalogue actions
 * (design «Assistant loop», «Action catalogue»).
 * Enforces allowed action kinds, Zod input validation, assistant actor attribution,
 * the 10-action ceiling (including refused calls), step recording, and the tool-result size cap.
 * Each call takes its slot in the count before it awaits, so parallel calls in one model step
 * cannot pass the ceiling together.
 */
export class GuardedTools implements ToolExecutor {
  private readonly catalogue: ActionCatalogue<ActionContext<Company>>;
  private readonly context: ActionContext<Company>;
  private readonly allowedKinds: ReadonlySet<ActionKind>;
  private readonly maxActions: number;
  /** One slot per call, taken synchronously; a slot stays empty until its call finishes. */
  private readonly slots: (RecordedStep | undefined)[] = [];

  constructor(options: GuardedToolsOptions) {
    this.catalogue = options.catalogue;
    this.context = {
      company: options.context.company,
      actor: { kind: "assistant", userId: options.context.actor.userId },
      now: options.context.now,
    };
    this.allowedKinds = new Set(options.allowedKinds ?? DEFAULT_ALLOWED_KINDS);
    this.maxActions = options.maxActions ?? DEFAULT_MAX_ACTIONS;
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

  remainingActions(): number {
    return Math.max(0, this.maxActions - this.slots.length);
  }

  async call(
    name: string,
    rawInput: ActionInputPayload,
  ): Promise<{ readonly result: ActionInputPayload; readonly step: RecordedStep }> {
    const entry = this.catalogue.get(name);
    const kind: ActionKind = entry?.kind ?? "read";

    if (this.slots.length >= this.maxActions) {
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

    if (!this.allowedKinds.has(entry.kind)) {
      if (entry.kind === "data") {
        return this.refuse(
          name,
          entry.kind,
          rawInput,
          "dataChangesOff",
          "Alterações de dados estão desativadas.",
        );
      }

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

    const slot = this.slots.push(undefined) - 1;
    const executed = await this.catalogue.call(name, this.context, rawInput);
    const step: RecordedStep = { ...executed.step, input: rawInput, kind: entry.kind };

    this.slots[slot] = step;

    return { result: capResult(executed.result), step };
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

    return {
      step,
      result: { outcome: "refused", reason, effect } satisfies ActionInputPayload,
    };
  }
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
