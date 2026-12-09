/** The names of the methods of `T`. */
type MethodName<T> = {
  [Key in keyof T]: T[Key] extends (...args: never[]) => infer _Result ? Key : never;
}[keyof T] &
  string;

type ArgumentsOf<Method> = Method extends (...args: infer Args) => infer _Result ? Args : never;

/** One call to a method of a spy: the method's name and the arguments it got. */
export type SpiedCall = { readonly method: string; readonly args: readonly unknown[] };

/**
 * The base of a double that stores state in place of an external store (`InMemory*Spy`). Each
 * method of the double calls `record` first, so a test can ask which calls it got, in order. `T` is
 * the interface the double stands in for: `class InMemoryXSpy extends Spy<X> implements X`.
 */
export class Spy<T extends object> {
  readonly calls: SpiedCall[] = [];

  /** Notes a call to `method` with the arguments it got. */
  protected record<Method extends MethodName<T>>(method: Method, ...args: ArgumentsOf<T[Method]>) {
    this.calls.push({ method, args });
  }

  /** The arguments of each call to `method`, in order. */
  callsTo<Method extends MethodName<T>>(method: Method): ArgumentsOf<T[Method]>[] {
    // SAFETY: `record` stored the arguments of the method that `T` declares under its name.
    return this.calls
      .filter((call) => call.method === method)
      .map((call) => call.args as ArgumentsOf<T[Method]>);
  }
}
