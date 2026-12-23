import { err, ok, type Result } from "@primitivestack/core";
import {
  ValueBase,
  type Adapter,
  type Primitive,
  type Value as DomainValue,
} from "@primitivestack/domain";
import type { HKT } from "effect";

export interface ResultTypeLambda extends HKT.TypeLambda {
  readonly type: Result<this["Target"], this["Out1"]>;
}

const resultAdapter: Adapter<ResultTypeLambda> = {
  succeed: (value) => ok(value),
  fail: (error) => err(error),
  match: (self, cases) => (self.isOk ? cases.onSuccess(self.value) : cases.onFailure(self.error)),
};

export type Value<Key extends string, T extends Primitive, E extends object = never> = DomainValue<
  Key,
  T,
  E
>;

export const Value = ValueBase.define(resultAdapter);
