import * as AiError from "effect/ai/AiError";
import * as Decision from "effect/ai/Decision";
import * as DecisionModel from "effect/ai/DecisionModel";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import type * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { ProviderId, SemanticEvaluation, SemanticProvider, SemanticVerdict } from "../types";
import {
  cancelledError,
  providerErrorFromAi,
  type SemanticProviderError,
  timeoutError,
} from "./errors";

export const DEFAULT_TIMEOUT_MS = 30_000;

const SemanticInput = Schema.Struct({ content: Schema.String });

const violationQuestion = (instruction: string): string =>
  `Does the content violate the following rule? Answer yes only if it does.\n\nRule: ${instruction}`;

const violationDecision = (instruction: string) =>
  Decision.make({
    input: SemanticInput,
    decisions: {
      violation: Decision.probability({
        instructions: violationQuestion(instruction),
        criteria: {
          false: "The content follows the instruction.",
          true: "The content violates the instruction.",
        },
      }),
    },
  });

export const resultFromProbability = (
  probability: number,
  provider: ProviderId,
  model: string,
): SemanticVerdict => {
  const violated = probability >= 0.5;

  return {
    status: violated ? "violation" : "pass",
    confidence: violated ? probability : 1 - probability,
    provider,
    model,
  };
};

export interface DecisionProviderOptions {
  readonly id: ProviderId;
  readonly timeoutMs: number;
  readonly layerFor: (model: string) => Layer.Layer<DecisionModel.DecisionModel>;
  readonly checkModel?: (
    model: string,
  ) => Effect.Effect<void, AiError.AiError | SemanticProviderError>;
}

const decide = Effect.fnUntraced(
  function* (options: DecisionProviderOptions, input: SemanticEvaluation) {
    if (options.checkModel !== undefined) yield* options.checkModel(input.model);

    const response = yield* DecisionModel.decide(violationDecision(input.instruction), {
      input: { content: input.content },
    });

    return resultFromProbability(response.answers.violation.probability, options.id, input.model);
  },
  (effect, options, input) =>
    effect.pipe(
      Effect.provide(options.layerFor(input.model)),
      Effect.timeoutOrElse({
        duration: options.timeoutMs,
        orElse: () => Effect.fail(timeoutError(options.id, input.model, options.timeoutMs)),
      }),
      Effect.mapError((error) =>
        AiError.isAiError(error)
          ? providerErrorFromAi({ provider: options.id, model: input.model, error })
          : error,
      ),
    ),
);

const runDecision = async (
  options: DecisionProviderOptions,
  input: SemanticEvaluation,
): Promise<SemanticVerdict> => {
  const exit = await Effect.runPromiseExit(decide(options, input), { signal: input.signal });

  if (Exit.isSuccess(exit)) return exit.value;

  if (input.signal?.aborted === true) throw cancelledError(options.id, input.model);

  const failure = Cause.findErrorOption(exit.cause);

  if (Option.isSome(failure)) throw failure.value;

  throw Cause.squash(exit.cause);
};

export const createDecisionProvider = (options: DecisionProviderOptions): SemanticProvider => ({
  evaluate: (input) => runDecision(options, input),
});
