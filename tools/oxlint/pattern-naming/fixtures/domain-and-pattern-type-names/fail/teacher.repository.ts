class Entity {}
type Value<K extends string, T> = { readonly key: K; readonly value: T };
declare function Exception(tag: string): new () => { readonly _tag: string };

export class TeacherEntity extends Entity {}
export type MoneyValue = Value<"Money", number>;
export class InvalidAmountError extends Exception("InvalidAmount") {}

interface TeacherRepository {
  get(): Promise<void>;
}

export class DrizzleTeacher implements TeacherRepository {
  async get() {}
}
