import { Data } from "effect";

abstract class ExceptionBase extends Data.Class<{ readonly message: string }> {}

/** The constructor of an exception with tag `Tag` and the fields `A`. */
type ExceptionConstructor<Tag extends string> = new <A extends { readonly message: string }>(
  args: A,
) => ExceptionBase & Readonly<A> & { readonly _tag: Tag };

/**
 * An expected failure in code we own: `Data.TaggedError` without `Error`, so no stack trace. An
 * exception is returned in a `Result`, never thrown. Its `_tag` is the tag passed here.
 */
export function Exception<Tag extends string>(tag: Tag): ExceptionConstructor<Tag> {
  class Tagged extends ExceptionBase {
    readonly _tag = tag;
  }

  // SAFETY: Data.Class copies the constructor argument onto the instance, so it has A's fields.
  return Tagged as ExceptionConstructor<Tag>;
}

Object.defineProperty(Exception, Symbol.hasInstance, {
  value: (value: ExceptionBase) => value instanceof ExceptionBase,
});

/** Any exception. */
export type Exception = ExceptionBase & { readonly _tag: string };
