# Project structure

This reference defines the required page and module structure and separately records the current workspace and enforced dependency boundaries. Do not create empty directories just to match an example.

## Apps, packages and infra

Base: [Where do the collector and the code it shares with the web app live?](https://github.com/prumod/prumod/issues/194).

- An **app** is a unit of deployment. Code deployed to a different environment (the Cloudflare Worker or a GitHub Actions job) goes in its own app. One app may hold several runtimes when its framework compiles them together, as TanStack Start does for the browser and the Worker.
- A **package** is a unit of packaging. Its runtime, dependencies and compile settings must be compatible with every destination that uses it: each app and each runtime inside that app. Code whose destinations differ goes in its own package. A shared package holds only code that more than one app uses; everything else stays in the app that uses it.
- **Infra** is code that talks to something outside our apps, on either side: a database, the browser, the Diário da República feed or a model provider. The frontend can have infra too.

Built: `packages/shared`, the isomorphic code that the web app and the collector use (the CAOP place catalogue, the annex I categorias with the CPV table, and `Entity`, `Value`, `Spy` and `WatchedList` in `model/model.ts`, which re-exports `Exception` from `@primitivestack/domain` and `Result` from `@primitivestack/core`), which replaced the reserved root `shared/src`; `apps/collector`, the collector (slice 04, [#258](https://github.com/prumod/prumod/issues/258)); and the tables that both apps use in `packages/db/src/schema/`: auth, `concursos.ts` (`entidade_adjudicante` with its `entidade_designacao` aliases, `concurso`, `anuncio`, `lote`) and `recolha.ts` (`recolha`, `recolha_item`) ([What are the tables, columns and keys of the Now database?](https://github.com/prumod/prumod/issues/233#issuecomment-6726944738)). App-only tables stay in their app. The collector-only tables, `feed_cursor` and `cpv_table_state`, live in `apps/collector/src/modules/recolha/infra/outgoing/drizzle/*Table.ts`.

Migration ownership ([What are the tables, columns and keys of the Now database?](https://github.com/prumod/prumod/issues/233#issuecomment-6726944738)):

- `packages/db/migrations/` holds the only migration history. `drizzle-kit generate` writes it from every table file that the `schema` globs in `packages/db/drizzle.config.ts` list. Today these are `packages/db/src/schema/{auth,concursos,recolha}.ts`, `apps/web/src/shared/modules/*/infra/outgoing/drizzle/*Table.server.ts`, `apps/web/src/pages/*/modules/*/infra/outgoing/drizzle/*Table.server.ts` (such as the assistant's `conversationTable.server.ts`), and `apps/collector/src/modules/*/infra/outgoing/drizzle/*Table.ts`. A new table location adds its glob in the same pull request.
- A migration that adds a table grants it to the roles `cairn_web`, `cairn_collector`, `cairn_backup` and `cairn_assistant` explicitly (the last is granted SELECT on named columns only: `session` (`id`, `expiresAt`, `userId`), `user` (`id`), `user_access` (`user_id`, `company_id`, `status`) and `conversation` (`id`, `company_id`, `owner_user_id`, `created_at`, `updated_at`), so most tables grant it nothing); there are no default privileges. `apps/collector/tests/typical/grants.test.ts` compares every table's grants with the design's list and fails on a table it does not list.
- A table belongs to the one module that writes it. Other modules only read it. An app table may reference a `packages/db` table. A `packages/db` table never references an app table. Collector tables never reference web tables.
- Only the deploy (the `migrations` option of the Alchemy `Neon.Project` in `packages/infra/alchemy.run.ts`) , the test fixtures and the local development database (`bun run dev:db`) apply migrations. The collector never migrates. At start, it checks that the database has applied every migration in its checkout. Otherwise it writes nothing and logs `collection_failed` with reason `schemaBehind`. It reads the journal of whichever runner applied them: `public.__alchemy_migrations` (the deploy, Alchemy's `Neon.Project`) or `drizzle.__drizzle_migrations` (the test fixtures and `dev:db`). A journal the `cairn_collector` role was never granted counts as absent, so the check reports `schemaBehind` rather than a permission error.
- A merged migration is never edited. A change that removes or narrows anything (a drop, a rename, `NOT NULL` on existing rows, a tighter CHECK) is expand-then-contract over two releases.

Also planned: `apps/web/evals/assistant/` for the assistant's evaluation (reference requests, fixed world, Verifier, runner and committed reports). It belongs to `apps/web` today because it composes that app's action catalogue and guard; if the guard moves to `apps/assistant` (on the owner's PC), its placement is open. It sits outside `tests/` because `test:fast` never calls a model. Base: [How do the assistant's reference-request evaluations run?](https://github.com/prumod/prumod/issues/234#issuecomment-6726904291).

The Now modules, each built by the first slice that needed it (base: [What is the program design inside each Now module?](https://github.com/prumod/prumod/issues/235#issuecomment-6726996956)):

- **Modules.** `apps/collector/src/modules/recolha/` (the `Concurso` entity with its merge rules, the parser, `CollectAnunciosUseCase` with its private `AnuncioStore` and `CategoriaRecomputeService`, `ReplayUnreadUseCase`, and the read models its repositories return, `domain/recolha.readModel.ts` and `domain/entidadeAdjudicante.readModel.ts`); `apps/web/src/shared/modules/company/` (built by slice 05 and extended in slice 11: the `Company` domain, `UpdateCompanyProfileUseCase` and `companyActions` in its root `company.ts`, the repository and seed in `company.server.ts`); `apps/web/src/shared/modules/discovery/` (built by slices 05, 06, 09, 10 and 13: `ListLotesUseCase`, `RadiusFilter`, filters/sort, the place filter and tree (`PlaceFilter`, `placeTreeOf`), the consulta (`GetConcursoUseCase`, `getConcurso.controller.ts`; the page's `viewModels/concursoPanel.viewModel.ts`), the assistant's name search (`FindConcursoUseCase`, `LoteRepository.findByTitleWords`; `concursoActions` registers `getConcurso` and `findConcurso`), and, from slice 21 ([#275](https://github.com/prumod/prumod/issues/275)), `ChangeViewUseCase` in `useCases/changeView/` with the `selectLotes` and `clearSelection` view actions and the lote and place selections of `DiscoveryView`, from slice 19 ([#273](https://github.com/prumod/prumod/issues/273)) the filter, sort, place filter, consulta and screen view actions, and, from slice 23, `FindLotesUseCase` (lotes by id, with whether the radius admits each) and `placeLabelIn`; its page is `apps/web/src/pages/discovery/`, where `components/selection/` holds `SelectionGestures` and the selection bar; the manual categoria of a lote (built by slice 17, [#271](https://github.com/prumod/prumod/issues/271): `SetLoteCategoriaUseCase`, `setLoteCategoria.controller.ts`, `repos/loteCategoria/` and its table `lote_categoria_manual`); from slice 20 ([#274](https://github.com/prumod/prumod/issues/274)), the places map: `pages/discovery/components/placesMap/` (`placesMap.tsx`, `projectFromCompany.ts`, `outlinePaths.ts`) and `viewModels/placesMap.viewModel.ts`, with the outline `packages/shared/src/places/internal/caop2025.topo.json` that the places import writes and `@prumod/shared/places/outline` loads; and, from spec [#337](https://github.com/prumod/prumod/issues/337), the comparison: `GetComparisonUseCase` in `useCases/getComparison/`, with the page's `viewModels/comparison.viewModel.ts` and `components/comparisonPanel.tsx`); `apps/web/src/pages/discovery/modules/assistant/` (built by slice 08, [#262](https://github.com/prumod/prumod/issues/262): `assistant.ts`, `assistant.server.ts`, `useCases/` helpers `assistantLoop.ts`, `guardedTools.ts`, `modelInput.ts`, `sendMessage/`, `getConversation/`, `repos/conversation/`, and `infra/outgoing/` with the conversation tables, `AiSdkAssistantRuntime` and `ScriptedAssistantRuntime`, and, from #394, `assistantOrigin/` (`AssistantOriginClient`, which signs and sends the Worker's requests to the owner's PC, and `UnconfiguredAssistantOrigin`) with `useCases/readOriginConversation/`; its panel is `pages/discovery/components/assistantPanel.tsx`, with the suggested requests in `suggestedRequests.tsx`; the conversation compaction added `AssistantRuntime.summarize`, `ModelInput.planCompaction`, `ConversationRepository.discardFrom` and the `conversation_summary` table; from slice 23 ([#277](https://github.com/prumod/prumod/issues/277)), `ContextItem` and `ContextItemRepository` (`repos/contextItem/`, with the `context_item` and `context_item_target` tables in `infra/outgoing/drizzle/contextItemTable.server.ts`) and the `comment` (a catalogue entry, `contextActions`), `editContextItem`, `deleteContextItem`, `clearUnsentContext` and `getContext` use cases, whose page components are `pages/discovery/components/context/`; built by slice 26, [#280](https://github.com/prumod/prumod/issues/280): `useCases/confirmChanges/`, `useCases/setAssistantMode/`, `repos/assistantPreference/` and its table `assistant_preference`, `domain/assistantMode.ts`; its popover «Opções» is `pages/discovery/components/assistantOptions.tsx`; from spec [#337](https://github.com/prumod/prumod/issues/337), the citations (`useCases/cite/`, `domain/Citation.value.ts`, `domain/CitationSource.value.ts`), the prepared context sent with a request (`useCases/sentContext.ts`) and «Reverter» (`useCases/revert/`)); `apps/web/src/shared/actions/` (built by slices 11 and 08: the isomorphic action catalogue, `Step` and `DataChange`).
- **Composition.** One composition file per app: `apps/web/src/compositionRoot.server.ts`, built per request, and `apps/collector/src/compositionRoot.ts`, built once at start. In the web app, `createServices(database, env)` builds the repositories once and returns the use cases that the server functions call; it builds the assistant runtime only when a request reads `sendMessage`, so a misconfigured provider cannot break the other server functions.
- **Imports between modules.** A use case or domain file may import any module's isomorphic root file (for example `shared/modules/company/company.ts`) and `src/shared/actions`. It never imports another module's nested files, `.server.ts` files or `.controller.ts` files. Inside a module, a use case may also import the plain `useCases/*.ts` root helpers (such as the assistant's `assistantLoop.ts`) and another use case of the same module, which it receives through its constructor (`ChangeViewUseCase` receives `ListLotesUseCase`), with `import type` only. `.dependency-cruiser.cjs` enforces these rules and `scripts/prove-boundaries.mjs` proves them; see [Currently enforced module privacy and dependency boundaries](#currently-enforced-module-privacy-and-dependency-boundaries). Still planned: adding `apps/web/evals` to the paths in `scripts/check-boundaries.mjs` once the evaluation arrives.
- **Request context.** Every server function that needs a signed-in person builds its context through one helper, `approvedContext({ write, administrator })` in `apps/web/src/shared/modules/access/infra/incoming/http/context.server.ts`, which `.controller.ts` files import through the access module's server root, `access.server.ts`. For a write, it checks the origin first, then refuses any write on a read-only stage (`StageReadOnly`, 403; testing and demo), then the session (401), then approval (403); it sets `no-store`, reads the person's company through `DrizzleCompanyRepository` and returns a `Result` of `{ user, access, repository, company, database }` or a refusal exception (`OriginNotAllowed`, `StageReadOnly`, `Unauthenticated`, `AccessNotApproved`, `AdministratorRequired`), which controllers map to an HTTP `Response` with `accessRefusalResponse`. `signedInContext()`, beside it, checks only the origin and the session, for `getMyAccess`. The `SignedInPerson` type that both return is in `shared/modules/access/domain/SignedInPerson.ts`, exported by the module's root `access.ts`. They take the place of the walking skeleton's access context, deleted with its access code (base: «Server functions, sign-in and access» in [the Now technical design](technical-design-now-discovery.md)). A refusal's HTTP status comes from its module's `infra/incoming/http/refusalStatus.ts` (or `contextItemResponse.ts`), which names each status from `shared/api/httpStatus.ts` (#342).
- **Marks.** The discovery module does not import the assistant module. The comment marks (slice 23) reach the discovery components (`LoteTableView`, `PlacesFilter`) as props from the discovery page, which reads them with `getContext`.

## Required page and module structure

`apps/web/src/` splits the frontend from the modules that serve it:

- `pages/<page>/` is one page of the frontend: `<page>.page.tsx`, `components/`, `viewModels/` (the page's `*.viewModel.ts` files), page-only client files, and `modules/<m>/` for the backend modules that only this page uses.
- `shared/modules/<m>/` holds a module that two or more pages use.
- `shared/<support>/` (`account/`, `actions/`, `analytics/`, `api/`, `observability/`, `theme/`) holds support code that sits below the modules.
- `routes/` holds the TanStack file routes. They stay thin: they compose pages and never hold behavior.
- The app's wiring sits flat in `src/`: `compositionRoot.server.ts`, `application.server.ts`, `config.server.ts`, `runtime.server.ts` and `worker.ts` (the Worker entry, `main` in `packages/infra/alchemy.run.ts`).

**Placement rule.** A module lives in the page that uses it. When a second page needs it, it moves to `shared/modules/`. Composition does not count as a use. A page never imports another page's modules; a page that wraps another takes it as `children`, as `routes/index.tsx` renders `<AccessPage><DiscoveryPage /></AccessPage>`. Today `shared/modules/` holds `access`, `company` and `discovery`, and `pages/discovery/modules/` holds `assistant`, because only the discovery page shows it.

**Server-only code** is marked by the `.server.ts` suffix, not by a folder. The installed Start compiler rejects client imports of `**/*.server.*`, so RPC wrappers use `.controller.ts`; reserve `.server.ts` for server-only implementation. Start compiles server-function handlers and server-only middleware into server code and replaces their client entry points with RPC stubs. Server-only imports in `.controller.ts` must be used only inside those compiled boundaries. Verify this separation with both the static checks and the production build.

## Module layout

Every module, in the web app (`shared/modules/<m>/`, `pages/<page>/modules/<m>/`) and in the collector (`apps/collector/src/modules/recolha/`), splits its code by role. The file names follow [Classes, pattern names and file names](../../CODING_STANDARDS.md#classes-pattern-names-and-file-names).

```text
<m>/
  <m>.ts                            # isomorphic public root
  <m>.server.ts                     # server-only public root (apps/web)
  domain/                           # entities, value objects, filters, with the exceptions only they use
    <name>.readModel.ts             # a read model a repository returns that is not an entity
    <name>.unitOfWork.ts            # only when the module has a unit of work
    exceptions/<name>.exception.ts  # an exception that two or more objects use
  repos/<name>/
    <name>.repository.ts            # the interface
    Drizzle<Name>Repository.server.ts
    Drizzle<Name>Mapper.server.ts   # only when 2+ files share a row <-> domain transformation
    InMemory<Name>RepositorySpy.ts
    <name>.repository.contract.test.ts
  infra/
    incoming/<transport>/           # infra that receives data, such as the HTTP request context
    outgoing/<name>/                # infra that talks to databases and outside services
      drizzle/<name>Table.server.ts # the module's tables, read by drizzle-kit
  useCases/
    <helper>.ts                     # a helper that several use cases of the module share
    <useCase>/
      <useCase>.useCase.ts
      <useCase>.controller.ts        # the RPC entry (apps/web), also public
```

A page's view models live in the page, not in the module: `pages/<page>/viewModels/<name>.viewModel.ts`.

`<m>.ts`, `<m>.server.ts` and `useCases/*/*.controller.ts` are a module's public entries; every other file is private. A use case owns its operation's rules and receives its dependencies through its constructor. It does not import TanStack Start, React, HTTP/request APIs, database clients, or adapters. Its `.controller.ts` file defines the `createServerFn` entry, registers the Zod input schema, builds the context with `approvedContext` or `signedInContext`, and calls the use case from `createServices(context.database, ENV)` in `apps/web/src/compositionRoot.server.ts`. The access module's functions are the exception: they build their use cases with the context's `repository`, the access repository it already built to check the session. A page's components receive the server functions as props, so their tests inject fakes; the page binds the real ones with `useServerFn`.

Examples: `shared/modules/access/` (`domain/Access.entity.ts`, `domain/SignedInPerson.ts`, `repos/access/`, `infra/incoming/http/context.server.ts`, `infra/outgoing/drizzle/accessTable.server.ts`, and the `getMyAccess`, `listPeople` and `changeAccess` use cases); `shared/modules/company/` (`domain/Company.entity.ts` and its value objects, `repos/company/`, `infra/outgoing/drizzle/companyTable.server.ts`, the seed in `infra/outgoing/seed/`, and `useCases/updateCompanyProfile/` with `companyActions.ts`); `shared/modules/discovery/` (the filters `CategoriaFilter.ts`, `DeadlineFilter.ts`, `DistanceFilter.ts`, `EntidadeFilter.ts`, `EstadoFilter.ts`, `PlaceFilter.ts`, `PublicationDateFilter.ts`, `RadiusFilter.ts`, `ValorFilter.ts` and the values `Distance.value.ts`, `DiscoveryView.value.ts` in `domain/`, `repos/lote/`, `repos/loteCategoria/`, `repos/recolha/`, `infra/outgoing/drizzle/loteCategoriaManualTable.server.ts`, `infra/outgoing/seed/` (the fictional data that `dev:db` writes: `localDiscoverySeed`, then `discoveryRowsOf` and `insertDiscoveryRows`, which the tests' `DatabaseLoteStore` uses too), the `listLotes`, `getConcurso` and `setLoteCategoria` use cases, and `useCases/searchLotes/` with the search schema and the listing summary); `pages/discovery/modules/assistant/` (`domain/conversation.ts`, `repos/conversation/`, `infra/outgoing/assistantRuntime/` with `assistant.runtime.ts`, `AiSdkAssistantRuntime.server.ts` and `ScriptedAssistantRuntime.ts`, and `infra/outgoing/drizzle/conversationTable.server.ts`). In the assistant, `ConversationRepository.discardFrom` is the persistence step of Reverter and «Nova conversa»; the summary goes with its message. The summary is the `conversation_summary` table, one row per conversation, which `cairn_web` cannot DELETE ([#313](https://github.com/prumod/prumod/pull/313)).

The collector drops the `.server` suffix (it has no client bundle): `repos/concurso/DrizzleConcursoRepository.ts`. Its `infra/outgoing/` holds `anuncioSource/` (`anuncio.source.ts`, `DiarioDaRepublicaSource.ts`, `FixtureAnuncioSource.ts`, `feed.ts`, `anuncioText.ts`), `writeBatch/` (`NeonWriteBatches.ts`, `InMemoryWriteBatchesSpy.ts`) and `drizzle/` (`feedCursorTable.ts`, `cpvTableStateTable.ts`, `unappliedMigrations.ts`). One abstraction stays outside its adapters' folder: the collector's `WriteBatch` and `WriteBatches` in `domain/writeBatch.unitOfWork.ts`, because the repository interfaces reference them.

## Maintaining structure checks

Before adding or moving code or introducing a folder, apply the placement and dependency rules above. When the intended placement conflicts with existing enforcement:

1. Update `.dependency-cruiser.cjs` for the roles above: page UI, module roots, `.controller.ts` RPC entries, use cases and their helpers, `domain/`, `repos/<name>/`, and `.server.ts` adapters. Preserve module privacy and client/server isolation.
2. Update `scripts/prove-boundaries.mjs` in the same change: prove each new allowed import and each new rejection.
3. From the repository root, run `bun run lint:boundaries` and `bun run test:boundaries`. After changing server-function placement or imports, run `bun run build` and inspect `apps/web/dist/client` to verify server-only implementation and secrets are absent. Passing static import checks alone does not prove compiler extraction.
4. Update this reference and the affected architecture description to distinguish implemented enforcement from remaining gaps. Remove obsolete paths when moving an implementation.

Remaining gaps: scanning `apps/web/evals` once evaluations exist.

## Current workspace layout

```text
apps/web/
  src/routes/                         # TanStack Start UI and server-handler routes; thin, they compose pages
  src/pages/<page>/                   # <page>.page.tsx, components/, page-only client files, modules/<m>/ only this page uses
  src/shared/modules/<m>/             # modules that two or more pages use (access, company, discovery)
  src/shared/<support>/               # support below the modules: actions/, analytics/, api/, observability/, theme/
  src/style.css                       # the one stylesheet: Tailwind, Fontsource, initial-visual's tokens, @theme, base rules
  src/{compositionRoot,application,config,runtime}.server.ts  # the app's wiring; compositionRoot.server.ts builds the objects per request
  src/worker.ts                       # the Worker entry
  scripts/seedCompany.ts              # the CLI of `bun run seed:company`; every cloud deploy and `dev:db` run it
  scripts/seedLocalDiscovery.ts       # the CLI of `bun run seed:dev`: `dev:db` and the demo deploy (database prumod_demo) run it; it refuses any other database, and one with real data
  tests/acceptance/integration/       # Vitest bindings of root .feature contracts (*.feature.test.ts)
  tests/support/                      # shared test application fixtures
  tests/acceptance/e2e/               # Playwright-BDD step bindings
  tests/learning/                     # on-demand learning tests of external systems (bun run test:learning); not in check
  references/                         # reference designs and prototypes, outside the app
    interactive-wireframe.tsx         #   wireframe of the Later and Maybe features
    initial-visual/index.html           #   starting look of Now, light and dark (never edited)
  dist/                               # generated Worker entry and client assets
packages/
  db/src/                              # database client, schemas, and relations
  db/migrations/<timestamp_name>/     # Drizzle 1.0.0-rc.4 folder-based migrations
  infra/alchemy.run.ts                # Alchemy Cloudflare Website.Vite and Neon project stack
  infra/src/deployment.ts             # validated dev/testing/production bindings and domains
  infra/assistantOrigin.run.ts        # the assistant origin's Cloudflare tunnel stack (stage `assistant-origin`); deployed
  infra/src/assistantOrigin.ts        # its plain-data configuration: two hostnames, each with its own port, audience, key id, credential name and Access application; `publicKeyId` is declared, and `apps/assistant` does not read it
  infra/test/alchemy.run.ts           # local acceptance Worker stack
  infra/src/jobMonitors.ts            # the scheduled jobs' Healthchecks.io checks (slug, period, grace), with its colocated test
  infra/scripts/jobMonitors.ts        # the CLI of `monitors:register` and `monitors:status`
  infra/scripts/proveJobAlerts.ts     # the CLI of `monitors:prove`: broken jobs against a throwaway Healthchecks.io and mail catcher
  config/                             # workspace configuration package
packages/shared/src/<module>/        # runtime-independent cross-workspace code (places, categorias, model)
packages/shared/scripts/             # the CAOP import, run by hand; not part of the package's public code
tools/oxlint/anti-slop/               # vendored anti-slop Oxlint plugin (developer tooling)
apps/backup/
  src/                                # the daily dump, the restore check and the table-of-contents check (#270)
  sql/                                # export-collection.sql and insert-missing-rows.sql: the runbook's production restore
  tests/                              # typical tests: connection, dump, restore check, procedure, workflows, classification
  workflow/daily-backup.yml           # copied by hand to prumod/cairn-backups; it does not run in prumod
apps/collector/
  src/main.ts                         # the hourly run (schemaBehind check, then the recolha), or `bun run replay`: the replay of the «por ler» items
  src/compositionRoot.ts                  # builds the collector with the real database and feed
  src/modules/recolha/                # domain/, repos/<name>/, infra/outgoing/<name>/, useCases/collectAnuncios/, recolha.ts (public entry)
  tests/acceptance/                   # Vitest bindings of features/recolha (in-memory adapters)
  tests/support/                      # the in-memory world, the system world, real-anúncio helpers
  tests/typical/                      # the database grants test
  tests/fixtures/diarioDaRepublica/   # real public anúncios as text (no PDFs)
apps/assistant/                       # the assistant origin: a local Bun service on the PC (`@prumod/assistant`), run by systemd user units ([how-to](../how-to/run-assistant-origin.md))
  src/server.ts                       # binds 127.0.0.1 on port 4101 (testing) or 4102 (production); caps the request body at 64 KiB
  src/config/                         # loadConfig: reads the proposed `ASSISTANT_*` environment variables
  src/assertion/                      # verifyAssertion: the Ed25519 assertion in the proposed header `x-assistant-assertion`
  src/http/                           # createHandler: the one read-only endpoint, `GET /v1/conversations/:id`
  src/database/                       # the reads as `cairn_assistant`
  tests/typical/                      # the role's grants and the handler against the test PostgreSQL
  tests/support/disposableDatabase.ts # its own copy of the disposable-database helper; no other app's source is imported
  dist/                               # `bun run --cwd apps/assistant build`; git-ignored
  systemd/                            # assistant-origin-sync@.service and @.timer: the PC's sync, one template for both stages ([how-to](../how-to/run-assistant-origin.md))
apps/backup/                          # the daily backup, a GitHub Actions job in prumod/cairn-backups (its workflow: workflow/daily-backup.yml)
  src/dump.ts, src/restoreCheck.ts    # the two CLIs; manifest, migrations, pgTool, collectionCounts, cli are their helpers
  tests/typical/                      # manifest, migration copy, dump and restore check against the test PostgreSQL
  tests/support/disposableDatabase.ts # clones the wrapper's migrated template as cairn_backup
tests/system/                         # system tests that cross both apps (`lotes-within-the-radius.feature.test.ts`, `alteracoes-and-warnings.feature.test.ts`)
scripts/assistant-origin-sync-report.sh  # the PC sync's reporter: saves a good run's time and pings its monitor ([how-to](../how-to/run-assistant-origin.md))
features/<capability>/<use-case>.feature  # root contracts (Playwright-BDD; @backend ones in Vitest)
```

The collector keeps its own `apps/collector/src/modules/recolha/domain/entity.ts`; the web app uses the shared `Entity` and `Value`, and both apps use `Exception`, `Result` and `Spy` from `@prumod/shared/model`. `apps/web` depends on `@prumod/shared` (workspace). The root `tests/system/` folder is new: the system test runs the collector's `main.ts` against a controlled Diário da República and then `ListLotesUseCase` as `cairn_web`, so it lives outside both apps. `apps/assistant`, `apps/backup`, `apps/collector` and `apps/web` never import each other (`apps-are-independent`), and `scripts/check-boundaries.mjs` does not scan `tests/` at the root. `apps/assistant` has its own `tests/support/disposableDatabase.ts` instead of importing another app's helper, and `lint:boundaries` scans `apps/assistant/src` and `apps/assistant/tests`.

The repository is a Bun workspace over `apps/*` and `packages/*`. `apps/web` is a TanStack Start application built for Cloudflare Workers. `packages/infra` uses Alchemy to run the app locally and declares a Cloudflare target and, for cloud stages, a Neon project; the test fixture separately serves the compiled Worker in `workerd`. `packages/db` uses Drizzle with the Neon serverless HTTP driver. These package roles describe code structure, not a verified cloud deployment.

Nothing in `apps/web/src` imports `apps/web/references/`, and `lint:boundaries` does not scan it. `apps/web` `check-types` type-checks its `.tsx` files through `tsconfig.references.json`. See [the prototype contract](../product/system/prototype.md) for what each reference covers.

Generated build output, `.alchemy`/`.tanstack` local state/cache, and generated environment types are ignored. Keep secrets in ignored local environment files. The tracked `.env.schema` files define safe environment inputs.

## Currently enforced module privacy and dependency boundaries

The module roots are `apps/collector/src/modules`, `apps/web/src/pages`, `apps/web/src/pages/<page>/modules`, `apps/web/src/shared/modules`, `apps/web/src/shared` (without `modules/`), and `packages/shared/src`. In a module under one of them, the production files at the module's root are its public entry points, and so are the web modules' `useCases/*/*.controller.ts` RPC entries. Nested files are private. Other modules must import through the public entry points. App files outside every module (the composition file, routes, tests) may import any module root and any `.controller.ts` entry (`entrypoint-boundary-from-app`). A module's own colocated unit tests may import its private production files; other modules may not import private implementations or tests. Production code cannot import tests.

The dependency rules also enforce these workspace boundaries:

- Client application code cannot import `.server.ts` files, `src/worker.ts`, server routes, server environment/services, database/infrastructure packages, Node APIs, or server runtime dependencies (`client-cannot-import-server`). `.controller.ts` entries and server-only files are classified separately; tests and the generated route tree have explicit exceptions.
- A page's own UI reaches its page modules only through their root files and `.controller.ts` entries (`page-ui-imports-module-entries`).
- Page UI is everything in `pages/<page>/` outside `modules/`, plus every `.tsx` file. `.server.ts` files (`server-cannot-import-client`) and `.controller.ts` entries (`rpc-cannot-import-client`) cannot import it. Start transforms the RPC entries' server handlers into client-callable stubs.
- A page module may import its own page's other modules, and nothing else under `apps/web/src/pages/` (`page-module-cannot-import-pages`). Nothing under `apps/web/src/shared/` imports `apps/web/src/pages/` (`shared-cannot-import-pages`), and shared support code (`shared/` outside `modules/`) cannot import `shared/modules/` (`shared-support-cannot-import-modules`).
- Plain production `.ts` files under a web module's `useCases/<useCase>/` and use-case helpers directly under `useCases/*.ts` (excluding `.server.ts`, `.controller.ts`, and tests) share one isolation boundary. For value imports, a use case may import its own use-case folder, its module's `useCases/*.ts` helpers, its own `domain/` files, its own abstractions (`repos/<x>/` or `infra/outgoing/<x>/` files named `<lower>.{repository,runtime,source}.ts`), any module's isomorphic root (`<m>/<m>.ts`), `packages/shared/src`, `apps/web/src/shared/actions/actions.ts`, or `zod`; a helper has the same allowlist except its module's use-case folders. Both may import another `useCases/<other>/` folder of the same module with `import type` only. Neither can import `.controller.ts` or `.server.ts` files, including type-only imports (`feature-usecase-is-independent`, `feature-usecase-type-only-boundary`, `feature-usecase-helper-is-independent`, `feature-usecase-helper-type-only-boundary`, `feature-usecase-cannot-import-adapters`).
- A web module's `domain/` files (excluding `.server.ts` and `.controller.ts`) may import only their own module's `domain/` files, any module's isomorphic root, `packages/shared/src`, `apps/web/src/shared/actions/actions.ts`, or `zod` (`module-domain-is-independent`). A file in `repos/<name>/` that does not end in `.server.ts` (the interface and the in-memory adapter) may import only its own module's `domain/` and `repos/` files that do not end in `.server.ts`, any module's isomorphic root, `packages/shared/src`, or `zod` (`module-repo-is-independent`). `apps/web/src/shared/actions/actions.ts` may import only `packages/shared/src` or `zod`.
- Production `.ts` files under `apps/collector/src/modules/<module>/useCases/<useCase>/` may import only their own use-case folder, their module's `domain/`, its abstractions (`repos/<name>/<lower>.repository.ts`, `infra/outgoing/<name>/<lower>.source.ts`) and `packages/shared/src` (`collector-usecase-is-independent`); those abstractions only the module's `domain/`, other abstractions and `packages/shared/src` (`collector-abstraction-is-independent`); `domain/` files only their own `domain/` and `packages/shared/src`. Only the adapters, the composition file and `main.ts` reach the database, the network and unpdf. `apps/assistant`, `apps/backup`, `apps/collector` and `apps/web` never import each other (`apps-are-independent`); `packages/shared` never imports `apps/assistant` or `apps/backup` (`cross-application-shared-is-independent`).
- There is no current `packages/ui` workspace package. A reserved rule rejects server imports from that future client package shape, and synthetic boundary tests exercise it.
- `packages/shared/src` cannot depend on `apps/web`, application packages, or the framework, database, validation, and runtime dependencies listed in `.dependency-cruiser.cjs`; the rule also reserves the absent `ui` package path. Keep this code runtime-independent.
- Circular dependencies and unresolved imports fail. The runtime-resolved `cloudflare:workers` import is the explicit unresolved-import exception.
- These rules also apply to `import type` dependencies. Only the circular-dependency rule ignores cycles made entirely of type-only imports, because TanStack Router's generated `apps/web/src/routeTree.gen.ts` imports the router type from `router.tsx`.

`bun run lint:boundaries` scans the application source/tests, `packages/db/src`, Alchemy declarations/tests under `packages/infra` (including `packages/infra/src`), and `packages/shared/src`. `.alchemy` generated cache/state is excluded. `bun run test:boundaries` proves allowed imports (public entry points, route-to-server, own-module tests; page UI → module RPC → use case → server adapter → database; use-case helpers, same-module type-only use-case imports and cross-module root imports; the composition file importing shared and page module roots; a page importing its own page module's root; a module root exporting its repository interface and in-memory adapter; the collector's use case → repository → domain → shared) and rejects each rule above with a representative import. It also creates a temporary `packages/ui` client file to prove that the reserved UI boundary rejects server imports; the package is absent from the actual workspace. These checks enforce dependency shape, not runtime behavior or provider configuration.

There is no separate `src/rpc` layer.

## Test discovery

Vitest discovers colocated tests under `apps/web/src/**/*.{spec,test}.{ts,tsx}`, the collector's under `apps/collector/{src,tests}/**/*.{spec,test}.ts`, the assistant's under `apps/assistant/{src,tests}/**/*.{spec,test}.ts`, the backup's under `apps/backup/tests/**/*.{spec,test}.ts`, and `packages/*/src/**/*.{spec,test}.{ts,tsx}`. It also discovers the tests of a package's import scripts under `packages/*/scripts/**/*.{spec,test}.ts` (`packages/shared/scripts/` holds the CAOP import). It also discovers integration tests under `apps/web/tests/{acceptance,typical}/integration/` and the system tests under `tests/system/` at the repository root (`tsconfig.acceptance.json` type-checks `tests/system/**/*.feature.test.ts` too). Playwright-BDD discovers root contracts under `features/`, with bindings under `apps/web/tests/acceptance/e2e/` (`discovery.steps.ts` binds the browser scenarios of `features/discovery/lotes-within-the-radius.feature`, and `alteracoes-and-warnings.steps.ts` those of `features/recolha/alteracoes-and-warnings.feature`); it skips the scenarios tagged `@backend`, which Vitest binds (`features/recolha/` in `apps/collector/tests/`). Browser fixtures use the compiled Worker and disposable database/proxy pair. See [Testing](../../TESTING.md) for commands and current evidence limits.
