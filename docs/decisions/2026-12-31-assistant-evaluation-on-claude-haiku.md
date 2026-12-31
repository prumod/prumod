# Assistant evaluation runs on Claude Haiku 5.5 through Claude Code

## Status

Decided by the user, 2026-12-31. It replaces the harness and model choice of the [assistant evaluation resolution](https://github.com/prumod/prumod/issues/234#issuecomment-6726904291): OpenCode on a free model.

## Context

The pinned free model, `opencode/deepseek-v4.1-flash-free`, ran out of free usage, so no report could be recorded. The resolution had rejected running Haiku 5.5 through Claude Code because only free models were allowed.

## Decision

The evaluation calls `claude-haiku-5-5` through the Claude Code CLI at a pinned version, with the Prumod tools on a local MCP server. The advisory judge uses the same model. The CLI takes the model provider's credential from the environment.

## Consequences

- A recorded run spends the operator's model quota.
- The child process receives the provider credential. It has no built-in tools, and the Prumod MCP server starts with `env -i`, so neither the model nor the tool server can read it.
- Production also runs Haiku 5.5, but through the AI SDK loop, so a passing report still does not certify production.
- The judge now shares the model it judges. It stays advisory.

## Reconsider when

The judge is to gate, or running the evaluation costs more than the operator accepts.
