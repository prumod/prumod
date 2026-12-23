import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Semaphore from "effect/Semaphore";
import { cancelledError, SemanticProviderError } from "../providers/errors";
import type { ProviderResolver } from "../registry";
import type { ProviderId, SemanticEvaluation, SemanticProvider, SemanticVerdict } from "../types";

export interface ResilienceSettings {
  readonly retries: number;
  readonly retryDelayMs: number;
  readonly concurrency: number;
}

export const DEFAULT_RESILIENCE: ResilienceSettings = {
  retries: 2,
  retryDelayMs: 500,
  concurrency: 4,
};

const attemptWithRetries = (
  inner: SemanticProvider,
  input: SemanticEvaluation,
  settings: ResilienceSettings,
) =>
  Effect.tryPromise({ try: () => inner.evaluate(input), catch: (error) => error }).pipe(
    Effect.retry({
      schedule: Schedule.exponential(settings.retryDelayMs),
      times: settings.retries,
      while: (error) => error instanceof SemanticProviderError && error.retryable,
    }),
  );

const evaluateInSlot = async (
  id: ProviderId,
  inner: SemanticProvider,
  slots: Semaphore.Semaphore,
  settings: ResilienceSettings,
  input: SemanticEvaluation,
): Promise<SemanticVerdict> => {
  const exit = await Effect.runPromiseExit(
    attemptWithRetries(inner, input, settings).pipe(Semaphore.withPermit(slots)),
    { signal: input.signal },
  );

  if (Exit.isSuccess(exit)) return exit.value;

  if (input.signal?.aborted === true) throw cancelledError(id, input.model);

  const failure = Cause.findErrorOption(exit.cause);

  if (Option.isSome(failure)) throw failure.value;

  throw Cause.squash(exit.cause);
};

export const createResilientResolver = (
  resolve: ProviderResolver,
  settings: ResilienceSettings = DEFAULT_RESILIENCE,
): ProviderResolver => {
  const providers = new Map<ProviderId, SemanticProvider>();

  return (id) => {
    const existing = providers.get(id);

    if (existing !== undefined) return existing;

    const inner = resolve(id);
    const slots = Semaphore.makeUnsafe(settings.concurrency);

    const provider: SemanticProvider = {
      evaluate: (input) => evaluateInSlot(id, inner, slots, settings, input),
    };

    providers.set(id, provider);

    return provider;
  };
};
