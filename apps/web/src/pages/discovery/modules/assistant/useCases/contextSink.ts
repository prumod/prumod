import type {
  ContextItemRepository,
  ContextItemSink,
} from "../repos/contextItem/contextItem.repository.js";

/**
 * Where a comment or a citation is written. The assistant's go to its request's batch, so an item is
 * stored only when its turn is (design «Atomic request»). The person's go to the repository. The
 * assistant never writes outside its batch: a missing batch is an error, not a reason to fall back.
 */
export function sinkOf(
  context: {
    readonly actor: { readonly kind: "person" | "assistant" };
    readonly unsent?: ContextItemSink;
  },
  contexts: ContextItemRepository,
): ContextItemSink {
  if (context.unsent !== undefined) return context.unsent;

  if (context.actor.kind === "assistant")
    throw new Error("The assistant's context items wait for its request's batch.");

  return contexts;
}
