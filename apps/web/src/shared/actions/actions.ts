import { ok, Value } from "@prumod/shared/model";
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
  | "actionLimit"
  /** A confirmed change whose write failed: nothing was changed. */
  | "writeFailed"
  /** A confirmed change whose write may not have finished, and whose data changed since. */
  | "changedMeanwhile";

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

/** A value of a data change as the person reads it, with where it comes from when that matters. */
export type DataChangeText = {
  readonly text: string;
  /** Only a categoria has one: «manual» or «CPV». */
  readonly origin?: string;
};

type DataChangeProps = {
  readonly entity: string;
  readonly entityId: string;
  readonly field: string;
  readonly oldValue: unknown;
  readonly newValue: unknown;
  /** The field's name as the step shows it: «nome», «categoria». */
  readonly label: string;
  readonly from: DataChangeText;
  readonly to: DataChangeText;
};

/** One field-level change produced by a data action (design growth guardrail 5). */
export type DataChange = Value<"DataChange", string, DataChangeProps>;

export const DataChange = {
  make: Value.make<DataChange>()((props: DataChangeProps) =>
    ok({
      value: `${props.entity}:${props.entityId}:${props.field}`,
      entity: props.entity,
      entityId: props.entityId,
      field: props.field,
      oldValue: props.oldValue,
      newValue: props.newValue,
      label: props.label,
      from: props.from,
      to: props.to,
    }),
  ),
};

/** Recorded outcome of one action call. */
export type Step = {
  readonly action: string;
  readonly input: unknown;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly effect: string;
  readonly dataChanges?: readonly DataChange[];
};

/** What an action call returns: the recorded step, structured data for the model, and any updated view. */
export type ActionCallOutput<TView = never> = {
  readonly step: Step;
  readonly result: ActionInputPayload;
  readonly view?: TView;
};

/**
 * A data action's change, planned against the data as it is now with nothing written: the step it
 * gives once applied, and the write that applies it. A refusal has no write; its step is the one
 * `execute` would give.
 */
export type PreparedChange = {
  readonly step: Step;
  readonly write?: () => Promise<void>;
};

/** One registered entry in the action catalogue. */
export type ActionEntry<TContext = ActionContext, TInput = unknown, TView = never> = {
  readonly name: string;
  readonly kind: ActionKind;
  readonly description: string;
  readonly inputSchema: z.ZodType<TInput>;
  /**
   * The most database queries one call makes with this validated input, for the assistant's
   * subrequest budget. Without it the guard counts 2.
   */
  readonly queries?: (input: TInput) => number;
  execute(context: TContext, input: TInput): Promise<Step> | Step;
  /**
   * A data action only: what `execute` would do, with nothing written. Its step is
   * `awaitingConfirmation` with the `DataChange`s that would be made, or the refusal `execute`
   * would give. The assistant's «Confirmar» mode shows it before the person decides.
   */
  preview?(context: TContext, input: TInput): Promise<Step> | Step;
  /**
   * A data action only: what `execute` does, split in two. A confirmation records the planned step
   * before it runs the write, so a failure between the write and its record never hides a change.
   */
  prepare?(context: TContext, input: TInput): Promise<PreparedChange> | PreparedChange;
  call?(
    context: TContext,
    input: TInput,
  ): Promise<ActionCallOutput<TView>> | ActionCallOutput<TView>;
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
export class ActionCatalogue<TContext = ActionContext, TView = never> {
  private readonly entries = new Map<string, ActionEntry<TContext, unknown, TView>>();

  constructor(entries: readonly ActionEntry<TContext, unknown, TView>[] = []) {
    for (const entry of entries) {
      if (this.entries.has(entry.name))
        throw new Error(`Duplicate action in catalogue: ${entry.name}`);

      this.entries.set(entry.name, entry);
    }
  }

  get(name: string): ActionEntry<TContext, unknown, TView> | undefined {
    return this.entries.get(name);
  }

  list(): readonly ActionEntry<TContext, unknown, TView>[] {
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
  ): Promise<ActionCallOutput<TView>> {
    const entry = this.entries.get(name);

    if (!entry) return refusedCall(unknownActionStep(name, rawInput));

    const parsed = entry.inputSchema.safeParse(rawInput);

    if (!parsed.success) return refusedCall(invalidInputStep(name, rawInput));

    if (entry.call) return entry.call(context, parsed.data);

    const step = await entry.execute(context, parsed.data);

    return { step, result: resultOf(step) };
  }

  /** Runs an entry's `preview` with the same input checks as `call`; an entry without one refuses. */
  async preview(
    name: string,
    context: TContext,
    rawInput: ActionInputPayload,
  ): Promise<ActionCallOutput<TView>> {
    const entry = this.entries.get(name);

    if (!entry?.preview) return refusedCall(unknownActionStep(name, rawInput));

    const parsed = entry.inputSchema.safeParse(rawInput);

    if (!parsed.success) return refusedCall(invalidInputStep(name, rawInput));

    const step = await entry.preview(context, parsed.data);

    return { step, result: resultOf(step) };
  }

  /** Runs an entry's `prepare` with the same input checks as `call`; an entry without one refuses. */
  async prepare(
    name: string,
    context: TContext,
    rawInput: ActionInputPayload,
  ): Promise<PreparedChange> {
    const entry = this.entries.get(name);

    if (!entry?.prepare) return { step: unknownActionStep(name, rawInput) };

    const parsed = entry.inputSchema.safeParse(rawInput);

    if (!parsed.success) return { step: invalidInputStep(name, rawInput) };

    return entry.prepare(context, parsed.data);
  }
}

function unknownActionStep(name: string, rawInput: ActionInputPayload): Step {
  return {
    action: name,
    input: rawInput,
    outcome: "refused",
    reason: "notFound",
    effect: `Ação desconhecida: ${name}.`,
  };
}

function invalidInputStep(name: string, rawInput: ActionInputPayload): Step {
  return {
    action: name,
    input: rawInput,
    outcome: "refused",
    reason: "invalidInput",
    effect: "Os dados fornecidos para a ação são inválidos.",
  };
}

function refusedCall<TView>(step: Step): ActionCallOutput<TView> {
  return { step, result: resultOf(step) };
}

function resultOf(step: Step): ActionInputPayload {
  return step.reason === undefined
    ? { outcome: step.outcome, effect: step.effect }
    : { outcome: step.outcome, reason: step.reason, effect: step.effect };
}
