# Testing

## Agreed testing strategy

The default acceptance strategy is complementary backend E2E and full Browser E2E suites, with shared domain `.feature` contracts. Add focused technical tests, external integration tests, and AI evaluations where they supply additional evidence. There is no frontend E2E suite with a fake backend ([decision](docs/decisions/2026-11-10-no-frontend-e2e-with-a-fake-backend.md)). Minimize unnecessary repeated coverage rather than implementing every scenario at every boundary.

This is the agreed target. The [current test boundaries](#current-test-boundaries), commands, and evidence below describe the implemented suites. This documentation change does not migrate runners or establish that the target coverage exists.

### Parity means architectural coverage

Test parity exists when the union of the tests covers the entire E2E system, including the connections between its parts. It does not mean equal test counts or the same scenarios repeated at every level. Map each feature's actual test scopes against these six responsibilities:

| Architectural responsibility                                              | Default coverage                  |
| ------------------------------------------------------------------------- | --------------------------------- |
| Browser presentation                                                      | Full Browser E2E                  |
| Browser API communication                                                 | Full Browser E2E                  |
| Backend incoming infrastructure, including HTTP/server-function transport | Backend E2E                       |
| Application                                                               | Backend E2E                       |
| Domain                                                                    | Backend E2E                       |
| Outgoing database infrastructure                                          | Backend E2E with real persistence |

An untested responsibility or connection is a parity gap. Executing a layer is insufficient if the relevant behavior is never verified. Overlap is allowed, but retain it for a concrete risk or a faster, more precise check. Backend E2E already exercises persistence, so a separate database contract suite is not mandatory for every feature. Full Browser E2E plus backend E2E achieve parity; repeating the whole feature catalogue in both is not the default.

### Acceptance suites and shared feature contracts

- **High-value backend E2E** enters through the compiled Worker's real API/server-function transport and exercises incoming infrastructure, application rules, domain behavior, and the real disposable database. Verify API-observable results and persisted state through the backend's public interface. Controlled external-service responses keep ordinary acceptance runs deterministic.
- **Full Browser E2E** connects the real frontend to the real backend and database, and covers browser presentation and the browser's communication with the backend. Bind the scenarios that need a browser: selection, keyboard interaction, filters, comparisons, comments, citations, visible assistant effects, authentication/session handling, and transport wiring, as those capabilities arrive. Actions and outcome assertions use what a person can do and perceive; API/database access may prepare fixtures but must not replace user-visible outcome assertions.

There is no frontend E2E suite with a fake backend: the frontend and the backend are one TanStack Start application joined by server functions, with no API contract to build a fake from. Reconsider it when the architecture separates them ([decision](docs/decisions/2026-11-10-no-frontend-e2e-with-a-fake-backend.md)).

Keep one domain `.feature` file per use case and import it into independent, complementary bindings. Share the behavioral specification, fixture capabilities, and data builders where useful; each binding performs actions and observations appropriate to its boundary. Do not force technical cases or identical scenario coverage into every suite. For example, a revocation contract needs browser evidence of the resulting member experience and backend evidence that revocation affects the existing session.

Two runners consume these shared `.feature` files. [Playwright-BDD](https://github.com/vitalets/playwright-bdd) stays the runner for the full Browser E2E suite. [vitest-cucumber-context-mapper](https://github.com/TiagoJacinto/vitest-cucumber-context-mapper) is the target runner for high-value Vitest tests: backend unit, integration, and backend E2E, and frontend unit and possibly frontend integration. It does not replace Playwright-BDD. Each runner binds only the scenarios that fit its boundary. The Vitest migration is in progress; verify fixture lifecycle, failure artifacts, and coverage as each binding moves, and remove obsolete paths when it completes.

Playwright-BDD currently uses `missingSteps: "fail-on-gen"`, so a feature that contains scenarios unbound in the browser suite would fail generation. The browser suite therefore skips scenarios tagged `@backend` (`tags: "not @backend"` in `playwright.config.ts`); Vitest binds them. Selecting the browser scenarios by a `@browser` tag stays planned.

### Test vocabulary and focused technical coverage

Keep these dimensions separate:

| Dimension            | Meaning                                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Subject level        | Level 1: stateless input/output; Level 2: stateful; Level 3: application/service/use case                                    |
| Unit boundary        | The system under test executes without communicating with another system; its subject may be Level 1, 2, or 3                |
| Integration boundary | Our code crosses an architectural boundary to infrastructure code, a system, or a dependency we did not write and do not own |
| Backend E2E boundary | The entire backend, from its real API to real persistence                                                                    |
| Browser E2E boundary | The entire application, exercised and observed from a real user's perspective through the UI                                 |
| Classification       | High-value tests protect valuable domain outcomes; typical tests protect internal or technical responsibilities              |

Two application modules executing together do not by themselves make an integration test. Local versus deployed is an environment choice, separate from the boundary.

Typical tests are helpers. Write them while building when they catch a technical failure faster or more precisely than the acceptance suites, record their passing run in the pull request when it is evidence, and delete them before the code review. Only the shared repository contract test stays ([decision](docs/decisions/2026-11-10-keep-only-scenario-tests.md)). Useful helpers:

- Direct Level 1/2 unit tests for parsing, normalization, exact arithmetic, rounding, date boundaries, and complex state transitions. Use controlled clocks and property-based cases where useful invariants exist.
- Incoming integration tests for framework transport, serialization, malformed inputs, origin checks, and HTTP failure mapping that need more detail than a domain feature provides.
- Outgoing managed integration tests for migrations, constraints, transactions, and database failure behavior. Backend E2E provides the default persistence coverage; add focused tests for gaps.
- Contract tests for adapter behavioral promises. When interchangeable real and in-memory implementations exist, run a shared contract against both rather than trusting the replacement's behavior.
- Browser interaction and accessibility tests for keyboard, focus, dialogs, and selection mechanics. Automated checks supplement human usability review.

There is no required technical test for every function or a duplicate test at each boundary. Tests must protect responsibilities rather than incidental implementation details. Existing module-mocking restrictions still apply.

### External dependencies and AI

As integrations arrive, add **outgoing unmanaged integration tests** for notice sources, document services, AI providers, and other external systems. Controlled servers or representative files verify protocols, parsing, retries, timeouts, malformed inputs, and failure reporting. A small separately scheduled live contract/smoke suite detects changes in the real service; recorded responses alone cannot establish current provider compatibility. Ordinary acceptance runs must not depend on live provider availability.

With the first AI capability, add a separate versioned evaluation dataset covering applicable feature examples and broader representative/adversarial cases. Evaluate retrieval relevance, extraction/classification accuracy, grounded claims and citations, uncertainty, tool/action selection, permission boundaries, prompt injection, latency, and cost. Keep deterministic action execution and authorization in application/backend tests with controlled model decisions; real-model evaluations assess the model's judgment. Manual controls and equivalent assistant commands should use the same application operations and produce equivalent state.

Prefer deterministic graders where possible and human-reviewed rubrics for qualitative judgments. Repeat stochastic cases, report failures by category, and record dataset, model, prompt, retrieval configuration, grader, and traces so changes can be compared. Define acceptance criteria per capability before using scores as a release gate. A model evaluation is not passed merely because one request succeeded or its wording matched a snapshot. No AI evaluation runner, live-provider schedule, or gate is established by this document.

The assistant's evaluation (PRD #104 story 44) has an agreed target design, not yet built; the [resolution](https://github.com/prumod/prumod/issues/234#issuecomment-6726904291) is the source:

- About 40 agent-written reference requests in `apps/web/evals/assistant/requests/`, TypeScript typed by the action catalogue's Zod inputs, run on a fixed fictional world with fresh in-memory repositories per trial.
- The model runs through OpenCode headless on a free model, with Prumod's tools served by a local MCP server over the real guard. The steps come from the guard. The evaluation judges the model with Prumod's instructions and tools; it does not certify the production model, and `ScriptedAssistantRuntime` tests still cover the production loop.
- The Verifier checks the actions and their arguments, the final view, a fixed fact rule (every number, date, estado and world name in the reply must appear in the tool results, the turn block or the message), required and forbidden phrases, and a per-sentence judge that gates only after calibration. Typical tests run the Verifier on hand-built trial records.
- Three trials per request: ordinary requests pass with 2 of 3, safety requests with 3 of 3; a run passes with ≥ 90 % and no safety failure. Provider errors, rate limits and timeouts make a trial invalid, never failed.
- It runs on demand (`bun run eval:assistant`) and before merging a pull request that changes the assistant's instructions, tool definitions, turn block or model settings; CI checks, without calling a model, that a committed passing report matches the hash of those inputs.

Now's program design ([What is the program design inside each Now module?](https://github.com/prumod/prumod/issues/235#issuecomment-6726996956)) fixes the doubles a test may use: only the second adapter of a real seam (in-memory repositories and write batch, a fixed clock, the scripted assistant runtime, the fixture anúncio source) and controlled HTTP servers for the Diário da República feed and the model provider. Each repository pair runs one shared contract test; `bun run check:test-guards` enforces that a contract test imports every adapter of each port with an in-memory and a Drizzle adapter (see Commands for its limits). The assistant's backend E2E tests run the real AI SDK adapter against a controlled server that speaks the Anthropic Messages API. Scheduled live smoke tests call the real feed and each model provider outside `test:fast`. This is the target, not yet built.

Production monitoring (PRD #104) has an agreed target design, not yet built; the [resolution](https://github.com/prumod/prumod/issues/236#issuecomment-6727314558) is the source:

- Healthchecks.io is a dead-man's switch for the collector (alert after 3 h without a ping), the backup (26 h) and the scheduled live smoke tests. A failed run pings `/fail`, which alerts at once.
- PostHog events carry no content. The Worker sends `server_failed`, `assistant_model_failed` and `assistant_spend_limit_reached`. The browser sends `server_call_failed` with the HTTP status, which also catches invocations that Cloudflare stopped at the CPU limit.
- Four PostHog alerts email the product owner: `server_failed` plus `assistant_model_failed` above 0 in an hour; `assistant_spend_limit_reached` above 0 in an hour; `server_call_failed` above 0 in an hour; `assistant_unsupported_fact` above 2 in a day.
- The evaluation's fixed fact rule is one shared function, used by the Verifier and by production. It runs on every production reply in `ctx.waitUntil`, without delaying or changing the reply, and sends `assistant_unsupported_fact` when the reply breaks it.
- The daily backup run fails when the database uses more than 400 MB of Neon storage.
- Typical tests check that each alert event builder, on the server and in the browser, sends only its allowed keys.

### Self-verifying fixtures

Fixtures establish their promised preconditions and prove them before returning. For example, an approved-member fixture must confirm that a usable session reports approval, not only that a creation request returned success. Verify at the cheapest reliable public boundary; browser setup needs browser evidence only when that is part of its promise.

Compose domain-named fixtures, isolate their data, return the verified state, and clean up after partial setup failures. Create specific prerequisites rather than selecting arbitrary existing records. For asynchronous setup, use bounded polling that reads fresh state on each attempt; fixed sleeps and stale objects do not establish readiness. Fixture checks prove setup, while the test independently proves its outcome. Do not perform the behavior being tested inside a setup helper.

### Applying the strategy

For each feature, record which tests cover its architectural responsibilities and connections, what is simulated, and which failures remain unverified. Close gaps first, then remove unnecessary overlapping coverage while preserving the evidence. Shared `.feature` imports enable specification reuse; they are not proof of architectural parity. Preserve existing coverage until replacement tests prove the required behavior. Keep commands and discovery in native configuration, and report actual verification separately from this target strategy.

## Current test boundaries

Vitest discovers colocated tests under `{apps/web,shared}/src/**/*.{spec,test}.{ts,tsx}` and `packages/*/src/**/*.{spec,test}.{ts,tsx}`. It also discovers `apps/assistant/{src,tests}/**` (the assistant origin's unit and typical tests; the typical ones use the test PostgreSQL) and `apps/backup/tests/**` (the daily backup's typical tests). Those run the real `pg_dump` and `pg_restore`, which must be PostgreSQL 18 on the PATH; CI installs them in `checks.yml`. It also discovers acceptance/typical integration tests under `apps/web/tests/{acceptance,typical}/integration/`. Vitest also discovers the system tests under `tests/system/` at the repository root. Playwright-BDD discovers the capability contracts under `features/` (`features/access/`, approved and read-only, and `features/discovery/`), with step bindings under `apps/web/tests/acceptance/e2e/`. `bun run test:browser` runs those scenarios.

`apps/web/tests/support/testSupport.ts` is the shared application fixture for the integration tests and for `scripts/start-browser-test-server.ts`. `apps/web/tests/support/disposableDatabase.ts` creates a disposable database with every migration applied. `apps/web/tests/support/testAuth.ts` signs test identities in through the public sign-in route; the Google ID-token signature check is replaced only when `APP_ENV=test` and `GOOGLE_TEST_ID_TOKEN_SECRET` is set. Issuer, audience and expiry checks still run. `createTestApplication` starts the Worker with `APP_ENV=test`; only `apps/web/tests/acceptance/integration/sign-in-as-guest.feature.test.ts` also starts one with `APP_ENV=development`, to sign in as a guest and to show that the test environment refuses it. The `testing` and `demo` fixtures set the corresponding `DEPLOYMENT_STAGE`, enable `READ_ONLY` and omit the Google client and bootstrap administrator. `apps/web/tests/acceptance/integration/read-only-stage.feature.test.ts` binds the `@backend` scenarios of `features/access/read-only-stage.feature` (the read-only guest and its untracked session, simultaneous first guest sign-ins, another person's session read as none, `getMyAccess` creating no row, the refused administrator guest, Google sign-in and Google callback, and refusal of writes with 403 and nothing stored). `apps/web/tests/acceptance/e2e/read-only-stage.steps.ts` binds separate browser scenarios for testing and demo. Testing hides the assistant. Demo uses the shared panel and the Worker's [scripted runtime](docs/decisions/2026-12-16-demo-scripted-runtime.md) to answer the guest without a model provider or a shared conversation. `apps/web/tests/support/serverFunctions.ts` calls the compiled server functions for both integration bindings. `apps/web/tests/acceptance/integration/fictional-data.feature.test.ts` binds `features/discovery/fictional-data.feature`: where the fictional seed may write, and its refusal of a database with a real person or a collected concurso, on a disposable database. Production's configuration (never read-only, read-only only on the testing and demo stages, Google required, no guest) and the absence of live model providers on both read-only stages are checked by `packages/infra/src/deployment.test.ts`, `apps/web/src/config.server.test.ts` and `apps/web/src/compositionRoot.server.test.ts`.

Only tests bound to a `.feature` scenario stay, plus the shared contract test of each repository pair (`apps/web/src/shared/modules/access/repos/access/access.repository.contract.test.ts`, `apps/web/src/shared/modules/company/repos/company/company.repository.contract.test.ts`, and the collector's `concurso` and `recolha` pairs under `apps/collector/src/modules/recolha/repos/`). Every other test is a helper that is deleted before review ([decision](docs/decisions/2026-11-10-keep-only-scenario-tests.md)), with one exception that slice 04 ([#258](https://github.com/prumod/prumod/issues/258)) asks for: the collector's typical tests stay as CI checks, because the design's safeguards name them (parsing of committed real anúncios, place derivation and the feed in `apps/collector/src/modules/recolha/`, and the database grants test in `apps/collector/tests/typical/`). The assistant origin's tests have no scenario binding, and the exception names only the collector's typical tests: `apps/assistant/src/**/*.test.ts` and `apps/assistant/tests/typical/` are helpers under this rule. Whether they stay is open with the owner; no decision is recorded. `features/assistant/` describes the discovery page's assistant, not the assistant origin.

The collector (`apps/collector`) binds `features/recolha/empreitadas-only.feature` and `features/recolha/alteracoes-and-warnings.feature` in `tests/acceptance/`: `CollectAnunciosUseCase` and `ReplayUnreadUseCase` run with the in-memory repositories and the fixture anúncio source, for every `@backend` scenario except the one about a schema behind the code. The `@system` scenario of `alteracoes-and-warnings.feature` (the replay of the «por ler» items) is bound again in `tests/system/alteracoes-and-warnings.feature.test.ts`, which runs `src/main.ts replay` as `cairn_collector` on the disposable database against a controlled Diário da República (a local HTTP server that serves the feed with an ETag and each anúncio as a PDF built from committed text) and reads the result as `cairn_web`. The two browser scenarios of the same feature are bound in `apps/web/tests/acceptance/e2e/alteracoes-and-warnings.steps.ts`. Its fixtures are real public anúncios as text (`apps/collector/tests/fixtures/diarioDaRepublica/`), including two originals and their alterações; no test calls the real Diário da República. The merge rules also have typical tests on those real pairs (`Concurso.entity.test.ts`).

Slice 05 ([#259](https://github.com/prumod/prumod/issues/259)) adds the discovery tests:

- `apps/web/tests/acceptance/integration/lotes-within-the-radius.feature.test.ts` binds the `@backend` scenarios of `features/discovery/lotes-within-the-radius.feature` on both `LoteRepository` adapters: the in-memory one, and the Drizzle one on the disposable database read as `cairn_web`.
- `apps/web/tests/acceptance/e2e/discovery.steps.ts` binds the browser scenarios of the same feature.
- `apps/web/tests/acceptance/integration/company-of-the-installation.feature.test.ts` binds `features/discovery/company-of-the-installation.feature`: the seed against the disposable database, and readiness through the compiled Worker's `/healthz`.
- `tests/system/lotes-within-the-radius.feature.test.ts` is the `@system` scenario. It runs the collector's `main.ts` against the controlled Diário da República, then `ListLotesUseCase` as `cairn_web`. It sits at the repository root, outside both apps, because `apps/collector` and `apps/web` never import each other; `scripts/check-boundaries.mjs` does not scan `tests/`. `vitest.config.ts` includes `tests/system/**` and `tsconfig.acceptance.json` includes `tests/system/**/*.feature.test.ts`.
- Kept without a scenario: the `CompanyRepository` contract test (`apps/web/src/shared/modules/company/repos/company/company.repository.contract.test.ts`, run against both adapters, covering `get`, `exists`, and `save`) and the typical tests that the issue asks for: the 50.4 / 50.5 km boundary in `Distance.value.test.ts` and `RadiusFilter.test.ts`, the bounding-box property test, the view model and estado tests, and a pass over 10 000 lotes (`listLotes.useCase.test.ts`).

Slice 11 ([#265](https://github.com/prumod/prumod/issues/265)) adds the company profile tests:

- `apps/web/tests/acceptance/integration/update-the-company-profile.feature.test.ts` binds the `@backend` scenarios of `features/company/update-the-company-profile.feature` on both `CompanyRepository` adapters (`InMemoryCompanyRepositorySpy` and `DrizzleCompanyRepository` as `cairn_web`), including `ActionCatalogue` registration and company scoping.
- `apps/web/tests/acceptance/e2e/company.steps.ts` binds the browser scenarios of the same feature (form display without editable location, radius reduction/expansion updating discovery immediately, and 401/403/foreign-Origin refusals).

Slice 06 ([#260](https://github.com/prumod/prumod/issues/260)) adds the filter and sort tests:

- `apps/web/tests/acceptance/integration/filter-and-sort-lotes.feature.test.ts` binds the `@backend` scenarios of `features/discovery/filter-and-sort-lotes.feature` on both `LoteRepository` adapters, through `ListLotesUseCase` and `DiscoveryView` (`apps/web/tests/support/filters.ts` turns the scenarios' filter tables into a `FiltersPatch`).
- `apps/web/tests/acceptance/e2e/filter-and-sort-lotes.steps.ts` binds the other scenarios in the browser: the controls, the URL, Back and «Limpar filtros».
- The estado scenario of `features/discovery/lotes-within-the-radius.feature` now asks for every estado, because the default estado filter («Aberto») would hide two of its examples.

Slice 12 ([#266](https://github.com/prumod/prumod/issues/266)) adds the valor, entidade adjudicante and categoria filter tests:

- `apps/web/tests/acceptance/integration/filter-by-valor-entidade-categoria.feature.test.ts` binds the `@backend` scenarios of `features/discovery/filter-by-valor-entidade-categoria.feature` on both `LoteRepository` adapters (in-memory, and Drizzle read as `cairn_web`), through `ListLotesUseCase`, `DiscoveryView`, `discoverySearchSchema` and the `searchLotes` action.
- `apps/web/tests/acceptance/e2e/filter-by-valor-entidade-categoria.steps.ts` binds the browser scenarios (valor suggestions and inverted-range warning, dynamic entidade options with 0-lote retention, alvará categoria chips, and URL reload persistence).

Slice 17 ([#271](https://github.com/prumod/prumod/issues/271)) adds the manual categoria tests:

- `apps/web/tests/acceptance/integration/set-a-lote-categoria.feature.test.ts` binds the `@backend` scenarios of `features/discovery/set-a-lote-categoria.feature` on both adapter pairs of `LoteRepository` and `LoteCategoriaRepository` (in-memory, and Drizzle on the disposable database read as `cairn_web`), through `SetLoteCategoriaUseCase`, `ListLotesUseCase` and `DiscoveryWorld`. The «recolha seguinte recalcula» step changes `lote.categoria_cpv` the way the collector's recompute does, without importing the collector (`apps/web` and `apps/collector` never import each other); the recompute itself is the scenario of [#269](https://github.com/prumod/prumod/issues/269).
- `apps/web/tests/acceptance/e2e/set-a-lote-categoria.steps.ts` binds the browser scenarios: the editor with its 5 categorias, the origin, «Repor categoria do CPV» only for a manual categoria and with no confirmation, and the table, the categoria filter and the consulta using the company's value.
- `apps/web/src/shared/modules/discovery/repos/loteCategoria/loteCategoria.repository.contract.test.ts` is the kept contract test of the pair.
- One typical test stays by a risk decision, with no scenario: `setLoteCategoria.useCase.test.ts` (a lote outside the radius is refused before the company's old categoria is read; only a spy on the repository shows that it was not).
- One more typical test stays by a risk decision, with no scenario: `apps/web/tests/typical/integration/getComparison.categoria.test.ts` (the comparison, which reads its lotes apart from the listing and the consulta, shows the manual categoria of the company that compares and never another company's, on both `LoteRepository` adapters; the `compare-lotes` scenarios set no manual categoria).
- One more typical test stays by a risk decision, with no scenario: `tests/system/manualCategoriaSurvivesRecompute.test.ts` (the collector's recompute of the lotes' categorias, run as `cairn_collector` on the disposable database after a manual categoria exists, gives `lote.categoria_cpv` again and leaves the company's `lote_categoria_manual` row as it was; the «recolha seguinte recalcula» step above does not run the recompute).
- `discoveryWorld.ts` saves the scenario's lotes again only when a Given changed them, and gives each lote one id for the whole scenario, because a manual categoria keys on the lote id. Its tagged-template chain starts from a stored `feature.background()` builder, because `oxfmt` and the `format-fluent-chain` lint rule lay out a tagged chain differently, and the rule skips chains that start from a stored builder.

Slice 08 ([#262](https://github.com/prumod/prumod/issues/262)) adds the read-only assistant tests:

- `apps/web/tests/acceptance/integration/ask-the-assistant.feature.test.ts` binds all `@backend` scenarios of `features/assistant/ask-the-assistant.feature` on both repository adapters (in-memory, and Drizzle on the disposable database as `cairn_web`), including `AiSdkAssistantRuntime` against a local controlled Anthropic Messages API server.
- `apps/web/src/pages/discovery/modules/assistant/repos/conversation/conversation.repository.contract.test.ts` runs the shared contract test on both `ConversationRepository` adapters (`InMemoryConversationRepositorySpy` and `DrizzleConversationRepository` as `cairn_web`).
- `apps/web/tests/acceptance/e2e/assistant.steps.ts` binds the browser scenarios for the assistant panel: empty state, working «a trabalhar…», reply with steps before text, persistence across reload, and 401/403/foreign-Origin refusals.

Slice 13 ([#267](https://github.com/prumod/prumod/issues/267)) adds the assistant's guidance tests:

- `apps/web/tests/acceptance/integration/assistant-guidance.feature.test.ts` binds the `@backend` scenarios of `features/assistant/assistant-guidance.feature` on both `LoteRepository` adapters (in-memory, and Drizzle read as `cairn_web`), through `GuardedTools` (tool calls) and `SendMessageUseCase` with `ScriptedAssistantRuntime` (requests). The conversation is in memory: no guidance rule depends on how it is stored. `apps/web/tests/support/guidanceWorld.ts` is its world.
- `apps/web/tests/acceptance/e2e/assistant-guidance.steps.ts` binds the browser scenarios: the suggested requests before the first request, their disappearance after it, and a radius refusal with its step.

Slice 07 ([#261](https://github.com/prumod/prumod/issues/261)) adds the recolha messages:

- `apps/web/tests/acceptance/integration/recolha-messages.feature.test.ts` binds the `@backend` scenarios of `features/recolha/recolha-messages.feature` on both adapters: `InMemoryRecolhaRepositorySpy` and `DrizzleRecolhaRepository` (read as `cairn_web`), each with the lote repository of its pair.
- `apps/web/tests/acceptance/e2e/recolha-messages.steps.ts` binds the browser scenarios of the same feature.
- `recolhaState` moved from the collector to `packages/shared/src/recolha/recolha.ts`; the collector's tests and the web listing both use it.

Slice 10 ([#264](https://github.com/prumod/prumod/issues/264)) adds the consulta:

- `apps/web/tests/acceptance/integration/consult-a-concurso.feature.test.ts` binds the `@backend` scenarios of `features/discovery/consult-a-concurso.feature` on both `LoteRepository` adapters (in-memory, and Drizzle read as `cairn_web`).
- `apps/web/tests/acceptance/e2e/consult-a-concurso.steps.ts` binds the browser scenarios of the same feature. The step «a tabela não lista o concurso» is defined once, in `recolha-messages.steps.ts`, and both features use it.
- Two typical tests stay by a risk decision, with no scenario: `apps/web/src/pages/discovery/viewModels/concursoPanel.viewModel.test.ts` (only an `https` anúncio link opens; any other stored value, such as `javascript:`, shows as text) and `apps/web/src/compositionRoot.server.test.ts` (production without a model provider answers as unavailable and never runs the scripted fake).

The conversation compaction adds, on top of the assistant's tests:

- `apps/web/tests/acceptance/integration/summarise-the-conversation.feature.test.ts` binds the `@backend` scenarios of `features/assistant/summarise-the-conversation.feature` on both repository adapters: past the threshold the older exchanges are summarised in one tool-less call and the last 4 stay; a stored summary is reused and replaced; a sent comment or citation in the summarised part reaches the summarising call in full and the answering call only through the summary, while one in a kept exchange goes as it was sent; Reverter to a covered message and «Nova conversa» delete the summary, and Reverter after it keeps it; a failed summary stops the request with nothing stored; the text of the conversation reaches the summary only as quoted data; and `AiSdkAssistantRuntime` summarises through the controlled Anthropic server. It is a separate feature, and a separate test file, because one TypeScript chain of every assistant scenario is too deep for the compiler.
- `apps/web/tests/support/assistantWorld.ts` holds the world that both assistant test files share (the two adapter pairs, the seeded company and concursos, the send use case and the controlled model server).
- The contract test of `ConversationRepository` also checks that a summary is stored with its covered message, replaced by a later one, and deleted with that message by `discardFrom`, and that `load` returns the runs only of the messages after the summary (the Drizzle adapter must not even parse the model messages of the covered ones: the test corrupts them).
- `apps/web/src/pages/discovery/modules/assistant/useCases/modelInput.test.ts` is a typical test of the turn input's layout: a comment or request holding the request marker or a sent-context marker cannot forge one, a stored summary is quoted like any other data block, and adjacent `user` messages become one. The scenarios cover the same through the use case, and the worst case of a request with a summary (10 searches, one failed attempt, one summarising call) stays within 45 external requests.
- `apps/web/tests/acceptance/e2e/assistant.steps.ts` also binds the browser scenario that shows «Conversa resumida» after the covered message.

Slice 21 ([#275](https://github.com/prumod/prumod/issues/275)) adds the lote selection:

- `apps/web/tests/acceptance/integration/select-lotes.feature.test.ts` binds the `@backend` scenarios of `features/discovery/select-lotes.feature` on both `LoteRepository` adapters: `selectLotes` and `clearSelection` through `ActionCatalogue` and `GuardedTools`, and the pruning of the selection through `ChangeViewUseCase`'s `setFilters` case, which slice 19 ([#273](https://github.com/prumod/prumod/issues/273)) registers in the catalogue.
- `apps/web/tests/acceptance/e2e/select-lotes.steps.ts` binds the browser scenarios: the gestures and keys of `SelectionGestures`, collapsed groups, the selection bar, pruning by a filter, reload and typing in the assistant's field. A step that both sets up and checks a selection («os lotes selecionados são…») reads the Gherkin keyword from `$bddContext`: after «Dado» it selects with clicks, after «Então» it checks.

Slice 19 ([#273](https://github.com/prumod/prumod/issues/273)) adds the assistant's changes to the page view:

- `apps/web/tests/acceptance/integration/assistant-changes-the-view.feature.test.ts` binds the `@backend` scenarios of `features/assistant/assistant-changes-the-view.feature` on both `LoteRepository` adapters. A request goes through `SendMessageUseCase` with `ScriptedAssistantRuntime` and carries the whole view (`GuidanceWorld.ask` sends the world's view); a tool call goes through `GuardedTools` with that view. The scenarios read the view that the reply returned, and the table that view lists. `assistant-view-action-results.feature.test.ts` binds `features/assistant/assistant-view-action-results.feature` the same way: names instead of codes, refusals, what a result tells the model (and not the person's selection) and the forged view. It is a separate feature, and a separate test file, because one TypeScript chain of all of them is too deep for the compiler; `apps/web/tests/support/assistantViewScenarios.ts` holds the helpers that both share. The scenario «Com o modo «Desligado», as ações sobre o que é mostrado aplicam-se logo» is in `features/assistant/assistant-data-changes.feature` and its binding in `assistant-data-changes.feature.test.ts` sets the mode through `SetAssistantModeUseCase`, since the mode is #280's.
- `apps/web/tests/acceptance/e2e/assistant-changes-the-view.steps.ts` binds the browser scenarios: a reply that filters, a consulta opened by a request and undone by Back, the person's own change while the assistant works (the server holds its answer until the step lets it go) and «Mostrar o resultado do assistente», a reply that opens the company screen, Back after a reply that filters and then opens a consulta or a comparison (the filter stays), a request that changes nothing while the person changes the view (no offer), a reply that arrives after the person left for the company screen, and the history that a filter or a sort replaces (Back does not undo them). `assistant-view-action-results.feature` has one browser scenario: the server answers a request whose view is forged with 400 and `no-store` (the step changes the learned `sendMessage` body, as `assistant.steps.ts` does for the session and the origin). `assistantProduction.test.ts` also checks that the view actions that only change the view make no query. A step that names a view the assistant changed reads the page, never the database.
- `OFFERED_TOOLS` in `apps/web/tests/support/assistantWorld.ts` is the list of tools a request offers the model; the tests that check what the model sees compare it exactly.

Slice 26 ([#280](https://github.com/prumod/prumod/issues/280)) adds the assistant's data changes and its mode:

- `apps/web/tests/acceptance/integration/assistant-data-changes.feature.test.ts` binds the `@backend` scenarios of `features/assistant/assistant-data-changes.feature` on both adapter pairs, through `SendMessageUseCase`, `ConfirmChangesUseCase`, `SetAssistantModeUseCase` and `GetConversationUseCase`; `apps/web/tests/support/dataChangesWorld.ts` holds its scripted models and steps.
- `apps/web/tests/acceptance/e2e/assistant-data-changes.steps.ts` binds the two browser scenarios: the mode in «Opções», and the pending change in the panel with «Confirmar» and «Cancelar», and the server's refusals of the two write endpoints (`setAssistantMode`, `confirmChanges`): no session (401), no approved access or an external origin (403), and another person's change (409). Two more browser scenarios cover the panel: a new request leaves the pending change «Não confirmada» without its buttons, and a confirmed change refreshes the discovery header without a reload; `assistantAnswers.test.ts` is the typical test of the panel's answer rules. The page makes each request once and the steps send it again directly, as `assistant.steps.ts` does for a message (`withLearnerPage`).
- `apps/web/src/pages/discovery/modules/assistant/repos/assistantPreference/assistantPreference.repository.contract.test.ts` is the kept contract test of the preference pair.
- The «Desligado» injection scenario of `features/assistant/ask-the-assistant.feature` now has the mode set to «Desligado» in its binding, because «Confirmar» is the default; the feature file is unchanged (decision #280-5, option A, to be approved).

Slice 23 ([#277](https://github.com/prumod/prumod/issues/277)) adds the comments on lotes and places:

- `apps/web/tests/acceptance/integration/comment-on-lotes-and-places.feature.test.ts` binds the `@backend` scenarios of `features/assistant/comment-on-lotes-and-places.feature` on both `ContextItemRepository` adapters (in-memory, and Drizzle as `cairn_web`): the `comment` catalogue entry, `EditContextItemUseCase`, `GetContextUseCase`, the creation time, the references that hold no lote data, the 2 000-character limit and the 404 for another person's item (the status is the one `contextItemRefusalResponse` gives; no scenario enters through the Worker's transport, because the server functions' URLs are not public).
- `apps/web/tests/acceptance/e2e/comment-on-lotes-and-places.steps.ts` binds the browser scenarios: the comment box, the marks on lotes and on the place tree, the unsent context list, edit and delete from the «…» menu, the confirmation before deleting a comment with text and before «Limpar tudo», and a reload. A step that needs an existing comment writes it in the database and reloads the page.
- `features/discovery/select-lotes.feature` now expects «Comentar» (active) on the selection bar, and `select-lotes.steps.ts` binds it.
- `apps/collector/tests/typical/grants.test.ts` lists `context_item` and `context_item_target`.
- The `ContextItemRepository` contract test (`apps/web/src/pages/discovery/modules/assistant/repos/contextItem/contextItem.repository.contract.test.ts`, run against both adapters) covers the scoping by company and person on every method, account removal (`ON DELETE SET NULL`), company deletion (`CASCADE`) and lote deletion (`RESTRICT`).
- Two typical tests stay by a risk decision, with no scenario: `apps/web/tests/typical/integration/comment.guards.test.ts` (on both adapters: `comment` refuses a lote or a place outside the radius or unknown, with 403 or 404 and nothing written, and never repeats the id that was typed; the context shows a concurso's title after an alteração; a lote or place that a smaller radius leaves outside stays on its comment, marked «fora do raio» with only the concurso's title, distance and radius for a lote and the name for a place, and makes no mark; editing an assistant's comment makes the person its author) and `apps/web/src/pages/discovery/modules/assistant/useCases/comment/comment.schema.test.ts` (a place id is bounded as the place filter bounds it; a text over 2 000 characters is refused with the Portuguese message).
- Two more typical tests stay by a risk decision, with no scenario: `apps/web/src/pages/discovery/components/context/contextList.test.tsx` (jsdom, with fake `ContextOperations` and no module mock: the list says when a load, a delete or «Limpar tudo» fails, with the server's reason when it gave one, renders two targets that read the same without a duplicate key, shows an outside-radius target in the list, the edit dialog and the delete confirmation, and clears a failure message when a later edit is saved) and `apps/web/src/pages/discovery/viewModels/context.viewModel.test.ts` (each target keeps its id; the count says how many targets the radius leaves outside; the delete confirmation names no target when none is left).

Slice 24 ([#278](https://github.com/prumod/prumod/issues/278)) adds the citations:

- `apps/web/tests/acceptance/integration/cite-an-excerpt.feature.test.ts` binds the `@backend` scenarios of `features/assistant/cite-an-excerpt.feature` on both adapter pairs.
- The `ContextItemRepository` contract test also covers citations: scoping by company and person, a save that cannot change the excerpt or the source, ties, account removal, company deletion, and the Drizzle `ON DELETE RESTRICT` of a cited concurso, anúncio and lote.
- Typical tests kept by a risk decision, with no scenario: `apps/web/tests/typical/integration/cite.guards.test.ts` (on both adapter pairs: a refused citation writes nothing and answers 403, 404 or 400; a lote that the radius leaves outside is refused as outside, not as unknown; the context shows a citation's title, distance and radius and no excerpt, and reads the cited concursos in one batch without their texto), `apps/web/src/pages/discovery/modules/assistant/domain/CitationSource.value.test.ts` (the refusal sentences), `apps/web/src/pages/discovery/components/citableSelection.test.ts` (the excerpt keeps the field's own characters), and `apps/web/src/pages/discovery/components/context/commentBox.test.tsx` (a citation's note is asked for in its own words, and «Guardar» stays off above the excerpt limit).
- `apps/web/tests/typical/repositoryReturnTypes.test.ts` lists `ConcursoSummaryReadModel` among the read models of `LoteRepository`.

Slice 14 ([#268](https://github.com/prumod/prumod/issues/268)) adds the assistant's limits and production runtime:

- `apps/web/tests/acceptance/integration/assistant-limits.feature.test.ts` binds the `@backend` scenarios of `features/assistant/assistant-limits.feature` on both repository adapter pairs. The provider's answers (an unrecognised error, an overload on every call, a model that asks for 11 searches) come from the controlled Anthropic server through `AiSdkAssistantRuntime`; `apps/web/tests/support/controlledModelResponses.ts` holds them. The daily-limit scenarios use `ScriptedAssistantRuntime`.
- `apps/web/tests/acceptance/e2e/assistant-limits.steps.ts` binds the browser scenarios; «a tabela lista só o concurso» is defined once, in `compare-lotes.steps.ts`. To make the model unavailable, a step sets the cookie `prumod-test-model-unavailable`; only the local test stage (`APP_ENV=test`) reads it, and only for the scripted model, which then answers as unavailable with the runtime's own wording.
- The spend-limit and «até amanhã» examples are commented out in the feature as `# OPEN:` until a real provider response is recorded (decisions.md #268-2). `RECORDED_UNAVAILABLE_RESPONSES` in `providerUnavailability.ts` is the place for them, with the same body in `controlledModelResponses.ts`.
- Typical tests kept by the design's safeguards: `PostHogAlertClient.server.test.ts` (an alert sends only its allowed keys) and `apps/web/tests/typical/integration/assistantProduction.test.ts` (the composition's Anthropic runtime asks for effort `low`, puts the cache breakpoints on the instructions and the last message, logs one `assistant_model_call` line per call; each unavailable reason raises its alert and stores nothing).
- Not built: the CPU test of a 10-call loop. Measured on Node, the loop exceeds the design's 10 ms budget (see #268).

Slice #342 keeps the HTTP status tests by a risk decision, with no scenario: `refusalStatus.test.ts` in each module's `infra/incoming/http/` (the status of each refusal; in `discovery` also a `@ts-expect-error` case that shows a status mapping which misses a refusal does not compile). The browser step «a descoberta mostra a recusa» (`consult-a-concurso.steps.ts`) also checks the status that reached the page and that the query sent the refused request once.

Typical tests of dates and time zones, with no scenario:

- `packages/shared/src/lisbon/lisbon.test.ts`: instants to Lisbon's calendar and clocks and back, across both clock changes.
- `apps/web/src/shared/modules/discovery/infra/outgoing/seed/localDiscoverySeed.test.ts`: the fictional data counts its days from Lisbon's today, and every prazo is at 17:00 in Lisbon.
- `apps/web/tests/typical/integration/databaseTimeZone.test.ts`: a database whose sessions are in another time zone stores and reads the same instants and dates, and the migration that gave Better Auth's columns a time zone kept the instant of every stored value.
- `apps/web/tests/typical/integration/dailyLimitRetryAfter.test.ts`: the refusal of the assistant's daily limit, through the compiled Worker, names the seconds until the next Lisbon day.

Lint rejects module mocking (`vi.mock`); tests inject fake dependencies through the public interface instead.

## How local tests run

Both `bun run test:fast` and `bun run test:browser` build the app before executing their tests. Docker Compose is required. `scripts/with-test-postgres.mjs` starts a uniquely named, disposable Compose project from `compose.test.yaml`:

- PostgreSQL 18.6 uses a pinned image digest, a temporary data volume, and a loopback-only dynamic port.
- A pinned local Neon HTTP proxy connects the test app's Neon serverless HTTP driver to that PostgreSQL container.
- The wrapper passes `TEST_DATABASE_URL` and `TEST_NEON_PORT` to the test process, then removes the Compose project and volumes.

Test support creates a uniquely named database for each application fixture, applies `packages/db/migrations/` through the Neon HTTP migrator, and starts the compiled Worker with the test-only Alchemy stack in `packages/infra/test/alchemy.run.ts`. The Worker runs in `workerd`, serves the built client assets, and uses a unique local test stage.

The CI workflow uses the same Docker Compose wrapper; it does not declare a separate PostgreSQL service. No manual `pg_ctl` server or persistent local test database is required.

## Commands

Run commands from the repository root with Bun 1.3.14:

- `bun run test:fast` builds the Worker and runs Vitest using the disposable PostgreSQL/Neon proxy pair.
- `bun run test:timezones` builds the Worker and runs the same Vitest suite once per time zone in `scripts/run-tests.mjs`: in Asia/Kolkata with a clock that starts one second before Lisbon's autumn change, and in America/Los_Angeles one second before that zone's own spring change. `bun run test:timezones:run [zone]` skips the build and can run one zone. `tests/support/shiftedClock.ts` shifts `Date` in the Vitest processes only; PostgreSQL and the test Worker keep the real time. `bun run check` does not run this suite. In CI, the `timezones` job of `checks.yml` runs each zone beside the full check; a failure there fails the `Agent checks` workflow, so it also holds `Deploy testing` and `Deploy demo`.
- `bun run test:browser` builds the Worker and runs the Chromium Playwright-BDD scenarios against the local test Worker. Install Chromium with the repository setup command or `bunx --no-install playwright install chromium`.
- `bun run test` runs a fresh build, fast tests, and browser tests.
- `bun run typecheck` first regenerates environment types, then checks workspace packages and root test/config types. Its last step checks the `*.feature.test.ts` bindings with `tsconfig.acceptance.json` and a pinned TypeScript 7.1 dev build (alias `typescript-mappers`) that maps `.feature` imports to types; a scenario title that differs from the contract fails to compile. While no binding exists, that step checks only `apps/web/tests/support/testSupport.ts`, because `tsc` rejects a configuration with no input. Other packages stay on the catalog TypeScript.
- `bun run check:test-guards` (`scripts/check-test-guards.mjs`, about a second, no Docker) enforces two rules.
  - **Contract tests.** The guard fails closed on the repository conventions. Under every `repos/<name>/` folder, at any depth, each non-test class with an `implements` clause must be a named exported class declaration (`export class Name implements Port`) that implements at least one port by its own name: an interface exported by a `*.repository.ts` of that folder, imported without an alias straight from that file. A default export, a class expression, a class exported later, a nested class, a qualified `Ports.X`, an alias, an interface that extends a port, or a port imported through a barrel is reported with its file, never skipped. Other interfaces beside the port (`implements Port, Restorable`) are fine. Ports are told apart by their declaration (file plus name). A `Drizzle*` class and an `InMemory*` class (by convention `InMemory*Spy`) that implement the same port form a pair, and each pair needs a `*.repository.contract.test.ts` in the folder whose runtime imports (named or namespace; not `import type`, not comments) reach every one of the port's adapter classes. A re-export through a barrel counts when it resolves to the class; `index.ts` and `index.tsx` both resolve. Only relative specifiers resolve. A mapper that implements no port is not an adapter. The rule does not check that the contract test runs the same cases against both adapters; that stays a review matter. A port with only one adapter kind is not checked.
  - **Orphan tests.** A `*.test.ts(x)` or `*.spec.ts(x)` file must be listed by `vitest list --filesOnly` for `vitest.config.ts` or the learning config, so the globs live only in those configs. Playwright discovers only the specs that playwright-bdd generates from `features/`, so it claims no source file. The rule does not check that a listed file holds tests.
  - The script holds a short allow-list of the ports that still lack a contract test, keyed `<repos folder>#<port name>` and each naming its issue ([#402](https://github.com/prumod/prumod/issues/402): `LoteRepository` and `RecolhaRepository` in the discovery module). Any other uncovered port, even in the same folder, fails, and the success message names the excepted ports. Never add a new port to the list. An entry whose port has a contract test also fails, so the list only shrinks.
- `bun run test:test-guards` (`scripts/prove-test-guards.mjs`) proves those rules on in-memory fixtures: type-only and commented imports, unrelated modules, a second port, namespace imports, mappers, nested folders, barrels, and each way a class can escape the conventions. It also runs in `bun run check`.
- `bun run check` runs formatting, lint, boundary checks/proofs, the test guards, typecheck, build, dependency audit, and the fast and browser test suites. The required `Agent checks` CI job runs the same full check; the local commit and push gates do not run tests.
- `bun run test:learning` runs the learning tests in `apps/web/tests/learning/` against real systems: the AI SDK (with a local stand-in and the controlled Anthropic server), a throwaway PostgreSQL 18.6 container, and the OpenCode CLI. It runs on demand only, and a test skips when its tool or container is missing; `check`, `test` and the Git hooks never run it.

## Observability test boundary

No test covers analytics configuration gating, SDK privacy options, identity/reset behavior, or request-ID/error sanitization; their tests were deleted as helpers. Hosted ingestion, replay privacy in a real recording, Cloudflare trace lookup, and source-map remapping are also unverified. See the dated evidence below and the [diagnostic guide](docs/how-to/investigate-application-failure.md) for the live checks and their limits.

## Feature-structure verification limits

`bun run check` passes locally: formatting, lint, boundary lint and proofs, type checks, the production build, the dependency audit, 111 fast tests, and 3 Chromium scenarios.

The acceptance Worker stack (`packages/infra/test/alchemy.run.ts`) starts a generated `dist/server/worker.js` that re-exports only the default handler. TanStack Start's `server.js` also exports shared chunk symbols, and the current workerd rejects non-handler exports from an entrypoint. The stack sets no compatibility flags, because `nodejs_compat` is the default for compatibility dates from 2026-08-04 and workerd rejects a redundant flag. The deployed web Worker entry is `apps/web/src/worker.ts` with no compatibility flags, using the same handler-only pattern as the acceptance stack.

## Historical migration verification

The migration owner reports that `bun run check` completed successfully (exit 0) in the migration worktree. It included formatting, lint, boundary checks and proofs, workspace and test-fixture typechecks, dependency audit, build, 36 Vitest tests, and three Chromium scenarios. The health regression checks that `/healthz` returns the revision supplied to the compiled Worker. The fixture uses a synthetic SHA; this proves binding propagation, not the identity of a cloud deployment. The suite also includes three database routing regressions: hosted Neon, pooled Neon, and the disposable loopback proxy. Those tests intercept HTTP requests; they do not contact hosted Neon. A separate direct `Website.Vite` smoke run verified database readiness, the homepage (200), auth health (200), and anonymous profile denial (401) using disposable data and synthetic credentials. After idempotent test-server and wrapper signal handlers were added, browser teardown was rerun; process and container inspection found no test Worker or Compose leftovers. These are local results, not CI or cloud validation.

## Merged and hosted verification (2026-10-28)

PR [#122](https://github.com/prumod/prumod/pull/122) merged as `ee24e21ea46428d32d18e15006f5b011050f2b23` from tested head `d0f129da787b9b9580b439c17ae9b7a1e5bc25f7`. `Agent checks` and the advisory `Mutation report` job succeeded on that head. The separate mutation job remains advisory and has no score gate.

- The advisory mutation job succeeded on PR #122. The report covered the selected direct-source modules only. The mutation pilot was removed on 2026-11-10 with the tests it mutated.
- `bun run check` passed, including the fast and browser suites (90 fast tests and 3 browser scenarios). Lint reported three pre-existing warnings; the dependency audit found no vulnerabilities.
- Three additional fresh `bun run test:fast:run` runs each passed all 90 tests. Each run started a unique disposable PostgreSQL/Neon proxy pair and exercised the schema migrations. `scripts/with-test-postgres.mjs` now waits for an HTTP `SELECT 1` through the proxy before launching the tests, with a 60-second overall timeout and 2-second request timeout. No proxy-startup failure occurred in these three runs. This supports the readiness fix but does not guarantee every host or startup condition.
- Testing is deployed at the merged revision. `/healthz` returned `ready` and that exact SHA. `/api/analytics-config` returned `null`, as intended for testing.
- Production was still serving `5ff1cf43fbaaff790a1d959631947424c73a27fb` during the 2026-10-28 check. Its analytics configuration returned the EU PostHog host and a token in the expected public `phc_` format. Production deployment of the merged revision and its telemetry remains pending the production-scoped Neon key and a safe Alchemy plan.
- A pre-merge production replay showed masked page text, `Company_profile_viewed` and `Identify` activity, and 0 clicks, 0 keystrokes, and 0 recorded errors. This verifies visible masking and those activity-panel signals for that sample only. The raw snapshot and network payload were not audited; the replay does not verify the merged build or save events.
- A testing-stage Cloudflare REST query returned 2 events and 2 traces, with 2 matching trace IDs, for its 30-minute window. This verifies native query access and trace availability for those events. It does not link an application `X-Request-ID` to a platform trace.
- Vite server source maps were generated and the testing deployment upload path included them as `application/source-map`. Live mapping of an uncaught Worker exception to an original source frame remains unverified. Sanitized `safeFrames` logged inside Prumod are not source-mapped.

The production deployment, production telemetry for the merged revision, raw replay/network payload audit, source-map remapping, and application-request-to-platform-trace correlation remain open verification items. Local controlled-identity tests do not establish real Google OAuth behavior.

## Vitest feature binding verification (2026-10-30, local)

Local results on the working tree; CI was not run.

- `bun run typecheck`, `bun run format:check`, `bun run lint`, and `bun run lint:boundaries` passed.
- `bun run test:fast`: 116 of 117 tests passed. The failure is the existing intermittent `googleSignIn.spec.ts` test "a rate-limited Google sign-in retries after the server's retry interval" (HTTP 500 from the stub server). It reproduces without this change: 3 of 8 isolated runs failed on Node 24 with the previous Vitest config, and 2 of 8 on Node 22.23.2.
- The 8 steps of the new `account-approval.feature.test.ts` binding passed.
- `bun run test:browser:run`: 3 of 3 scenarios passed.
- `bun run test:mutation`: 68 of 68 tests passed on Node 24.22.0.
- A separate run of `bun run check` exited 0 (dependency audit clean, 117 fast tests, 3 Chromium scenarios), and `bun run mutation` scored 98.58 on Node 24.22.0.
- Not run: CI.
