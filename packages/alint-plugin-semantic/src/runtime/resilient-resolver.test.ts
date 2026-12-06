import { describe, expect, it } from "vitest";
import { SemanticProviderError } from "../providers/errors";
import type { SemanticEvaluation, SemanticProvider, SemanticVerdict } from "../types";
import { createResilientResolver, type ResilienceSettings } from "./resilient-resolver";

const settings: ResilienceSettings = { retries: 2, retryDelayMs: 1, concurrency: 1 };

const answer: SemanticVerdict = { status: "pass", provider: "openrouter", model: "model-a" };

const evaluation = (content = "content", signal?: AbortSignal): SemanticEvaluation => ({
  model: "model-a",
  instruction: "rule",
  content,
  signal,
});

const providerFailure = (retryable: boolean) =>
  new SemanticProviderError({
    provider: "openrouter",
    kind: retryable ? "rate-limited" : "invalid-request",
    retryable,
    message: "The provider failed.",
  });

const tick = () => new Promise((done) => setTimeout(done, 5));

/** A provider that throws `failure` for its first `failures` calls, then answers. */
const flaky = (failure: Error, failures: number) => {
  const calls = { count: 0 };

  const provider: SemanticProvider = {
    evaluate: async () => {
      calls.count += 1;

      if (calls.count <= failures) throw failure;

      return answer;
    },
  };

  return { provider, calls };
};

const resolverFor = (provider: SemanticProvider, config: ResilienceSettings = settings) =>
  createResilientResolver(() => provider, config)("openrouter");

describe("the resilient resolver's retries", () => {
  it("retries a retryable failure and returns the answer that follows it", async () => {
    const { provider, calls } = flaky(providerFailure(true), 2);

    // result verification
    await expect(resolverFor(provider).evaluate(evaluation())).resolves.toEqual(answer);
    expect(calls.count).toBe(3);
  });

  it("gives up after the retry limit and rejects with the last failure", async () => {
    const failure = providerFailure(true);
    const { provider, calls } = flaky(failure, Infinity);

    // result verification
    await expect(resolverFor(provider).evaluate(evaluation())).rejects.toBe(failure);
    expect(calls.count).toBe(settings.retries + 1);
  });

  it("does not retry a failure that is not retryable", async () => {
    const failure = providerFailure(false);
    const { provider, calls } = flaky(failure, Infinity);

    // result verification
    await expect(resolverFor(provider).evaluate(evaluation())).rejects.toBe(failure);
    expect(calls.count).toBe(1);
  });

  it("rethrows an error that is not a provider failure without retrying", async () => {
    const failure = new Error("The provider crashed.");
    const { provider, calls } = flaky(failure, Infinity);

    // result verification
    await expect(resolverFor(provider).evaluate(evaluation())).rejects.toBe(failure);
    expect(calls.count).toBe(1);
  });

  it("stops retrying when the signal aborts during the wait before a retry", async () => {
    const { provider, calls } = flaky(providerFailure(true), Infinity);
    const controller = new AbortController();
    const resolver = resolverFor(provider, { ...settings, retryDelayMs: 1_000 });

    const pending = resolver.evaluate(evaluation("content", controller.signal));
    await tick();
    controller.abort();

    // result verification
    await expect(pending).rejects.toMatchObject({ kind: "cancelled" });
    // state verification
    expect(calls.count).toBe(1);
  });
});

describe("the resilient resolver's concurrency", () => {
  it("lets at most `concurrency` calls run at once", async () => {
    const started: string[] = [];
    const finishers: Array<() => void> = [];

    const provider: SemanticProvider = {
      evaluate: (input) =>
        new Promise((resolve) => {
          started.push(input.content);
          finishers.push(() => resolve(answer));
        }),
    };

    const resolver = resolverFor(provider, { ...settings, concurrency: 2 });
    const pending = ["1", "2", "3"].map((content) => resolver.evaluate(evaluation(content)));

    await tick();

    // result verification
    expect(started).toEqual(["1", "2"]);

    finishers.shift()?.();
    await tick();

    // result verification
    expect(started).toEqual(["1", "2", "3"]);

    finishers.splice(0).forEach((finish) => finish());
    await expect(Promise.all(pending)).resolves.toEqual([answer, answer, answer]);
  });

  it("starts waiting calls in the order they arrived", async () => {
    const started: string[] = [];
    const finishers: Array<() => void> = [];

    const provider: SemanticProvider = {
      evaluate: (input) =>
        new Promise((resolve) => {
          started.push(input.content);
          finishers.push(() => resolve(answer));
        }),
    };

    const resolver = resolverFor(provider);
    const pending = ["1", "2", "3"].map((content) => resolver.evaluate(evaluation(content)));

    await tick();

    // result verification
    expect(started).toEqual(["1"]);

    finishers.shift()?.();
    await tick();

    // result verification
    expect(started).toEqual(["1", "2"]);

    finishers.shift()?.();
    await tick();

    // result verification
    expect(started).toEqual(["1", "2", "3"]);

    finishers.shift()?.();
    await expect(Promise.all(pending)).resolves.toEqual([answer, answer, answer]);
  });
});
