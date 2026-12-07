import { describe, expect, it } from "vitest";
import { Exception, ok } from "@prumod/shared/model";
import type { Result } from "@prumod/shared/model";
import type {
  CollectAnunciosUseCase,
  ReplayUnreadUseCase,
} from "../../src/modules/recolha/recolha";

type ExecuteReturn<UseCase> = UseCase extends { execute(...args: never[]): infer Returned }
  ? Returned
  : never;

type IsAny<Type> = 0 extends 1 & Type ? true : false;

// Decision 8: every use case's execute returns a Promise of a Result whose error is an Exception.
// A class with no execute method gives never, and never extends every type, so it is rejected
// first. A Promise of any or of never would pass the checks after it, so those are rejected too.
type AssertUseCaseReturn<UseCase> = [ExecuteReturn<UseCase>] extends [never]
  ? { readonly decision: 8; readonly missingExecute: UseCase }
  : IsAny<ExecuteReturn<UseCase>> extends true
    ? { readonly decision: 8; readonly invalidReturn: "any" }
    : ExecuteReturn<UseCase> extends Promise<infer Inner>
      ? IsAny<Inner> extends true
        ? { readonly decision: 8; readonly invalidReturn: "Promise<any>" }
        : [Inner] extends [never]
          ? { readonly decision: 8; readonly invalidReturn: "Promise<never>" }
          : [Inner] extends [Result<unknown, Exception>]
            ? true
            : { readonly decision: 8; readonly invalidReturn: ExecuteReturn<UseCase> }
      : { readonly decision: 8; readonly invalidReturn: ExecuteReturn<UseCase> };

const _collectAnuncios: AssertUseCaseReturn<CollectAnunciosUseCase> = true;
const _replayUnread: AssertUseCaseReturn<ReplayUnreadUseCase> = true;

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

class NoExecuteUseCase {
  async run(): Promise<Result<void>> {
    return ok();
  }
}

class AnyReturnUseCase {
  async execute(): Promise<any> {
    return undefined;
  }
}

class NeverReturnUseCase {
  async execute(): Promise<never> {
    throw new Error("The use case never returns a value.");
  }
}

// @ts-expect-error Decision 8: execute returns a plain object, not a Result.
const _badPlainValue: AssertUseCaseReturn<PlainValueUseCase> = true;

// @ts-expect-error Decision 8: execute returns a Result without a Promise.
const _badSyncResult: AssertUseCaseReturn<SyncResultUseCase> = true;

// @ts-expect-error Decision 8: a Result's error must be an Exception, not any tagged object.
const _badTaggedError: AssertUseCaseReturn<TaggedObjectErrorUseCase> = true;

// @ts-expect-error Decision 8: the class has no execute method, so there is no return to check.
const _badNoExecute: AssertUseCaseReturn<NoExecuteUseCase> = true;

// @ts-expect-error Decision 8: execute returns Promise<any>, which the check cannot verify.
const _badAnyReturn: AssertUseCaseReturn<AnyReturnUseCase> = true;

// @ts-expect-error Decision 8: execute returns Promise<never>, which is not a Result.
const _badNeverReturn: AssertUseCaseReturn<NeverReturnUseCase> = true;

describe("Decision 8: collector use case return types", () => {
  it("verifies the collector's use case returns a Result at compile time", () => {
    expect([
      _collectAnuncios,
      _replayUnread,
      _badPlainValue,
      _badSyncResult,
      _badTaggedError,
      _badNoExecute,
      _badAnyReturn,
      _badNeverReturn,
    ]).toBeDefined();
  });
});
