import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type {
  Concurso,
  ConcursoRepository,
  CpvTableStateRepository,
  EntidadeAdjudicanteReadModel,
  RecolhaItemReadModel,
  RecolhaReadModel,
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

// Decision 7: collector repositories return Concurso (Entity), *ReadModel types, primitives, or void (WriteBatch-queued writes).
const _concursoRepository: AssertRepository<ConcursoRepository, EntidadeAdjudicanteReadModel> =
  true;

const _recolhaRepository: AssertRepository<
  RecolhaRepository,
  RecolhaReadModel | RecolhaItemReadModel
> = true;

const _cpvTableStateRepository: AssertRepository<CpvTableStateRepository> = true;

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
      _cpvTableStateRepository,
      _badPlainObject,
      _badSyncReturn,
    ]).toBeDefined();
  });

  it("asserts every repository interface that the collector sources declare", () => {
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
      (match) => (match[1] ?? "").split("|").map((name) => name.trim()),
    );

    expect(allowed.length).toBeGreaterThan(0);
    expect(allowed.filter((name) => !name.endsWith("ReadModel"))).toEqual([]);
  });
});
