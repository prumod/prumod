import { ok, Value } from "@prumod/shared/model";
import type { z } from "zod";

export type ActionKind = "read" | "view" | "context" | "data";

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
  | "writeFailed"
  | "changedMeanwhile";

export type StepOutcome = "applied" | "limited" | "refused" | "awaitingConfirmation";

export type ActionActor = {
  readonly kind: "person" | "assistant";
  readonly userId: string;
};

export type ActionContext<TCompany = unknown> = {
  readonly company: TCompany;
  readonly actor: ActionActor;
  readonly now: Date;
};

export type DataChangeText = {
  readonly text: string;
  readonly origin?: string;
};

type DataChangeProps = {
  readonly entity: string;
  readonly entityId: string;
  readonly field: string;
  readonly oldValue: unknown;
  readonly newValue: unknown;
  readonly label: string;
  readonly from: DataChangeText;
  readonly to: DataChangeText;
};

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

export type Step = {
  readonly action: string;
  readonly input: unknown;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly effect: string;
  readonly dataChanges?: readonly DataChange[];
};

export type ActionCallOutput<TView = never> = {
  readonly step: Step;
  readonly result: ActionInputPayload;
  readonly view?: TView;
};

export type PreparedChange = {
  readonly step: Step;
  readonly write?: () => Promise<void>;
};

export type ActionEntry<TContext = ActionContext, TInput = unknown, TView = never> = {
  readonly name: string;
  readonly kind: ActionKind;
  readonly description: string;
  readonly inputSchema: z.ZodType<TInput>;
  readonly queries?: (input: TInput) => number;
  execute(context: TContext, input: TInput): Promise<Step> | Step;
  preview?(context: TContext, input: TInput): Promise<Step> | Step;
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

export type ActionInputPayload = { readonly [key: string]: ActionInputValue };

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
