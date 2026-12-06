import { describe, expect, it } from "vitest";
import type {
  Concurso,
  ConcursoRepository,
  EntidadeAdjudicante,
  Recolha,
  RecolhaItem,
  RecolhaRepository,
} from "../../src/modules/recolha/recolha";

type Primitive = string | number | boolean | bigint | symbol | null | undefined;

type AllowedItem<ReadModels> = Concurso | ReadModels | Primitive | void;

type AllowedReturnValue<ReadModels> = AllowedItem<ReadModels> | readonly AllowedItem<ReadModels>[];

type AllowedMethodReturn<R, ReadModels> =
  R extends Promise<infer Inner>
    ? Inner extends AllowedReturnValue<ReadModels>
      ? true
      : { readonly decision: 7; readonly invalidReturn: Inner }
    : R extends void
      ? true
      : { readonly decision: 7; readonly mustReturnPromiseOrVoid: R };

type AssertRepository<Repo, ReadModels = never> =
  {
    [K in keyof Repo]: Repo[K] extends (...args: never[]) => infer R
      ? AllowedMethodReturn<R, ReadModels>
      : { readonly decision: 7; readonly invalidMember: K };
  } extends Record<keyof Repo, true>
    ? true
    : never;

// Decision 7: collector repositories return Concurso (Entity), read types, primitives, or void (WriteBatch-queued writes).
const _concursoRepository: AssertRepository<ConcursoRepository, EntidadeAdjudicante> = true;
const _recolhaRepository: AssertRepository<RecolhaRepository, Recolha | RecolhaItem> = true;

interface NonCompliantCollectorRepository {
  findRaw(): Promise<{ readonly rawColumn: string }>;
}

interface NonCompliantSyncCollectorRepository {
  count(): number;
}

// @ts-expect-error Decision 7: repository method returns a plain object that is neither an Entity, *ReadModel, primitive, nor void.
const _badPlainObject: AssertRepository<NonCompliantCollectorRepository> = true;

// @ts-expect-error Decision 7: repository read method must return a Promise (only WriteBatch-queued writes return void).
const _badSyncReturn: AssertRepository<NonCompliantSyncCollectorRepository> = true;

describe("Decision 7: collector repository return types", () => {
  it("verifies all collector repository interfaces at compile time", () => {
    expect([
      _concursoRepository,
      _recolhaRepository,
      _badPlainObject,
      _badSyncReturn,
    ]).toBeDefined();
  });
});
