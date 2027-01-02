# Web acceptance tests: decisions recorded in code

## Status

Accepted

## Context

These decisions were written as code comments until comments were banned ([ADR 0012](0012-no-code-comments.md)). Each entry keeps the reason a reader cannot get from the code, and names where it applies. Paths are under `apps/web/tests/acceptance/` unless they start at the repository root.

## Decisions

### All suites

#### Each scenario is bound once: `@backend` in integration, the rest in the browser

The integration files bind the `@backend` scenarios and the scenarios without that tag are bound in Playwright. The integration scenarios run on both repository adapters, in-memory and Drizzle on a disposable Postgres. The Drizzle one reads as `cairn_web`, so its grants are exercised. `tests/system/` at the repository root binds what needs the controlled Diário da República and the collector, which need a real database.

Applies to: `integration/*.feature.test.ts` (`bind`), `e2e/*.steps.ts`, `integration/lotes-within-the-radius.feature.test.ts` (scenario «Os anúncios recolhidos do Diário da República aparecem na tabela dentro do raio»)

#### A check of absence waits for a positive signal first

An assertion that something is missing also passes on a page that has not loaded or settled. Each such check first waits for something that must be there: the reply, the row, the turn or the loaded listing. After a revert, the panel is read again before the check.

Applies to: `e2e/assistant-guidance.steps.ts`, `e2e/cite-an-excerpt.steps.ts`, `e2e/comment-on-lotes-and-places.steps.ts`, `e2e/discovery.steps.ts`, `e2e/recolha-messages.steps.ts` (`anaPage`), `e2e/revert-and-new-conversation.steps.ts`, `e2e/send-context-to-the-assistant.steps.ts`, `e2e/set-a-lote-categoria.steps.ts`

#### Starting the compiled Worker gets a 240 s timeout

Creating a database and starting the compiled Worker take longer than the default timeout of a test or step.

Applies to: `integration/company-of-the-installation.feature.test.ts`, `integration/read-only-stage.feature.test.ts`, `integration/sign-in-as-guest.feature.test.ts`, `e2e/read-only-stage.steps.ts`

#### Gherkin and Playwright-BDD quirks

`playwright-bdd` reads the fixtures from a destructured first argument, so a step that needs none names the auto-injected `$testInfo` instead of destructuring an empty object. An optional group that did not match arrives as `null`. In a two-column data table, the first row arrives as the header.

Applies to: `e2e/select-lotes.steps.ts`, `e2e/set-a-lote-categoria.steps.ts`, `integration/consult-a-concurso.feature.test.ts` (`pairsOf`)

### Browser suite: setup

#### Browser steps copy values that must match the application

The steps seed the database with SQL and cannot share every value with the application, so these copies must stay in sync:

- `ORIGIN` uses the same `PRUMOD_E2E_PORT` as `playwright.config.ts` at the repository root, which names the port once for the run.
- `databaseUrl` reads the disposable database that the test application migrated: the wrapper supplies `TEST_DATABASE_URL` and `playwright.config.ts` names the database.
- `resetDatabase` truncates the same tables as the reset in `apps/web/tests/support/testSupport.ts`. It then creates the installation's company, which must exist before anyone signs in because `GetMyAccess` reads it.
- The company's point in Leiria and the Earth radius match the seeded company and the radius the listing measures with. A lote at a given distance is a point due north on that sphere.
- `SCRIPTED_MODEL_UNAVAILABLE_COOKIE` matches the constant of the same name in `apps/web/src/compositionRoot.server.ts`. It makes the local test Worker's scripted model answer as unavailable for that browser.

Applies to: `e2e/support/actors.ts` (`ORIGIN`), `e2e/support/database.ts` (`databaseUrl`, `resetDatabase`), `e2e/compare-lotes.steps.ts` (`EARTH_RADIUS_KM`, `LEIRIA`), `e2e/recolha-messages.steps.ts` (`COMPANY_LATITUDE`), `e2e/assistant-limits.steps.ts` (`SCRIPTED_MODEL_UNAVAILABLE_COOKIE`)

#### Seeded rows follow what the collector writes

The `recolha` table is the collector's, so the steps write its rows as a run would have left them. A consulta lists every anúncio and a citation names the current anúncio of its concurso, so a seeded concurso gets one, a default one when the Given names none.

Applies to: `e2e/recolha-messages.steps.ts` (`clearRecolhas`), `e2e/alteracoes-and-warnings.steps.ts`, `e2e/cite-an-excerpt.steps.ts` (`seedCitation`), `e2e/send-context-to-the-assistant.steps.ts`

#### «o lote 1» is the lote of the concurso created last

