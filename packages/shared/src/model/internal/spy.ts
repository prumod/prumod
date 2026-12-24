type MethodName<T> = {
  [Key in keyof T]: T[Key] extends (...args: never[]) => infer _Result ? Key : never;
}[keyof T] &
  string;

type ArgumentsOf<Method> = Method extends (...args: infer Args) => infer _Result ? Args : never;

export type SpiedCall = { readonly method: string; readonly args: readonly unknown[] };

export class Spy<T extends object> {
  readonly calls: SpiedCall[] = [];

  protected record<Method extends MethodName<T>>(method: Method, ...args: ArgumentsOf<T[Method]>) {
    this.calls.push({ method, args });
  }

  callsTo<Method extends MethodName<T>>(method: Method): ArgumentsOf<T[Method]>[] {
    // SAFETY: `record` stored the arguments of the method that `T` declares under its name.
    return this.calls
      .filter((call) => call.method === method)
      .map((call) => call.args as ArgumentsOf<T[Method]>);
  }
}
