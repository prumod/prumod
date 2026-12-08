/**
 * Who answers the assistant's requests on a stage, as the privacy page tells the visitor: a hosted
 * model provider, the local test model, or no provider at all (a hosted stage that has none).
 * The composition root decides it, from the same choice that builds the runtime.
 */
export type AssistantProvider = "workers-ai" | "anthropic" | "scripted" | "unconfigured";
