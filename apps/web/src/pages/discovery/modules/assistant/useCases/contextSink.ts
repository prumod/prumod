import type {
  ContextItemRepository,
  ContextItemSink,
} from "../repos/contextItem/contextItem.repository.js";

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
