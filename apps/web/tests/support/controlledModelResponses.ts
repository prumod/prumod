import { z } from "zod";
import type { ActionInputPayload } from "../../src/shared/actions/actions.js";
import type { RecordedAnthropicRequest, ScriptedResponder } from "./assistantWorld.js";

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

export type ModelUsage = {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_creation_input_tokens?: number;
  readonly cache_read_input_tokens?: number;
};

const DEFAULT_USAGE: ModelUsage = { input_tokens: 200, output_tokens: 20 };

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

export const overloadedEveryTime: ScriptedResponder = () =>
  providerError(529, "overloaded_error", "Overloaded");

export const unavailableModelResponses = new Map([
  [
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
      content: z.union([
        z.string().transform(() => []),
        z.array(z.looseObject({ type: z.string() })),
      ]),
    }),
  ),
});

function toolResults(request: RecordedAnthropicRequest) {
  return anthropicBodySchema
    .parse(request.body)
    .messages.flatMap((each) => each.content)
    .filter((part) => part.type === "tool_result")
    .map((part) => JSON.stringify(part));
}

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
