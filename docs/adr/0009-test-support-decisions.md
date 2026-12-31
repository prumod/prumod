# Test support and system tests: decisions recorded in code

## Status

Accepted

## Context

These decisions were written as code comments until comments were banned ([ADR 0012](0012-no-code-comments.md)). Each entry keeps the reason a reader cannot get from the code, and names where it applies.

## Decisions

### Learning tests run on demand, outside the fast suite

The learning tests have their own Vitest config, kept out of the boundary configs, so the four boundary commands never run them. Their findings hold for the versions they pin, not for any later one ([issue #337](https://github.com/prumod/prumod/issues/337)).

Applies to: `apps/web/tests/learning/vitest.learning.config.ts`, `apps/web/tests/learning/ai-sdk/assistantRuntime.learning.test.ts`, `apps/web/tests/learning/backup-pg/backup.learning.test.ts`

### Property tests run on demand, outside the boundary suites

Property tests have their own Vitest configuration and are discovered only by `bun run test:properties`. The four boundary commands and their configs do not include them, so generated cases cannot make ordinary unit, integration, system or browser runs nondeterministic or unexpectedly expensive. The configuration is registered with the test guard like the learning configuration.

The keep-only-scenarios decision has an exception for these tests. A property test may stay without a `.feature` scenario when it protects a general invariant that cannot be stated as one scenario, such as the assistant tool guard. It must use a hand-written generator for every action and malformed input, preserve each real counterexample as a scenario or repository contract case when one can state it, and keep irreducible examples in the property's `examples`.

Property failures retain fast-check's replay data. The failure output includes the seed and shrinking path. Re-running `bun run test:properties` with the same test selection and those values reproduces the counterexample, while the random seed used by a nightly run is recorded with its result.

Applies to: `vitest.properties.config.ts`, the property-test files and generators for issue [#583](https://github.com/prumod/prumod/issues/583)

### The controlled Anthropic server is checked against a scripted stand-in

Each AI SDK learning case runs against two servers: the scripted stand-in and the controlled Anthropic server of the acceptance tests. A difference between them is drift in the fake. No call is paid: the API key is a placeholder and both servers listen on 127.0.0.1. AI SDK 7 rejects system messages in `messages`, so instructions go in `instructions`.

Applies to: `apps/web/tests/learning/ai-sdk/assistantRuntime.learning.test.ts`, `apps/web/tests/support/assistantWorld.ts` (`startControlledAnthropicServer`)

### Backup findings depend on the PostgreSQL 18 client, and some are meant to fail on change

The backup cases run the host's `pg_dump` and `pg_restore`, so their findings hold only for major version 18. The repository's collection tables have no identity or serial column, so the backup role needs no sequence grant; one case pins that rule. A version where `drizzle(pool)` works under Bun makes its case fail on purpose.

Applies to: `apps/web/tests/learning/backup-pg/backup.learning.test.ts`

### The Drizzle pool probe runs under Bun and calls an untyped form

`drizzle(pool)` fails at runtime under Bun 1.4.5, so the probe runs under Bun, not Node. The typed signature takes a connection string or a config, not a `Pool`. If a later Drizzle type accepts a `Pool`, the `@ts-expect-error` line fails the typecheck.

Applies to: `apps/web/tests/learning/backup-pg/drizzlePoolProbe.ts`

### The controlled model server tells calls apart by their shape

A caller that scripts its own answers receives every request first. In the default answers, a call with no tools is the summary of an older conversation.

Applies to: `apps/web/tests/support/assistantWorld.ts` (`startControlledAnthropicServer`)

### Test worlds count one external request per database call

The Drizzle adapters make one request per database call, so the counting repositories add one for each call. The sign-in before a use case runs (session, access, company) costs at most 4 requests (design «Limits»).

Applies to: `apps/web/tests/support/assistantWorld.ts` (`CountingConversationRepository`, `SIGN_IN_REQUESTS`)

### The assistant is offered the data actions in every mode

The tools of a request include the two data actions whatever the person's mode. Under «Desligado» the guard refuses them.

Applies to: `apps/web/tests/support/assistantWorld.ts`

### Failing one statement of a request needs a database trigger

Only the database can fail one statement in the middle of a request, so the Drizzle store does it with a trigger condition over `OLD` and `NEW`, until the returned function runs.

Applies to: `apps/web/tests/support/assistantWorld.ts` (`refuseStepUpdates`)

### Seeded originals go in before their alterações

An alteração's foreign key refers to the anúncio it alters, so the original is saved first.

Applies to: `apps/web/tests/support/assistantWorld.ts`, `apps/web/tests/typical/integration/findConcursoAnuncioOrder.test.ts`

### Turns in tests are saved under a claim

A send first claims the conversation for the turn's own lease, and `saveTurn` refuses a turn whose claim is not held (review E, finding 2). Tests save turns the same way.

Applies to: `apps/web/tests/support/saveTurnUnderClaim.ts` (`saveTurnUnderClaim`)

### A test database is a clone of one migrated template

One database is migrated per test run and every fixture clones it with `CREATE DATABASE … TEMPLATE`. A custom migrations folder starts empty and migrates instead. `CREATE DATABASE … TEMPLATE` fails while anyone is connected to the template, and the Neon HTTP proxy keeps pooled connections, so they are closed and new ones refused. `DROP DATABASE … WITH (FORCE)` ends pool connections on purpose; that is not a failure.

Applies to: `apps/web/tests/support/createTestTemplate.ts`, `apps/web/tests/support/disposableDatabase.ts`, `apps/web/tests/support/testSupport.ts`

### Program roles get one test login, set once per cluster

The migrations create the program roles without a login. Only the test cluster lets them sign in, with one shared password that must match in the three files below. It is set once, so fixtures never alter a shared role concurrently.

Applies to: `apps/web/tests/support/createTestTemplate.ts` (`rolePassword`), `apps/web/tests/support/disposableDatabase.ts` (`rolePassword`), `apps/web/tests/support/testSupport.ts` (`webRolePassword`)

### The test Worker signs in as cairn_web and is seeded before it starts

The Worker uses `cairn_web`, as on the cloud stages, so a missing grant fails the test. The application is not ready without its company, so the company is seeded first. The stage is `test`, except for the guest sign-in tests, which also need a local development Worker, and the read-only tests, which need a Worker configured like testing and demo: `READ_ONLY`, no Google client and no bootstrap administrator.

Applies to: `apps/web/tests/support/testSupport.ts`

### Test sign-in replaces only Google's signature check

The test values configure only the disposable test Worker; no production or Google credential is read or written. Google's signature check is replaced in the test stage only (`packages/auth/src/index.ts`), and every other check still runs. Only an explicit rate-limit rejection is retried, and the limit is never relaxed.

Applies to: `apps/web/tests/support/testAuth.ts`

### Each test client has its own address

Request limits count per client address, so without an address of its own every browser and sign-in of the suite would share one client's caps. `ownClientAddress` gives a caller the header Cloudflare would add. A call without it counts towards the caps all such callers share. The rate-limit test goes through the compiled Worker and its bindings with the caps the cloud stages use, in batches of ten, because sending every request at once overloads the local Worker.

Applies to: `apps/web/tests/support/clientAddress.ts` (`ownClientAddress`), `apps/web/tests/support/serverFunctions.ts`, `apps/web/tests/typical/integration/rateLimit.test.ts`

### Server functions are called over HTTP with ids from the build

The helpers read the server-function ids from the table that `bun run build` writes into `server.js`, so build first. They send what the browser's client sends: seroval's JSON of the data, and no body when there is no data. TanStack Start refuses a server-function call from another origin, so requests come from the application's own origin.

Applies to: `apps/web/tests/support/serverFunctions.ts`

### The application's origin guard is tested past Start's own check

Start answers a plain «Forbidden» 403 to a request from another site, so such a request never reaches the application. The application's guard (`approvedContext`) adds an exact comparison with `APP_ORIGIN`. The tests therefore post to `localhost` while `APP_ORIGIN` is `127.0.0.1`: same-origin for Start, foreign for the application. The refusal comes before the body is read. A request without a body passes Start, so a request the guard lets through ends with 400 for the missing input.

Applies to: `apps/web/tests/typical/integration/writeOriginOverHttp.test.ts`

### Seeded discovery data is saved only when a Given changed it

`LoteStore.save` replaces what the store holds, and the companies' manual categorias go with the lotes they were set on. The world saves again only when a Given changed the seeds, so a read does not erase a choice. A recompute of the CPV categoria updates the seeds and the store together. A concurso without lotes has one implicit lote, numbered 1 (design «Concurso and its lotes»).

Applies to: `apps/web/tests/support/discoveryWorld.ts` (`LoteStore`, `updateCategoriaCpv`)

### Scenario instants are read on Lisbon's clocks

Lisbon is at UTC or UTC+1, so `lisbonInstant` picks the instant that Lisbon's clocks read as the text, and throws for a time that does not exist.

Applies to: `apps/web/tests/support/guidanceWorld.ts` (`lisbonInstant`)

### Guidance scenarios keep the conversation in memory

No guidance rule depends on how the conversation is stored, so only the lotes run on both adapters.

Applies to: `apps/web/tests/support/guidanceWorld.ts`

### A two-column table's first row is data

The Gherkin tables of fields and values have no header, but the step receives the first row as the header, so the helpers read it back.

Applies to: `apps/web/tests/support/tables.ts`

### The Lisbon daily limit needs a summer-time test

The acceptance scenario «O limite diário recomeça à meia-noite de Lisboa» runs in December, when Lisbon keeps UTC, so a day counted in UTC would still pass it. This test runs in July.

Applies to: `apps/web/tests/typical/integration/assistantDailyLimit.test.ts`

### The in-process model refuses the histories the Messages API refuses

The Messages API answers HTTP 400 to a `tool_use` with no `tool_result` in the next message, and to tool blocks in a request that declares no tools. A stored history could hold either, so the in-process model refuses them too.

Applies to: `apps/web/tests/typical/integration/assistantProduction.test.ts`

### The prompt cache has exactly two breakpoints

`cache_control` sits on the instructions and on the last block of the person's current turn, the last message the request brought. It never sits on the tools, the earlier history or the run's own tool calls and results.

Applies to: `apps/web/tests/typical/integration/assistantProduction.test.ts`

### The subrequest budget keeps a reserve for the final reply

A refused tool call still pays for the model call that reads it. 3 subrequests stay reserved, so under a limit of 10 the budget is spent once 7 are. The requests made before the model loop count too (11 with the person's mode), and a search takes 3. The reply says which limit ended the request, what ran and what it left undone (spec review A, MED 2). A view action's count includes one more for the model call that reads the result.

Applies to: `apps/web/tests/typical/integration/assistantProduction.test.ts`

### A comment the assistant writes reaches the model only when the person sends it

The model reads only the items the person listed, and what the assistant writes stays unsent until the person sends it (story 35, decision [#200](https://github.com/prumod/prumod/issues/200)). Its text must not reach a later turn through replayed tool calls or a compaction summary (design «History stored as sent»). A token limit of one compacts once five exchanges are stored.

Applies to: `apps/web/tests/typical/integration/assistantTextStaysOut.test.ts`, `apps/web/tests/typical/integration/assistantWritesContext.test.ts`

### Only the person's own unsent items reach the model

A request names the items it attaches by id, and the page's ids are not trusted: only the person's own unsent items reach the model (spec review B, MED 2). A comment sent alone with «Enviar ao assistente» takes no other unsent item (spec review B, MED 3; story 30a). The comment is then the message: the sent context carries it once, and the request line says only that no question came with it. The repository contract tests check the stored side; these check the model input.

Applies to: `apps/web/tests/typical/integration/onlyOwnUnsentItemsReachTheModel.test.ts`, `apps/web/tests/typical/integration/commentMessage.test.ts`

### The conversation returns the items sent with each message

A message carries a request's attached context, or a comment message's own comment, named by the concursos it refers to.

Applies to: `apps/web/tests/typical/integration/conversationSentContext.test.ts`

### Only unsent comments can be edited or deleted

The refusal is on the server, so it holds whatever the page offers (decision [#200](https://github.com/prumod/prumod/issues/200), story 32).

Applies to: `apps/web/tests/typical/integration/sentItemLifecycle.test.ts`

### The «Comentado» mark survives sending

The mark comes from the person's comments, sent in the current conversation or not yet sent, on both stores ([PRD #337](https://github.com/prumod/prumod/issues/337), story 30).

Applies to: `apps/web/tests/typical/integration/marksFollowSentComments.test.ts`

### «Desligado» refuses data changes only

Comments and citations stay allowed, because they change nothing the person has not reviewed (decision #279-7).

Applies to: `apps/web/tests/typical/integration/contextInDesligado.test.ts`

### The browser selection is not model input

What the person selected in the browser is not model input (decision #279-1, «selecionar não conta»; risk gate S3). The test compares the whole input of requests that differ only in the selection. The listing names every lote by its catalogue id whether selected or not, so those ids are compared as they are.

Applies to: `apps/web/tests/typical/integration/selectionIsNotInTheModelInput.test.ts`

### A concurso título is untrusted text in the model input

A título comes from the DR. One that holds the layout's markers must not forge a sent-context block, because a compaction must find the real block only (design «Model input»).

Applies to: `apps/web/tests/typical/integration/forgedLayoutIsNotRead.test.ts`

### Confirmed changes read the values current when they apply

`ConfirmChangesUseCase` reads the company and the categoria at the moment a change applies, not when it was proposed ([issue #280](https://github.com/prumod/prumod/issues/280)). The test model that holds a send must tell the send from the confirmation by call order, because a send's input carries the answers too. A change left applying by a late send is settled by a later request (review E, finding 2).

Applies to: `apps/web/tests/typical/integration/confirmChanges.test.ts`

### Citations and comments are tested on both repository adapters

A comment or citation refers only to places, lotes and anúncios that exist and that the company's radius admits; a refusal writes nothing and never echoes what was typed. A lote outside a smaller radius is refused as outside the radius (403) and is not shown, and a renamed concurso shows its new title. The Drizzle item repository reads the lotes' titles with its own query, so both adapters run (design «Comments and citations (context)»).

Applies to: `apps/web/tests/typical/integration/cite.guards.test.ts`, `apps/web/tests/typical/integration/comment.guards.test.ts`

### The manual categoria is per company in every reader

The comparison reads its lotes apart from the listing and the consulta, so only a comparison of the same lotes by two companies shows that it takes the asking company's manual categoria. The Drizzle adapter joins the company's table in its own query, so both adapters run (PRD rule 13).

Applies to: `apps/web/tests/typical/integration/getComparison.categoria.test.ts`

### The collector's recompute is checked on the real database

The recompute never touches a company's manual categoria, because `cairn_collector` has no grant on `lote_categoria_manual`. The protection is structural, so only a run on the real database as that role shows it (PRD rule 11, design #205).

Applies to: `tests/system/manualCategoriaSurvivesRecompute.test.ts`

### Size limits are asserted on rows and bytes, not CPU time

An assistant request must stay within the Worker's CPU limit. The tests bound what a search reads and what the listing summary of the turn block carries, so a large concurso or a wide listing cannot use the turn's allowance (risk gates S1 and 3; design «Limits»). No CPU-time budget is asserted until the owner gives the number.

Applies to: `apps/web/tests/typical/integration/findConcursoIsBounded.test.ts`, `apps/web/tests/typical/integration/listingSummaryIsBounded.test.ts`

### Return types of repositories and use cases are checked at compile time

A repository returns only an Entity, a `*ReadModel`, a primitive, `void`, or a `Result` of one of those, in a `Promise` (decision 7, [#324](https://github.com/prumod/prumod/issues/324)). A use case's `execute` returns a `Promise` of a `Result` whose error is an Exception (decision 8). A class with no `execute` gives `never`, which extends every type, so it is rejected first; `any` and `never` results would pass the later checks, so they are rejected too.

Applies to: `apps/web/tests/typical/repositoryReturnTypes.test.ts` (`AssertRepository`), `apps/web/tests/typical/useCaseReturnTypes.test.ts`

### Cross-app tests live at the repository root

`apps/web`, `apps/collector` and `apps/assistant` never import each other, so a test that crosses two of them lives in `tests/system`, outside the workspaces, and reaches them by path. `scripts/check-boundaries.mjs` does not scan that folder.

Applies to: `tests/system/`

### The assistant origin test uses the real handler

The web Worker's origin client signs a request that the real assistant origin handler accepts, with its real assertion check and its reads as `cairn_assistant`; a request whose assertion does not match is refused. The transport is a function call into the handler, keys are generated in memory and no live key exists ([issue #394](https://github.com/prumod/prumod/issues/394)).

Applies to: `tests/system/assistantOriginWorker.test.ts`

### The alteração chain, not the dates, decides the current anúncio

The controlled feed dates the hourly run 02/12, so the anúncios' own dates do not order them.

Applies to: `tests/system/alteracoes-and-warnings.feature.test.ts`
