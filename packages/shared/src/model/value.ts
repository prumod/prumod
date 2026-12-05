import { err, ok, type Result } from "@primitivestack/core";
import {
  ValueBase,
  type Adapter,
  type Primitive,
  type Value as DomainValue,
} from "@primitivestack/domain";
import type { HKT } from "effect";

/** The higher-kinded form of core's `Result`, which `@primitivestack/domain` builds on. */
export interface ResultTypeLambda extends HKT.TypeLambda {
  readonly type: Result<this["Target"], this["Out1"]>;
}

const resultAdapter: Adapter<ResultTypeLambda> = {
  succeed: (value) => ok(value),
  fail: (error) => err(error),
  match: (self, cases) => (self.isOk ? cases.onSuccess(self.value) : cases.onFailure(self.error)),
};

/**
 * A value: a branded primitive `T`, or with `E`, an object `{ value: T } & E` that compares by
 * structure. Build one with `Value.make<V>()(construct)`, which returns a core `Result`.
 */
export type Value<Key extends string, T extends Primitive, E extends object = never> = DomainValue<
  Key,
  T,
  E
>;

/** `Value.make<V>()(construct)`: `X(input)` throws `ValueError`; `X.result(input)` returns the `Result`. */
export const Value = ValueBase.define(resultAdapter);
