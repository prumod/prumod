class Entity {}
type Value<K extends string, T> = { readonly key: K; readonly value: T };
declare function Exception(tag: string): new () => { readonly _tag: string };

export class Teacher extends Entity {}
export type Money = Value<"Money", number>;
export class InvalidAmount extends Exception("InvalidAmount") {}

export interface TeacherRepository {
  get(): Promise<void>;
}

export class DrizzleTeacherRepository implements TeacherRepository {
  async get() {}
}
