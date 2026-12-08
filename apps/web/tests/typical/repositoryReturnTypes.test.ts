import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Exception } from "@prumod/shared/model";
import type { Entity, Result } from "@prumod/shared/model";
import type {
  AccessRepository,
  PersonAccessReadModel,
} from "../../src/shared/modules/access/access.js";
import type { CompanyRepository } from "../../src/shared/modules/company/company.js";
import type {
  ConcursoSummaryReadModel,
  ConcursoWithLotesReadModel,
  EntidadeReadModel,
  LoteCategoriaRepository,
  LoteRepository,
  PublicLoteReadModel,
  RecolhaReadModel,
  RecolhaRepository,
  TitleMatchesReadModel,
} from "../../src/shared/modules/discovery/discovery.js";
import type {
  AssistantPreferenceRepository,
  ContextItemRepository,
  ConversationHistoryReadModel,
  ConversationRepository,
  LoadedConversationReadModel,
} from "../../src/pages/discovery/modules/assistant/assistant.js";

type Primitive = string | number | boolean | bigint | symbol | null | undefined;

type AllowedItem<ReadModels> = Entity | ReadModels | Primitive | void;

type AllowedReturnValue<ReadModels> =
  | AllowedItem<ReadModels>
  | readonly AllowedItem<ReadModels>[]
  | Result<AllowedItem<ReadModels>, Exception>;

type AllowedMethodReturn<R, ReadModels> =
  R extends Promise<infer Inner>
    ? Inner extends AllowedReturnValue<ReadModels>
      ? true
      : { readonly decision: 7; readonly invalidReturn: Inner }
    : { readonly decision: 7; readonly mustReturnPromise: R };

type AssertRepository<Repo, ReadModels = never> =
  {
    [K in keyof Repo]: Repo[K] extends (...args: never[]) => infer R
      ? AllowedMethodReturn<R, ReadModels>
      : { readonly decision: 7; readonly invalidMember: K };
  } extends Record<keyof Repo, true>
    ? true
    : never;

// Decision 7: every web repository interface returns only Entity, *ReadModel, primitive, void, or Result<one of those, Exception> in a Promise.
const _accessRepository: AssertRepository<AccessRepository, PersonAccessReadModel> = true;

const _companyRepository: AssertRepository<CompanyRepository> = true;

const _loteRepository: AssertRepository<
  LoteRepository,
  | PublicLoteReadModel
  | ConcursoWithLotesReadModel
  | ConcursoSummaryReadModel
  | EntidadeReadModel
  | TitleMatchesReadModel
> = true;

const _loteCategoriaRepository: AssertRepository<LoteCategoriaRepository> = true;

const _recolhaRepository: AssertRepository<RecolhaRepository, RecolhaReadModel> = true;

const _conversationRepository: AssertRepository<
  ConversationRepository,
  ConversationHistoryReadModel | LoadedConversationReadModel
> = true;

const _assistantPreferenceRepository: AssertRepository<AssistantPreferenceRepository> = true;

const _contextItemRepository: AssertRepository<ContextItemRepository> = true;

interface NonCompliantPlainObjectRepository {
  findRow(): Promise<{ readonly rawColumn: string }>;
}

interface NonCompliantSyncRepository {
  count(): number;
}

class SlotTaken extends Exception("SlotTaken")<{ message: string }> {}

interface ResultWithExceptionRepository {
  save(): Promise<Result<void, SlotTaken>>;
}

interface NonCompliantTaggedObjectResultRepository {
  save(): Promise<Result<void, { readonly _tag: "SlotTaken" }>>;
}

interface NonCompliantPlainObjectResultRepository {
  findRow(): Promise<Result<{ readonly rawColumn: string }, SlotTaken>>;
}

// @ts-expect-error Decision 7: repository method returns a plain object that is neither an Entity, *ReadModel, primitive, nor void.
const _badPlainObject: AssertRepository<NonCompliantPlainObjectRepository> = true;

// Decision 7 (#324): a repository may return Result<allowed value, Exception>.
const _resultWithException: AssertRepository<ResultWithExceptionRepository> = true;

// @ts-expect-error Decision 7: a Result error must extend Exception from @prumod/shared/model, not any tagged object.
const _badTaggedObjectResult: AssertRepository<NonCompliantTaggedObjectResultRepository> = true;

// @ts-expect-error Decision 7: a Result value must itself be an Entity, *ReadModel, primitive, or void.
const _badPlainObjectResult: AssertRepository<NonCompliantPlainObjectResultRepository> = true;

// @ts-expect-error Decision 7: repository read method must return a Promise.
const _badSyncReturn: AssertRepository<NonCompliantSyncRepository> = true;

describe("Decision 7: web repository return types", () => {
  it("verifies all web repository interfaces at compile time", () => {
    expect([
      _accessRepository,
      _companyRepository,
      _loteRepository,
      _loteCategoriaRepository,
      _recolhaRepository,
      _conversationRepository,
      _assistantPreferenceRepository,
      _contextItemRepository,
      _badPlainObject,
      _resultWithException,
      _badTaggedObjectResult,
      _badPlainObjectResult,
      _badSyncReturn,
    ]).toBeDefined();
  });

  it("asserts every repository interface that the web sources declare", () => {
    // The inventory above is written by hand, so the sources are searched for any interface it misses.
    const sourceRoot = fileURLToPath(new URL("../../src/", import.meta.url));

    const declared = globSync("**/repos/*/*.repository.ts", { cwd: sourceRoot }).flatMap((file) =>
      [
        ...readFileSync(`${sourceRoot}${file}`, "utf8").matchAll(
          /export interface (\w+Repository)\b/g,
        ),
      ].map((match) => match[1] ?? ""),
    );

    const own = readFileSync(fileURLToPath(import.meta.url), "utf8");

    const asserted = [...own.matchAll(/AssertRepository<\s*(\w+Repository)\b/g)].map(
      (match) => match[1],
    );

    expect(declared.length).toBeGreaterThan(0);
    expect(declared.filter((name) => !asserted.includes(name))).toEqual([]);
  });

  it("names every read model it allows with the ReadModel suffix (decision 7)", () => {
    // A type's name is not visible to the compiler, so the test reads its own `AssertRepository` lines.
    const source = readFileSync(fileURLToPath(import.meta.url), "utf8");

    const allowed = [...source.matchAll(/AssertRepository<\s*\w+\s*,\s*([^=]+?)\s*>\s*=/g)].flatMap(
      // A union the formatter wraps starts with `|`, so the text before it is empty, not a name.
      (match) =>
        (match[1] ?? "")
          .split("|")
          .map((name) => name.trim())
          .filter((name) => name !== ""),
    );

    expect(allowed.length).toBeGreaterThan(0);
    expect(allowed.filter((name) => !name.endsWith("ReadModel"))).toEqual([]);
  });
});
