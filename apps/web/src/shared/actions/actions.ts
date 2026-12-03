import { ValueObject } from "@prumod/shared/model";
import type { z } from "zod";

/** The four kinds of actions in the catalogue (design «Action catalogue» + slice 08 read tools). */
export type ActionKind = "read" | "view" | "context" | "data";

/** Reasons an action may refuse a request without changing state. */
export type RefusalReason =
  | "outsideRadius"
  | "notListed"
  | "comparisonSize"
  | "dataChangesOff"
  | "notFound"
  | "ambiguous"
  | "excerptNotInField"
  | "nothingToChange"
  | "invalidInput"
  | "actionLimit";

export type StepOutcome = "applied" | "limited" | "refused" | "awaitingConfirmation";

/** Who requested an action: a person directly, or the assistant on the person's behalf. */
export type ActionActor = {
  readonly kind: "person" | "assistant";
  readonly userId: string;
};

/** Context shared by every action use case; no action input carries the company. */
export type ActionContext<TCompany = unknown> = {
  readonly company: TCompany;
  readonly actor: ActionActor;
  readonly now: Date;
};

type DataChangeProps = {
  readonly entity: string;
  readonly entityId: string;
  readonly field: string;
  readonly oldValue: unknown;
  readonly newValue: unknown;
};

/** One field-level change produced by a data action (design growth guardrail 5). */
export class DataChange extends ValueObject<DataChangeProps> {
  static of(props: DataChangeProps) {
    return new DataChange({
      entity: props.entity,
      entityId: props.entityId,
      field: props.field,
      oldValue: props.oldValue,
      newValue: props.newValue,
    });
  }

  get entity() {
    return this.props.entity;
  }

  get entityId() {
    return this.props.entityId;
  }

  get field() {
    return this.props.field;
  }

  get oldValue() {
    return this.props.oldValue;
  }

  get newValue() {
    return this.props.newValue;
  }
}

/** Recorded outcome of one action call. */
export type Step = {
  readonly action: string;
  readonly input: unknown;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly effect: string;
  readonly dataChanges?: readonly DataChange[];
};

/** Result returned by an action call: the recorded step plus structured data for the model. */
export type ActionCallResult = {
  readonly step: Step;
  readonly result: ActionInputPayload;
};

/** One registered entry in the action catalogue. */
export type ActionEntry<TContext = ActionContext, TInput = unknown> = {
  readonly name: string;
  readonly kind: ActionKind;
  readonly description: string;
  readonly inputSchema: z.ZodType<TInput>;
  execute(context: TContext, input: TInput): Promise<Step> | Step;
  call?(context: TContext, input: TInput): Promise<ActionCallResult> | ActionCallResult;
};

export type ActionInputValue =
  | string
  | number
  | boolean
  | null
  | readonly ActionInputValue[]
  | ActionInputPayload;

/** JSON object payload passed into ActionCatalogue.execute before Zod validation. */
export type ActionInputPayload = { readonly [key: string]: ActionInputValue };

/**
 * Single registry of actions shared by pages and the assistant's GuardedTools
 * (design «Action catalogue», growth guardrail 4).
 */
export class ActionCatalogue<TContext = ActionContext> {
  private readonly entries = new Map<string, ActionEntry<TContext, unknown>>();

  constructor(entries: readonly ActionEntry<TContext, unknown>[] = []) {
    for (const entry of entries) {
      if (this.entries.has(entry.name))
        throw new Error(`Duplicate action in catalogue: ${entry.name}`);

      this.entries.set(entry.name, entry);
    }
  }

  get(name: string): ActionEntry<TContext, unknown> | undefined {
    return this.entries.get(name);
  }

  list(): readonly ActionEntry<TContext, unknown>[] {
    return [...this.entries.values()];
  }

  async execute(name: string, context: TContext, rawInput: ActionInputPayload): Promise<Step> {
    const { step } = await this.call(name, context, rawInput);

    return step;
  }

  async call(
    name: string,
    context: TContext,
    rawInput: ActionInputPayload,
  ): Promise<ActionCallResult> {
    const entry = this.entries.get(name);

    if (!entry) {
      const step: Step = {
        action: name,
        input: rawInput,
        outcome: "refused",
        reason: "notFound",
        effect: `Ação desconhecida: ${name}.`,
      };

      return {
        step,
        result: { outcome: step.outcome, reason: "notFound", effect: step.effect },
      };
    }

    const parsed = entry.inputSchema.safeParse(rawInput);

    if (!parsed.success) {
      const step: Step = {
        action: name,
        input: rawInput,
        outcome: "refused",
        reason: "invalidInput",
        effect: "Os dados fornecidos para a ação são inválidos.",
      };

      return {
        step,
        result: { outcome: step.outcome, reason: "invalidInput", effect: step.effect },
      };
    }

    if (entry.call) return entry.call(context, parsed.data);

    const step = await entry.execute(context, parsed.data);

    const result: ActionInputPayload =
      step.reason === undefined
        ? { outcome: step.outcome, effect: step.effect }
        : { outcome: step.outcome, reason: step.reason, effect: step.effect };

    return { step, result };
  }
}
