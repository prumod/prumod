import { z } from "zod";
import type { ActionInputPayload } from "../../src/shared/actions/actions.js";
import type { RecordedAnthropicRequest, ScriptedResponder } from "./assistantWorld.js";

// Answers of the controlled Anthropic server (assistantWorld.ts) that the assistant's limit
// scenarios script, in the Anthropic Messages API's wire format.

type ContentBlock =
  | { readonly type: "text"; readonly text: string }
  | {
      readonly type: "tool_use";
      readonly id: string;
      readonly name: string;
      readonly input: ActionInputPayload;
    };

const jsonHeaders = { "content-type": "application/json" };

export function providerError(status: number, type: string, text: string) {
  return new Response(JSON.stringify({ type: "error", error: { type, message: text } }), {
    status,
    headers: jsonHeaders,
  });
}

/** The tokens a call reports, as the Anthropic Messages API names them. */
export type ModelUsage = {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_creation_input_tokens?: number;
  readonly cache_read_input_tokens?: number;
};

const DEFAULT_USAGE: ModelUsage = { input_tokens: 200, output_tokens: 20 };

/** One answer of the model, as the Anthropic Messages API sends it. */
export function message(
  content: readonly ContentBlock[],
  stopReason: "end_turn" | "tool_use",
  usage: ModelUsage = DEFAULT_USAGE,
) {
  return new Response(
    JSON.stringify({
      id: "msg_controlled_limits",
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      content,
      stop_reason: stopReason,
      stop_sequence: null,
      usage,
    }),
    { status: 200, headers: jsonHeaders },
  );
}

/** A transient overload on every request: the runtime's one retry gets it too. */
export const overloadedEveryTime: ScriptedResponder = () =>
  providerError(529, "overloaded_error", "Overloaded");

/**
 * The provider's answer for each «motivo do modelo» of the unavailable scenarios.
 *
 * RECORD (#268 production checkpoint, decisions.md #268-2): «limite mensal de gastos com o modelo
 * esgotado» and «limite diário de utilização do modelo esgotado» need the bodies of real provider
 * responses (Anthropic's workspace spend limit; Workers AI's daily neurons). Add each one here,
 * byte for byte as recorded, with its entry in RECORDED_UNAVAILABLE_RESPONSES
 * (src/pages/discovery/modules/assistant/infra/outgoing/assistantRuntime/providerUnavailability.ts),
 * then uncomment its row in features/assistant/assistant-limits.feature. Never write one by hand.
 */
export const unavailableModelResponses = new Map([
  [
    // A 4xx that matches no recorded response.
    "erro do modelo que não se reconhece",
    () =>
      providerError(
        400,
        "invalid_request_error",
        "Pedido de teste que nenhuma resposta gravada descreve.",
      ),
  ],
]);

const anthropicBodySchema = z.object({
  tools: z.array(z.unknown()).optional(),
  messages: z.array(
    z.object({
      // A plain-text message holds no tool result.
      content: z.union([
        z.string().transform(() => []),
        z.array(z.looseObject({ type: z.string() })),
      ]),
    }),
  ),
});

/** The tool results the model has read so far, in order, as the provider sent them. */
function toolResults(request: RecordedAnthropicRequest) {
  return anthropicBodySchema
    .parse(request.body)
    .messages.flatMap((each) => each.content)
    .filter((part) => part.type === "tool_result")
    .map((part) => JSON.stringify(part));
}

/**
 * A model that asks for one search per step until it has asked `searches` times, then writes what
 * it read: how many searches ran and the first one Prumod refused. `usageOf` gives the tokens each
 * call reports, counting calls from 1.
 */
export function answersEverySearchThenCountsThem(
  searches: number,
  usageOf: (call: number) => ModelUsage = () => DEFAULT_USAGE,
): ScriptedResponder {
  return (request, call) => {
    const results = toolResults(request);

    if (results.length < searches) {
      return message(
        [
          {
            type: "tool_use",
            id: `toolu_search_${results.length + 1}`,
            name: "searchLotes",
            input: { publicationDate: { from: "2026-12-02", to: "2026-12-02" } },
          },
        ],
        "tool_use",
        usageOf(call),
      );
    }

    const firstRefused = results.findIndex((result) => result.includes("refused"));
    const ran = firstRefused === -1 ? results.length : firstRefused;

    const left =
      firstRefused === -1
        ? ""
        : ` A ${firstRefused + 1}.ª pesquisa ficou por fazer: atingi o limite de ações deste pedido.`;

    return message(
      [{ type: "text", text: `Fiz ${ran} pesquisas.${left}` }],
      "end_turn",
      usageOf(call),
    );
  };
}
