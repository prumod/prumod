import { describe, expect, it } from "vitest";
import { Exception, ok } from "@prumod/shared/model";
import type { Result } from "@prumod/shared/model";
import type { CollectAnunciosUseCase } from "../../src/modules/recolha/recolha";

type ExecuteReturn<UseCase> = UseCase extends { execute(...args: never[]): infer Returned }
  ? Returned
  : never;

// Decision 8: every use case's execute returns a Promise of a Result whose error is an Exception.
type AssertUseCaseReturn<UseCase> =
  ExecuteReturn<UseCase> extends Promise<Result<unknown, Exception>>
    ? true
    : { readonly decision: 8; readonly invalidReturn: ExecuteReturn<UseCase> };

const _collectAnuncios: AssertUseCaseReturn<CollectAnunciosUseCase> = true;

class PlainValueUseCase {
  async execute(): Promise<{ readonly outcome: string }> {
    return { outcome: "ok" };
  }
}

class SyncResultUseCase {
  execute(): Result<void> {
    return ok();
  }
}

class TaggedObjectErrorUseCase {
  async execute(): Promise<Result<void, { readonly _tag: "FeedUnavailable" }>> {
    return ok();
  }
}

// @ts-expect-error Decision 8: execute returns a plain object, not a Result.
const _badPlainValue: AssertUseCaseReturn<PlainValueUseCase> = true;

// @ts-expect-error Decision 8: execute returns a Result without a Promise.
const _badSyncResult: AssertUseCaseReturn<SyncResultUseCase> = true;

// @ts-expect-error Decision 8: a Result's error must be an Exception, not any tagged object.
const _badTaggedError: AssertUseCaseReturn<TaggedObjectErrorUseCase> = true;

describe("Decision 8: collector use case return types", () => {
  it("verifies the collector's use case returns a Result at compile time", () => {
    expect([_collectAnuncios, _badPlainValue, _badSyncResult, _badTaggedError]).toBeDefined();
  });
});
