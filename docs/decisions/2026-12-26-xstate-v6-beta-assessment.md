# XState v6 beta assessment (2026-12-26)

## Status

Draft proof of concept assessed on 2026-12-26 against `xstate@6.0.0-beta.15` and `@xstate/react@7.0.0-beta.1` on `main` (`3f984004`). Not for merging. Supersedes the 2026-12-21 assessment on `xstate@6.0.0-beta.13` (closed draft PR #450) for the incremental window `2026-12-19` to `2026-12-26`.

## What XState v6 does and what changed in `beta.14`–`beta.15`

XState models event-driven logic as finite state machines and statecharts. An actor runs a machine, accepts typed events, exposes an immutable snapshot, and ties asynchronous work (`invoke`) to state lifetimes so leaving a state stops its child actor.

Compared to v5, XState v6 replaces `assign`/`raise`/`sendTo` action creators with transition functions returning shallow `{ context }` patches plus an `enq` queue, replaces guard combinators with plain JavaScript conditions, replaces `types: {} as {...}` with `schemas` (`types<T>()` or Standard Schema), adds per-state `input`, typestates, `createAsyncLogic`, pure transition helpers (`initialTransition`, `transition`), and bundled version-matched Markdown docs (`node_modules/xstate/docs/`, now 75 pages, up from 72 in `beta.13`).

In the `2026-12-19` to `2026-12-26` window:

- `xstate@6.0.0-beta.14` (2026-12-21): reported reduced bundle sizes for machines/SCXML/Effect actors, own-key lookups in `machineFromJSON()`, `@statelyai/test` CLI rename, and typed `to` transition objects in `setup().createMachine()`.
- `xstate@6.0.0-beta.15` (2026-12-24): fixed targeting active parallel regions by ID without `reenter: true`, fixed `waitFor()`/`toPromise()` on already-stopped/unstarted actors, and improved batch spawn and parallel region performance.
- `@xstate/react` remained at `7.0.0-beta.1`.
- The `xstate` package `README.md` still states "XState v6 alpha" while npm publishes it under `@beta`.

## Problem chosen

[`AssistantPanel`](../../apps/web/src/pages/discovery/components/assistantPanel.tsx) remains the gnarliest stateful client problem in the repository (#441 is still open on `main`). It coordinates four `useMutation` hooks (`send`, `confirm`, `reverting`, `starting`), eight `useState` values, and three control refs (`shown`, `mounted`, `offer`).

The proof of concept replaces that coordination with:

- [`assistantPanelMachine.ts`](../../apps/web/src/pages/discovery/components/assistantPanelMachine.ts): five mutually exclusive states (`idle`, `sending`, `confirming`, `reverting`, `starting`). Only `idle` accepts user requests. Request payloads travel as typed state input; view application emits a typed `show` event.
- [`assistantPanelRequests.ts`](../../apps/web/src/pages/discovery/components/assistantPanelRequests.ts): executes the four server functions and owns TanStack Query cache updates and invalidations.
- [`assistantPanel.tsx`](../../apps/web/src/pages/discovery/components/assistantPanel.tsx): runs the machine via `useActor`, forwards `view` via `view.change`, and subscribes to `show`. Removes `shown`, `mounted`, and `offer` refs and all four `useMutation` hooks.
- [`assistantPanelMachine.test.ts`](../../apps/web/src/pages/discovery/components/assistantPanelMachine.test.ts): 11 unit tests covering pure transitions, show vs. offer, single offer take, busy-state guards, refusals, HTTP 409 conflicts, multi-step confirmation, revert, unmount safety, demo mode, and compile-time vs. runtime type behavior.

### Disclosed behavior differences (confirmed by independent review)

1. **Intentional safety improvements:** `submit` and a completing `answer` close an open revert/new-conversation confirmation dialog, preventing a revert from racing an in-flight send (#440).
2. **Offline behavior:** Requests no longer pass through TanStack Query mutations (`networkMode: "online"`), so an offline request fails immediately with an error notice instead of pausing until reconnect.
3. **Timing of state clearing on revert/new conversation:** `assistantPanelRequests.ts` awaits `refreshConversation` before resolving, so clearing the open comment/offer happens after the refetch completes; `offer.take` is currently handled at root, so an offer banner could be clicked during a slow refetch.
4. **Unhandled transition exceptions:** An exception thrown inside `onDone` (e.g., malformed reply view) moves the actor to an error status that `useActor` rethrows during render to the route error boundary, instead of routing to a mutation `onError` notice.

## Measurements

| Metric                                             | Baseline (`3f984004`) | PoC (`xstate@6.0.0-beta.15`) |                         Delta |
| -------------------------------------------------- | --------------------: | ---------------------------: | ----------------------------: |
| `assistantPanel.tsx` lines / decision points       |              779 / 99 |                     496 / 59 |                    -283 / -40 |
| Total coordination + panel lines / decision points |              779 / 99 |                   1,078 / 97 |                     +299 / -2 |
| Client `routes-*.js` raw / gzip                    |    280.2 kB / 92.1 kB |          383.3 kB / 126.3 kB | +103.0 kB / +34.3 kB (+37.2%) |
| Server `server.js` raw / gzip                      |    269.6 kB / 64.0 kB |           269.6 kB / 64.0 kB |                        0.0 kB |

Notably, `6.0.0-beta.14`'s bundle-size optimizations did not reduce the discovery route's client gzip delta (`+34.3 kB` gzip, matching `beta.13`).

## Grades (1–5, 5 is best; for 5a, simpler API scores higher)

| Criterion                | Grade | Evidence                                                                                                                                                                                                                                                                                                                                     |
| ------------------------ | ----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5a API nuance            |   2/5 | Many overlapping concepts (`setup`, `schemas`, `types<T>()`, per-state input, function transitions, `enq`, `createAsyncLogic`, `emitted`, `useActor`, `snapshot.getInputs()`). Agents face many equivalent ways to model state (e.g., state input vs. context vs. typestates).                                                               |
| 5b Type safety           |   4/5 | Strong compile-time checking for targets, events, context keys, and state/actor inputs. Gaps: `types<T>()` is erased at runtime, `onError` delivers `event.error: unknown` without an error schema, and `snapshot.getInputs()` is untyped (`Record<string, unknown>`), requiring either a cast or duplicating `pendingText` in root context. |
| 5c Ease of testing       |   4/5 | 11 fast unit tests (~105 ms) verify pure transitions and async actor lifecycles without React, `QueryClient`, or a server. The React adapter (`useLayoutEffect` view forwarding and `show` subscription) and `assistantPanelRequests.ts` cache wiring still require browser or integration tests.                                            |
| 5d Cyclomatic complexity |   3/5 | Component branching drops (`99 → 59` decision points) and mutually exclusive states eliminate impossible flag combinations, but total branching stays flat (`99 → 97`) and total code grows from 779 to 1,078 lines.                                                                                                                         |
| 5e Documentation quality |   4/5 | `xstate@6.0.0-beta.15` ships 75 version-matched Markdown pages including `docs/agents.md`, `docs/cheatsheet.md`, and `docs/api-stability.json`. Deductions: `xstate/README.md` still says "v6 alpha", and `@xstate/react` ships only a 52-line README.                                                                                       |
| 5f Deployment changes    |   4/5 | Zero infrastructure, DB, Worker binding, or secret changes, and 0 kB Worker entry growth. However, the client discovery route chunk grows by `+34.3 kB` gzip (+37.2%) and both beta packages must be pinned to exact versions.                                                                                                               |

## Verification

- `vitest` on `apps/web/src/pages/discovery/components/`: **8 files, 70 tests passed** (11 new machine tests).
- `bun run --cwd apps/web check-types`, `bun run lint` (0 errors), `bun run lint:comments` (0 comments), `bun run lint:boundaries` (0 violations), `bun run format:check`: all passed.
- Playwright-BDD browser tests against the built Worker and disposable Postgres: **64 scenarios passed** across `features/assistant` (51 scenarios in `ask-the-assistant`, `assistant-changes-the-view`, `assistant-data-changes`, `assistant-guidance`, `assistant-limits`, `assistant-view-action-results`, `cite-an-excerpt`; plus 11 UI scenarios in `revert-and-new-conversation`) and `features/access/read-only-stage` (2 scenarios: testing guest and demo assistant). Both Playwright runs hit their command timeout before completing the remaining non-assistant discovery/server-401 scenarios.
- Independent cross-family behavior-parity and grading review (Claude Sonnet 5.6): no blockers on normal paths; confirmed the three behavior differences above.

## Recommendation

**Do not adopt XState v6 while it is in beta.** Neither `6.0.0-beta.14` nor `6.0.0-beta.15` changes the core trade-off from the `beta.13` assessment: XState still adds ~34.3 kB gzip (+37.2%) to the discovery route, exposes a broad API surface with high agent nuance, and stays in pre-release with alpha/beta wording mismatches.

The real architectural win—five mutually exclusive states that eliminate impossible flag combinations and the revert-during-send race (#440)—can be achieved for #441 with a plain `useReducer` over a discriminated union at 0 kB bundle cost. Reconsider XState v6 only after it reaches a stable GA release with materially smaller tree-shaken client footprint, or when client workflows require built-in cancellation, retries, timeouts, or delayed transitions.