The categoria steps share the Given «que o Prumod tem o concurso … com o lote 1 em …» with other features, so they find its concurso as the one created last.

Applies to: `e2e/set-a-lote-categoria.steps.ts` (`currentConcurso`)

#### A teardown deletes only the learner's rows

Another person's pending change may already exist, so the steps delete only the learner's conversation. The delete cascades to its messages, runs and steps.

Applies to: `e2e/assistant-data-changes.steps.ts`

#### Read-only scenarios start their own Worker

They need Workers configured like testing's and demo's (`READ_ONLY`, no Google client), so each scenario starts its own beside the suite's, on its own disposable database. They seed with `apps/web/scripts/seedLocalDiscovery.ts`, which `bun run dev:db` and the demo deploy also run.

Applies to: `e2e/read-only-stage.steps.ts`

### Browser suite: driving the page

#### Forged calls are learned from the page and sent again

To test a server refusal, a step learns the request the page makes and sends it again straight to the server with another session, origin, position or value. The body uses TanStack Start's seroval encoding: an object has its keys `k` and values `v`, and a number is a node `{ t: 0, s: value }`. The mode «Desligado» travels as `off`, so `on` is an invalid mode.

Applies to: `e2e/assistant-data-changes.steps.ts` (`LearnedRequest`), `e2e/revert-and-new-conversation.steps.ts`, `e2e/assistant.steps.ts` (`SerovalNode`, `setProperty`, `withNumberProperty`)

#### Server function requests are picked by content or id

The page makes other requests first, such as its sign-in options, so `listLotesAsJson` is picked by its compiled server function id. `getConversationAsJson` is the only answer that carries `nextPosition`.

Applies to: `e2e/discovery.steps.ts` (`listLotesPath`), `e2e/assistant.steps.ts`

#### A refusal has an HTTP status and still resolves

The server sets the refusal's HTTP status and returns the refusal as data, so the page shows the message from a request that resolves ([#342](https://github.com/prumod/prumod/issues/342)).

Applies to: `e2e/assistant-limits.steps.ts` (`refusalStatus`), `e2e/consult-a-concurso.steps.ts` (`refusalStatus`)

#### Text on screen is matched as text or a button's name

«Sair» is an icon button in the header, so what a person sees is either a text or a button's accessible name.

Applies to: `e2e/access.steps.ts` (`seen`)

#### A radio whose write is dropped is clicked, not checked

The server never answers the captured write, so the radio does not stay checked. The step clicks it and does not wait for the state.

Applies to: `e2e/assistant-data-changes.steps.ts`

#### Quick successive filter changes are dispatched in one task

Every change is dispatched in the page in one task, so the router has not answered the first when the second arrives, as when a person changes two controls quickly.

Applies to: `e2e/filter-and-sort-lotes.steps.ts`

#### The location popover covers the table

The popover covers the first rows of the table and closes when the person works outside it, so steps close it before clicking a lote and open it again to read it. The selection stays.

Applies to: `e2e/support/places.ts` (`closePlaces`), `e2e/select-lotes.steps.ts`, `e2e/comment-on-lotes-and-places.steps.ts`

#### The expected selection order is read on every attempt

The table order is read again on every attempt together with the selection. A single earlier read let a row that appeared later fix the expectation to one lote (CI run 48259962912).

Applies to: `e2e/select-lotes.steps.ts` (`inTableOrder`)

#### The first paint theme is recorded before the page's markup runs

An init script records the theme on `<html>` at the moment `<body>` first exists, which is before its content is painted. Media emulation belongs to one page, so a second tab copies the first one's system colour scheme.

Applies to: `e2e/theme-choice.steps.ts` (`recordFirstBodyTheme`)

### Integration suite: assistant

#### Desligado is chosen explicitly, and tools are offered in every mode

