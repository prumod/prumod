// Wire types and Anthropic Messages API response bodies shared by the AI SDK learning tests.
// Every case runs against a scripted server that answers with a Response built here.

// The fields the cases read. The rest of each body is kept as sent and read through JSON.stringify.
export type WireBody = { model?: string; output_config?: unknown };

export type WireRequest = { path: string; body: WireBody };

export type WireResponder = (request: WireRequest, count: number) => Response;

export type WireServer = {
  baseURL: string;
  requests: WireRequest[];
  stop: () => Promise<void>;
};

export type AnthropicMessageOverrides = {
  stop_reason?: string;
  content?: unknown[];
  usage?: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
};

export function anthropicMessage(overrides: AnthropicMessageOverrides = {}): Response {
  return Response.json({
    id: "msg_learning_local",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: [{ type: "text", text: "ok" }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: 10,
      output_tokens: 2,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    },
    ...overrides,
  });
}

export function anthropicToolUses(
  calls: Array<{ id: string; name: string; input: unknown }>,
): Response {
  return anthropicMessage({
    stop_reason: "tool_use",
    content: calls.map((call) => ({ type: "tool_use", ...call })),
  });
}
