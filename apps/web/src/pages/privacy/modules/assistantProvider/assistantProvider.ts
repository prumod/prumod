/**
 * Who answers the assistant's requests on a stage, as the privacy page tells the visitor: a hosted
 * model provider, the local test model, or no provider at all (a hosted stage that has none).
 * An Anthropic key with a base URL override sends the requests to a service the Prumod does not
 * name («anthropic-compatible»); a configuration that builds no runtime sends them nowhere
 * («unconfigured»). The composition root decides it, from the same choice that builds the runtime.
 */
export type AssistantProvider =
  | "workers-ai"
  | "anthropic"
  | "anthropic-compatible"
  | "scripted"
  | "unconfigured";
