# Assistant

The discovery assistant panel lets approved users ask questions about lotes, request view changes (filters/sorting/consulta), propose data changes for confirmation, and attach comments or citations as context.

## Sub-features

- `ASST-01`: Shows suggested requests before the first message and hides them once a conversation starts.
- `ASST-02`: Applies view changes from assistant replies and supports `Confirmar` / `Cancelar` for data changes.
- `ASST-03`: Lets users add, edit, delete, and send comments/citations on lotes and places.
- `ASST-04`: Respects stage mode (hidden on `testing`, scripted read-only demo runtime on `demo`).

## How to get to it (user POV)

- Sign in as an approved user and open `<origin>/`, then interact with the assistant panel alongside the lote table.

## Driving it with Playwright

Preconditions: `verify.mjs launch <run-id>` succeeded (`--stage=test` for full panel or `--stage=demo` for the scripted demo assistant) and `doctor <run-id>` returned `"ok": true`.

- Check empty state: open `<origin>/` as an approved user and confirm the assistant panel and suggested requests render; capture screenshot + ARIA snapshot.
- Exercise scripted flows: run `bun run test:browser -- features/assistant/*.feature` (uses the controlled/scripted runtime rather than a live model provider).
- Check read-only demo mode: launch with `--stage=demo`, sign in as guest, send a prompt, and verify a scripted reply appears with no external model call.

## Gotchas

- Ordinary verification runs do not call a live Anthropic API; `APP_ENV=test` uses `ScriptedAssistantRuntime` and `demo` uses the scripted read-only runtime.
- `testing` stage hides the assistant panel entirely; do not report that as a failure when running `--stage=testing`.
- The default assistant mode is `Confirmar`, not `Desligado`.
