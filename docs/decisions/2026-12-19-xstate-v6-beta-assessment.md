# XState v6 beta assessment

## Status

Proof of concept, assessed on 2026-12-21 against `xstate@6.0.0-beta.13` and `@xstate/react@7.0.0-beta.1`. The application does not adopt XState. The proof of concept lives on a draft pull request and is not for merging.

## Context

XState models event-driven logic as finite state machines and statecharts. An actor runs a machine, accepts typed events and exposes an immutable snapshot. Async work runs as a child actor that a state invokes: entering the state starts the work and leaving it stops the work. This makes three things explicit that are otherwise spread across booleans and callbacks: which states exclude each other, which events each state accepts, and what each async outcome does.

v6 replaces v5's `types: {} as {...}` with `schemas` (Standard Schema or the type-only `types<T>()`), moves context updates into transition functions that return a patch, and adds state input, typestates, emitted events, pure transition functions and bundled version-matched docs. When assessed, npm's `beta` tag was `6.0.0-beta.13` and `latest` was `5.33.5`.

Sources: the [package README](https://github.com/statelyai/xstate/tree/main/packages/core#readme), the [v6 React docs](https://stately.ai/docs/xstate/v6/react/use-machine) and the docs shipped in the package (`node_modules/xstate/docs/`, starting at `agents.md`).

## Problem chosen for the proof of concept

[`AssistantPanel`](../../apps/web/src/pages/discovery/components/assistantPanel.tsx) was the most stateful client code in the application, and the independent "Explicit state machine audit" ranked it first. It coordinated four mutations (send, confirm, revert, new conversation), each with `onSuccess`, `onError` and sometimes `onSettled` callbacks. It also held eight `useState` values, three control refs (`shown`, `mounted`, `offer`) and a busy flag derived from four `isPending` values. The risk was an impossible combination of those flags, or a late callback that acted on the wrong view or on an unmounted panel.

The proof of concept replaces that coordinator with one machine and keeps the server contract, the query cache ownership and the rendered UI.

- [`assistantPanelMachine.ts`](../../apps/web/src/pages/discovery/components/assistantPanelMachine.ts) has five states (`idle`, `sending`, `confirming`, `reverting`, `starting`). Only `idle` accepts the person's requests. Each busy state invokes one server call and carries its request as typed state input. The machine emits `show` when a reply's view should reach the page.
- [`assistantPanelRequests.ts`](../../apps/web/src/pages/discovery/components/assistantPanelRequests.ts) makes the server calls and keeps the TanStack Query cache in step, as the mutation callbacks did. A call keeps writing the cache after the panel unmounts.
- `AssistantPanel` runs the machine with `useActor`, forwards the page's view as `view.change`, and forwards `show` to `onShow`.

Stopping the actor on unmount drops late replies, so the `mounted` ref is gone. The view now lives in context, which removes the `shown` ref. Taking the offer is one synchronous transition, which removes the `offer` ref.

Modelling the states exposed one latent race in the original: the revert and new-conversation dialog stays open while a message is sent, so its confirm button could start a revert alongside an in-flight send. In the machine, the dialog closes when a send or confirmation starts, and the confirm event is accepted only in `idle`.

An independent review found no other behavior regressions. It confirmed three minor differences that a production version would have to settle:

- An exception thrown inside a transition, for example while reading a malformed reply's view, moves the actor to an error status, and `useActor` rethrows it during render. The route's error boundary then replaces the page. Before, TanStack sent the same exception to the mutation's `onError`, which showed a notice.
- The requests no longer go through TanStack mutations, so an offline send fails at once. Before, it paused until the browser was back online (`networkMode: "online"`).
- Revert and new conversation clear the draft, the open comment and the result banner only after the conversation is read again, not before.

## Measurements

| Measure                                                     |             Before |               After |
| ----------------------------------------------------------- | -----------------: | ------------------: |
| Decision points in the component's coordinator code         |                 37 |                  12 |
| Decision points in the machine and the request module       |                  — |              28 + 9 |
| Total decision points for the coordination                  |                 37 |                  49 |
| Non-blank coordination lines (component, machine, requests) |                280 |                 479 |
| `useState` / control refs / mutation callbacks              |          8 / 3 / 9 |           1 / 0 / 0 |
| Client `routes` chunk, minified (gzip)                      | 279.8 kB (91.8 kB) | 382.6 kB (126.1 kB) |
| All client JavaScript, gzip                                 |           371.7 kB |            405.9 kB |
| Worker bundle, gzip                                         |           792.0 kB |            792.8 kB |

Decision points count `if`, ternaries, `&&`, `||`, `??`, `catch` and `case`, measured with a script over the source without comments. The bundle sizes come from `bun run build` on this branch and on its unchanged base.

## Grades

The scale runs from 1 to 5, where 5 is best. For 5a, less API nuance scores higher, as in the [factories assessment](https://github.com/prumod/factories/pull/450).

| Criterion                | Grade | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5a API nuance            |   2/5 | The core entry exports 325 public and 49 experimental names, and the package has seven entry points. This machine alone used `setup`, `types`, `createAsyncLogic`, `createMachine`, transition functions, state input, `invoke`, `enq.emit`, `createActor`, `useActor`, `initialTransition` and `transition`. Most decisions have several valid answers: context, state input, actor input or action params for data; an invoke `src` given as a name, a logic value or `s.createInvoke(...)`; `types<T>()` or a runtime schema; dependency injection by factory or by `provide(...)`; callbacks or emitted events. The bundled `agents.md` narrows the choices but does not remove them.                                                   |
| 5b Type safety           |   4/5 | The machine compiled on the first attempt. Event payloads, emitted events, state input and invoke output are inferred, and `@ts-expect-error` tests prove that an unknown event and a `submit` without its position fail to compile. Two gaps remain. `types<T>()` is erased at runtime: a test shows an ill-typed `submit` still enters `sending`. `onError` receives `event.error: unknown` unless an error schema is declared. Runtime validation (`xstate/validation`) is experimental.                                                                                                                                                                                                                                                 |
| 5c Ease of testing       |   4/5 | The old coordinator had no unit tests: only the browser suite reached it. Eleven machine tests now cover validation, show versus offer, a single offer take, ignored events while busy, refusal, conflict, confirmation, revert, a late reply after unmount, the demo transcript and type errors, in about 140 ms without React, a QueryClient or a server. A pure transition test runs with no actor at all. Not 5, because the React adapter (the layout effect that forwards the view, and the `show` subscription) stays outside the machine and is covered only by the browser suite. The repository's [testing policy](../../TESTING.md) also deletes typical tests before review, so this benefit mostly applies during development. |
| 5d Cyclomatic complexity |   3/5 | The component's branching fell from 37 to 12 decision points. Eleven flags and refs became one finite state plus context, and overlapping requests became impossible. Branching moved rather than disappeared: the total rose from 37 to 49, and coordination code from 280 to 479 lines, mostly the event and state declarations.                                                                                                                                                                                                                                                                                                                                                                                                          |
| 5e Documentation quality |   4/5 | The package ships 72 version-matched Markdown pages (about 14 000 lines), an agent guide, a cheatsheet, a migration guide and an export stability manifest. The proof of concept was written from those files alone. Against that: the package README still says "v6 alpha" while npm calls it beta, and `@xstate/react` ships only a 52-line README that links to the website.                                                                                                                                                                                                                                                                                                                                                             |
| 5f Deployment changes    |   4/5 | No database migration, binding, secret, environment variable or deployment step changes, and the Worker bundle grows by 0.8 kB gzip. The cost is in the browser: the discovery route chunk grows by 34.3 kB gzip (37 %), because the v6 interpreter ships as one 116 kB module that tree-shakes poorly. Both packages must be pinned to exact versions, as this branch does, because a caret range accepts later betas with breaking changes.                                                                                                                                                                                                                                                                                               |

## Decision

Do not adopt XState v6 while it is beta.

The proof of concept shows that the panel's real problem is that its states overlap: four busy flags, three control refs and callbacks that can outlive the panel. A finite state fixes it. XState delivers that fix and makes it testable, but at the cost of a broad API that agents must choose within, 12 more decision points and 34 kB gzip on the discovery route.

Most of the benefit does not need the library. Moving the panel to a `useReducer` over a discriminated union of the same five states keeps the exclusive states, the rule that only `idle` accepts requests, the pure transition tests and the request module. It costs no bundle size and adds no API to learn. The machine on the draft pull request can serve as its specification. Unmount safety would need one guard, which the machine got for free.

## Reconsider when

- XState v6 reaches a stable release, its README and npm tags agree on that maturity, and the core tree-shakes to a cost the discovery route can carry.
- The panel or another client workflow needs cancellation, retries, timeouts or delayed events. XState handles those with `invoke` timeouts, `SimulatedClock` and abort signals, and a reducer would need them built by hand.
