import { describe, expect, it } from "vitest";
import { Exception, ok } from "@prumod/shared/model";
import type { Result } from "@prumod/shared/model";
import {
  ChangeAccessUseCase,
  GetMyAccessUseCase,
  ListPeopleUseCase,
} from "../../src/shared/modules/access/access.js";
import { UpdateCompanyProfileUseCase } from "../../src/shared/modules/company/company.js";
import {
  ChangeViewUseCase,
  FindConcursoUseCase,
  FindLotesUseCase,
  GetCitableConcursoUseCase,
  GetComparisonUseCase,
  GetConcursoUseCase,
  ListLotesUseCase,
  SetLoteCategoriaUseCase,
} from "../../src/shared/modules/discovery/discovery.js";
import {
  CiteUseCase,
  ClearUnsentContextUseCase,
  CommentUseCase,
  ConfirmChangesUseCase,
  DeleteContextItemUseCase,
  EditContextItemUseCase,
  GetContextUseCase,
  GetConversationUseCase,
  NewConversationUseCase,
  RevertUseCase,
  SendMessageUseCase,
  SetAssistantModeUseCase,
} from "../../src/pages/discovery/modules/assistant/assistant.js";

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

const _changeAccess: AssertUseCaseReturn<ChangeAccessUseCase> = true;

const _getMyAccess: AssertUseCaseReturn<GetMyAccessUseCase> = true;

const _listPeople: AssertUseCaseReturn<ListPeopleUseCase> = true;

const _updateCompanyProfile: AssertUseCaseReturn<UpdateCompanyProfileUseCase> = true;

const _changeView: AssertUseCaseReturn<ChangeViewUseCase> = true;

const _findConcurso: AssertUseCaseReturn<FindConcursoUseCase> = true;

const _findLotes: AssertUseCaseReturn<FindLotesUseCase> = true;

const _getCitableConcurso: AssertUseCaseReturn<GetCitableConcursoUseCase> = true;

const _getComparison: AssertUseCaseReturn<GetComparisonUseCase> = true;

const _getConcurso: AssertUseCaseReturn<GetConcursoUseCase> = true;

const _listLotes: AssertUseCaseReturn<ListLotesUseCase> = true;

const _setLoteCategoria: AssertUseCaseReturn<SetLoteCategoriaUseCase> = true;

const _cite: AssertUseCaseReturn<CiteUseCase> = true;

const _clearUnsentContext: AssertUseCaseReturn<ClearUnsentContextUseCase> = true;

const _comment: AssertUseCaseReturn<CommentUseCase> = true;

const _confirmChanges: AssertUseCaseReturn<ConfirmChangesUseCase> = true;

const _deleteContextItem: AssertUseCaseReturn<DeleteContextItemUseCase> = true;

const _editContextItem: AssertUseCaseReturn<EditContextItemUseCase> = true;

const _getContext: AssertUseCaseReturn<GetContextUseCase> = true;

const _getConversation: AssertUseCaseReturn<GetConversationUseCase> = true;

const _revert: AssertUseCaseReturn<RevertUseCase> = true;

const _newConversation: AssertUseCaseReturn<NewConversationUseCase> = true;

const _sendMessage: AssertUseCaseReturn<SendMessageUseCase> = true;

const _setAssistantMode: AssertUseCaseReturn<SetAssistantModeUseCase> = true;

class PlainValueUseCase {
  async execute(): Promise<{ readonly rawColumn: string }> {
    return { rawColumn: "" };
  }
}

class SyncResultUseCase {
  execute(): Result<void> {
    return ok();
  }
}

class TaggedObjectErrorUseCase {
  async execute(): Promise<Result<void, { readonly _tag: "SlotTaken" }>> {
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

describe("Decision 8: web use case return types", () => {
  it("verifies every web use case returns a Result at compile time", () => {
    expect([
      _changeAccess,
      _getMyAccess,
      _listPeople,
      _updateCompanyProfile,
      _changeView,
      _findConcurso,
      _findLotes,
      _getCitableConcurso,
      _getComparison,
      _getConcurso,
      _listLotes,
      _setLoteCategoria,
      _cite,
      _clearUnsentContext,
      _comment,
      _confirmChanges,
      _deleteContextItem,
      _editContextItem,
      _getContext,
      _getConversation,
      _revert,
      _newConversation,
      _sendMessage,
      _setAssistantMode,
      _badPlainValue,
      _badSyncResult,
      _badTaggedError,
      _badNoExecute,
      _badAnyReturn,
      _badNeverReturn,
    ]).toBeDefined();
  });
});