The mode by omission is «Confirmar» ([#280](https://github.com/prumod/prumod/issues/280), decision #280-5), so a scenario that expects `dataChangesOff` chooses «Desligado». The data tools are offered in every mode, and the guard refuses them under «Desligado».

Applies to: `integration/ask-the-assistant.feature.test.ts`

#### Hostile text reaches the model only as data

The text of a hostile anúncio never reaches the model. Its hostile title reaches it only as data, in the turn block's listing summary and the tool result.

Applies to: `integration/ask-the-assistant.feature.test.ts`

#### The external request budget counts what the use case does not make

A request may make at most 45 external requests. The sign-in before the use case and the alert event are not made by the use case, so the test adds them.

Applies to: `integration/ask-the-assistant.feature.test.ts`, `integration/summarise-the-conversation.feature.test.ts` (`SIGN_IN_REQUESTS`, `ALERT_REQUESTS`)

#### Token limits are checked at 3 characters per token

`ModelInput` estimates 3 characters per token, so a seeded turn of 12 000 characters is about 4 000 tokens and 20 of them pass 60 000. A compaction keeps the last 4 exchanges, so 4 long exchanges pass the 12 000 limit and leave nothing to summarise.

Applies to: `integration/summarise-the-conversation.feature.test.ts` (`LONG_TURN_CHARS`)

#### Limit scenarios pick the model by what they test

They use `AiSdkAssistantRuntime` against the controlled Anthropic server for the provider's answers, and `ScriptedAssistantRuntime` for Prumod's own limits.

Applies to: `integration/assistant-limits.feature.test.ts` (`bind`)

#### No result tells the model which lotes are selected

A listing summary names the listed lotes, selected or not, and nothing marks the selected ones (decision #279-1). The check of the model input therefore leaves out the tool results and the «Resumo da listagem atual» line, and looks everywhere else.

Applies to: `integration/assistant-view-action-results.feature.test.ts`, `integration/send-context-to-the-assistant.feature.test.ts` (`wholeInputOf`)

#### A request reads unsent items only when it attaches one

The scenario about a comment saved during a reply first creates an unsent comment to send, so that the request reads its unsent items.

Applies to: `integration/send-context-to-the-assistant.feature.test.ts`

#### Past requests are written on the person's first action

The Given steps only declare the past requests. The first When of a person writes them as the panel would, one turn each: the context items are stored unsent, the request that carries them attaches them (`sentIds`), and the assistant's comments are written in the reply (`added`). A write counts its request for its own day, so a scenario sets today's usage after it.

Applies to: `integration/revert-and-new-conversation.feature.test.ts` (`PastOf`, `writePast`)

#### Reverter and «Nova conversa» claim the conversation

A send or a confirmation in flight holds the person's conversation, so both actions are refused while it does (design «One request at a time per conversation»). Each ends its own claim when it finishes, also when its work fails.

Applies to: `integration/revert-and-new-conversation.feature.test.ts` (`claimOf`, `holdClaim`)

### Integration suite: discovery and stages

#### Scenario dates are Lisbon time

Lisbon is UTC+0 in winter and UTC+1 in summer. In July the Lisbon day starts while UTC is still on the day before, which is what the daily limit scenario uses.

Applies to: `integration/assistant-limits.feature.test.ts` (`winterInstant`)

#### The URL value of a filter is JSON when it parses

The router gives the search schema what the URL says: the parsed JSON, else the text.

Applies to: `integration/filter-and-sort-lotes.feature.test.ts` (`urlValue`)

#### `/healthz` reads the company on every request

So one Worker serves both examples.

Applies to: `integration/company-of-the-installation.feature.test.ts`

#### Demo seeding is checked on a local database

The disposable database is local, so the demo's checks run on it through `seedDiscoveryInto`, as the demo deploy runs them on the demo database. `seedTargetOf` runs before `seedLocalDiscovery` connects, so a refusal by URL is checked through it alone.

Applies to: `integration/fictional-data.feature.test.ts`

#### Read-only stages are tested on the compiled Worker

The Worker is configured as `packages/infra/alchemy.run.ts` configures testing and demo, so run `bun run build` first. That production is never read-only, and keeps Google and its guest refusal, is configuration, checked in `packages/infra/src/deployment.test.ts` and `apps/web/src/config.server.test.ts`. The assistant's runtime on these stages is checked in `apps/web/src/compositionRoot.server.test.ts`.

Applies to: `integration/read-only-stage.feature.test.ts`

#### Every write must be refused on a read-only stage

The only POSTs the guest's sign-in may call are `signInAsGuest`, which writes the guest's session and access, and `getMyAccess`, which only reads there. A write whose validator reads the input before the handler runs needs a valid input in `inputs`. A new such write fails the scenario with a status other than 403 until it gets one.

Applies to: `integration/read-only-stage.feature.test.ts` (`signInFunctions`, `inputs`)

#### Sessions and sign-ins from before the switch are covered

A signed session cookie whose row becomes Ana's stands for a person who signed in with Google before the stage became read-only. When a Google sign-in starts, better-auth stores a state row and a signed state cookie, and consumes both on the callback before it looks for the Google client.

Applies to: `integration/read-only-stage.feature.test.ts`

#### The guest sign-in runs as development and as testing

The testing environment's `APP_ENV` is not development, like the cloud stages'. The guard's production and non-loopback cases are pure configuration, checked in `apps/web/src/config.server.test.ts`. The read-only stages' guest is tested with the read-only stage.

Applies to: `integration/sign-in-as-guest.feature.test.ts`
