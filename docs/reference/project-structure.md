# Project structure

This reference defines the required feature-driven structure and separately records the current workspace and enforced dependency boundaries. Do not create empty directories just to match an example.

## Apps, packages and infra

Base: [Where do the collector and the code it shares with the web app live?](https://github.com/prumod/prumod/issues/194).

- An **app** is a unit of deployment. Code deployed to a different environment (the Cloudflare Worker or a GitHub Actions job) goes in its own app. One app may hold several runtimes when its framework compiles them together, as TanStack Start does for the browser and the Worker.
- A **package** is a unit of packaging. Its runtime, dependencies and compile settings must be compatible with every destination that uses it: each app and each runtime inside that app. Code whose destinations differ goes in its own package. A shared package holds only code that more than one app uses; everything else stays in the app that uses it.
- **Infra** is code that talks to something outside our apps, on either side: a database, the browser, the Diário da República feed or a model provider. The frontend can have infra too.

Built: `packages/shared`, the isomorphic code that the web app and the collector use (the CAOP place catalogue, the annex I categorias with the CPV table and, since slice 05 ([#259](https://github.com/prumod/prumod/issues/259)), the `Entity` and `ValueObject` base classes in `model/model.ts`, implemented in `model/internal/`), which replaced the reserved root `shared/src`; `apps/collector`, the collector (slice 04, [#258](https://github.com/prumod/prumod/issues/258)); and the tables that both apps use in `packages/db/src/schema/`: auth, `concursos.ts` (`entidade_adjudicante` with its `entidade_designacao` aliases, `concurso`, `anuncio`, `lote`) and `recolha.ts` (`recolha`, `recolha_item`) ([What are the tables, columns and keys of the Now database?](https://github.com/prumod/prumod/issues/233#issuecomment-6726944738)). App-only tables stay in their app. The collector-only tables, `feed_cursor` and `cpv_table_state`, live in `apps/collector/src/modules/recolha/infra/outgoing/drizzle/*Table.ts`.

Planned migration ownership, not yet built ([What are the tables, columns and keys of the Now database?](https://github.com/prumod/prumod/issues/233#issuecomment-6726944738)):

- `packages/db/migrations/` holds the only migration history. `drizzle-kit generate` writes it from every table file that the `schema` globs in `packages/db/drizzle.config.ts` list. Today these are `packages/db/src/schema/{auth,concursos,recolha}.ts`, `apps/web/src/server/modules/*/infra/outgoing/drizzle/*Table.ts`, `apps/web/src/pages/*/infra/*Table.server.ts` (added by slice 08, [#262](https://github.com/prumod/prumod/issues/262), for the assistant's `conversationTable.server.ts` and future feature-owned tables), and `apps/collector/src/modules/*/infra/outgoing/drizzle/*Table.ts`. A new table location adds its glob in the same pull request.
- A migration that adds a table grants it to the roles `cairn_web`, `cairn_collector` and `cairn_backup` explicitly; there are no default privileges. `apps/collector/tests/typical/grants.test.ts` compares every table's grants with the design's list and fails on a table it does not list.
- A table belongs to the one module that writes it. Other modules only read it. An app table may reference a `packages/db` table. A `packages/db` table never references an app table. Collector tables never reference web tables.
- Only the deploy (the `migrations` option of the Alchemy `Neon.Project` in `packages/infra/alchemy.run.ts`) , the test fixtures and the local development database (`bun run dev:db`) apply migrations. The collector never migrates. At start, it checks that the database has applied every migration in its checkout. Otherwise it writes nothing and logs `collection_failed` with reason `schemaBehind`. It reads the journal of whichever runner applied them: `public.__alchemy_migrations` (the deploy, Alchemy's `Neon.Project`) or `drizzle.__drizzle_migrations` (the test fixtures and `dev:db`). A journal the `cairn_collector` role was never granted counts as absent, so the check reports `schemaBehind` rather than a permission error.
- A merged migration is never edited. A change that removes or narrows anything (a drop, a rename, `NOT NULL` on existing rows, a tighter CHECK) is expand-then-contract over two releases.

Also planned: `apps/web/evals/assistant/` for the assistant's evaluation (reference requests, fixed world, Verifier, runner and committed reports). It belongs to `apps/web` because it composes that app's action catalogue and guard, and it sits outside `tests/` because `test:fast` never calls a model. Base: [How do the assistant's reference-request evaluations run?](https://github.com/prumod/prumod/issues/234#issuecomment-6726904291).

Also planned for Now, with the first slice that needs each (base: [What is the program design inside each Now module?](https://github.com/prumod/prumod/issues/235#issuecomment-6726996956)):

- **Modules.** `apps/collector/src/modules/recolha/` (the `Concurso` entity, the parser, `CollectAnunciosUseCase`); `apps/web/src/server/modules/company/` (built by slice 05 and extended in slice 11: the `Company` domain in its root `company.ts`, the repository and seed in `company.server.ts`); `apps/web/src/pages/discovery/` (built by slices 05, 06, 09 and 10: `ListLotesUseCase`, `RadiusFilter`, filters/sort, the place filter and tree (`PlaceFilter`, `placeTreeOf`), the listing page, and the consulta (`GetConcursoUseCase`, `getConcurso.functions.ts`, `concurso.presenter.ts`, `ConcursoConsultaView`); still planned: `ChangeViewUseCase` for view actions, comparison, the places map and manual categoria); `apps/web/src/pages/assistant/` (built by slice 08, [#262](https://github.com/prumod/prumod/issues/262): `assistant.ts`, `assistant.server.ts`, `assistantPanel.tsx`, `useCases/` helpers `assistantLoop.ts`, `guardedTools.ts`, `modelInput.ts`, `sendMessage/`, `getConversation/`, and `infra/` with `conversationTable.server.ts`, Drizzle/in-memory `ConversationRepository`, `AiSdkAssistantRuntime`, `ScriptedAssistantRuntime`; the conversation compaction added `AssistantRuntime.summarize`, `ModelInput.planCompaction`, `ConversationRepository.discardFrom` and the `conversation_summary` table; still planned: comments, citations, confirmation, revert, mode); `apps/web/src/shared/actions/` (built by slices 11 and 08: the isomorphic action catalogue, `Step` and `DataChange`).
- **Composition.** One composition file per app: `apps/web/src/server/composition.server.ts`, built per request (it replaces `getRuntime`), and `apps/collector/src/composition.ts`, built once at start.
- **Imports between modules.** A use case or domain file may import another feature's or server module's public, framework-free root file (for example `pages/discovery/discovery.ts` or `server/modules/company/company.ts`) and `src/shared/actions`. It still never imports another module's `infra/`, `.server.ts` or `.functions.ts` files. Inside a feature, a use case may also import the plain `useCases/*.ts` root helpers (such as the assistant's `assistantLoop.ts`) and another use case of the same feature, which it receives through its constructor (`ChangeViewUseCase` receives `ListLotesUseCase` and `GetConcursoUseCase`). Slice 08 ([#262](https://github.com/prumod/prumod/issues/262)) enforced these rules in `.dependency-cruiser.cjs` and `scripts/prove-boundaries.mjs`:
  - **Enforced use-case helper role:** plain `.ts` files directly under `pages/<feature>/useCases/`, excluding `*.server.ts`, `*.functions.ts` and tests. Helpers share the use-case bans: no `infra/`, `.server.ts` or `.functions.ts` import, type-only imports included.
  - **Enforced same-feature imports:** a use case or helper may import its feature's `useCases/*.ts` helpers, and another `useCases/<other>/` folder of the same feature with `import type` only (`dependencyTypesNot: ["type-only"]` on the value-import rejection), keeping value imports rejected so the composition file stays the one place that builds objects.
  - **Enforced cross-feature framework-free root imports:** a use case or helper may import another feature's framework-free root file (`pages/<feature>/<feature>.ts`), while importing another feature's use case or helper directly stays rejected (`entrypoint-boundary-apps-web-src-pages`).
  - **Proofs:** `scripts/prove-boundaries.mjs` proves same-feature use case → helper (allowed), same-feature use case → another use case (`import type` allowed, value import rejected by `feature-usecase-is-independent`), helper → `infra/` / `.functions.ts` / `packages/db` (rejected), and cross-feature use case → `pages/<feature>/<feature>.ts` (allowed) vs another feature's nested use case (rejected).
  - **Still planned:** a dedicated rule restricting what `pages/<feature>/<feature>.ts` itself may import (beyond `client-cannot-import-server`), and adding `apps/web/evals` to the paths in `scripts/check-boundaries.mjs` once the evaluation arrives.
- **Request context.** Every server function of the access and discovery features builds its context through one helper, `approvedContext({ write, administrator })` in `apps/web/src/server/modules/access/infra/incoming/http/context.server.ts`, which `.functions.ts` files import through the module's server root, `access.server.ts`. Slice 05 ([#259](https://github.com/prumod/prumod/issues/259)) moved it there from `pages/access/useCases/`, because discovery, a second feature, needs it. It is not in `server/shared`, because `server/shared` cannot import server modules under the current dependency rules, and a `.functions.ts` file cannot import another feature's root file. For a write, it checks the origin first, then the session (401), then approval (403); it sets `no-store`, reads the person's company through `DrizzleCompanyRepository` and returns `{ user, access, repository, company, database }`. `signedInContext()`, beside it, checks only the session, for `getMyAccess`. The `SignedInPerson` type that both return is in `server/modules/access/domain/SignedInPerson.ts`, exported by the module's root `access.ts`. They take the place of the walking skeleton's access context, deleted with its access code (base: «Server functions, sign-in and access» in [the Now technical design](technical-design-now-discovery.md)).
- **Marks.** Discovery does not import the assistant feature. The Now layout reads the comment marks through the assistant's root `marks.functions.ts` and passes them to the discovery components as props.

## Required feature-driven structure

Organize application code by the feature that owns its behavior. A page feature owns its components, use cases, and colocated tests. A feature that needs server-backed behavior splits that code into three folders by role:

- `domain/` holds domain rules that several use cases share, such as actors, errors, and authorization rules. It imports no framework, database, or adapter code. Add a file here only when more than one use case needs the same rule.
- `infra/` holds the feature's infra: code that talks to something outside our apps, such as the implementations of persistence interfaces that the application defines. Server-only infra, such as a database repository, uses the `.server.ts` suffix.
- `useCases/` holds one folder per use case, containing its application logic and client-callable adapter. A use case's tests live in its folder. Helpers that several use cases share, such as `failureResponse.server.ts`, and their tests stay at the `useCases/` root. The request context helper is not one of them: it serves several features, so it lives in `src/server/modules/access/`.

For example:

```text
src/
  pages/
    <feature>/
      <feature>.page.tsx
      components/
        <component>.tsx
        <component>.test.tsx
      domain/
        <rule>.ts
      infra/
        <records>.server.ts
      useCases/
        failureResponse.server.ts
        failureResponse.server.test.ts
        <changeRecord>/
          <changeRecord>.ts
          <changeRecord>.test.ts
          <changeRecord>.functions.ts
        <listRecords>/
          <listRecords>.ts
          <listRecords>.test.ts
          <listRecords>.functions.ts
  shared/
    components/
      layout/
        layout.tsx
    notifications/
      notificationService.tsx
```

`domain/<rule>.ts` holds a rule that both use cases enforce, such as an actor type, an error type and a permission check, so the rule lives in `domain/`.

`useCases/<changeRecord>/<changeRecord>.ts` is the application use case. It owns the operation's business rules and declares the interfaces it needs, such as a `RecordWriter`. It receives implementations through dependency injection. It does not import TanStack Start, React, HTTP/request APIs, database clients, or `infra/` files. The server adapter obtains the authenticated identity and supplies the required facts or dependencies.

`useCases/<changeRecord>/<changeRecord>.functions.ts` and `useCases/<listRecords>/<listRecords>.functions.ts` are the client-callable adapters. They define `createServerFn` entry points, register Zod input schemas directly when accepting input, wire the `infra/` repositories into the use cases, and invoke them. The installed Start compiler rejects client imports of `**/*.server.*`, so RPC wrappers must use `.functions.ts`; reserve `.server.ts` for server-only implementation.

The server context helper (`src/server/modules/access/infra/incoming/http/context.server.ts`) obtains the authenticated identity, the current access facts and the person's company, enforces request-origin rules and sets response headers. `useCases/failureResponse.server.ts` maps application errors to HTTP failures. `components/<component>.tsx` receives the server functions as props, so its tests inject fakes; the page binds the real ones with `useServerFn`. `infra/<records>.server.ts` implements the application-owned persistence interfaces with Drizzle. The direction is page → `.functions.ts` adapter → use case; infrastructure implements interfaces that the application owns.

Start compiles server-function handlers and server-only middleware into server code and replaces their client entry points with RPC stubs. Server-only imports in `.functions.ts` must be used only inside those compiled boundaries. Client code may import the feature's `.functions.ts` entry point, but may not import `.server.ts` implementations, persistence, credentials, or runtime configuration directly. Verify this separation with both the static checks and the production build.

Keep use cases, domain rules, and infrastructure private to their owning feature. Other features consume an intentional public entry point rather than importing nested implementations. Move code into `shared` when multiple features actually use the same capability; keep shared modules organized by capability, such as notifications or layout. TanStack file routes remain thin framework entry points that compose the owning page.

The access feature follows this structure. `pages/access/` holds the page (`access.page.tsx`), `accessAuthClient.ts` and `useCases/` (three use cases and their adapters); it has no `domain/` and no root file. `src/server/modules/access/` holds the framework-free root `access.ts` (`Access`, `AccessRefusal`, `accessStatuses`, `AccessStatus`, `AccessRefusalReason`, `SignedInPerson`, `AccessRepository`, `PersonAccess`, `InMemoryAccessRepository`), which the access use cases and adapters import, `domain/` (`Access.entity.ts`, `SignedInPerson.ts`), the server root `access.server.ts` (`approvedContext`, `signedInContext`, `DrizzleAccessRepository`), `repos/access/` (the `AccessRepository` interface, the Drizzle and in-memory repositories, `DrizzleAccessMapper` and the contract test), the request context in `infra/incoming/http/context.server.ts`, and the `user_access` table in `infra/outgoing/drizzle/accessTable.ts`.

The discovery feature (slice 05) follows it too. `pages/discovery/` holds the root `discovery.ts` (framework-free public entry: `ListLotesUseCase`, `GetConcursoUseCase`, `RadiusFilter`, `Distance`, `InMemoryLoteRepository`, the presenters (`presentLoteList`, `presentConcurso`) and the types), the root `discovery.server.ts` (`DrizzleLoteRepository`), `discovery.page.tsx` (the access page renders it for an approved person), `components/`, `domain/`, `infra/` (the Drizzle and in-memory `LoteRepository`) and `useCases/listLotes/` (the use case, the `LoteRepository` interface and `listLotes.functions.ts`, behind `approvedContext`). `ListLotesUseCase` takes the company as a structural `SearchArea` (`{ location: { latitude, longitude }, radius: { km } }`) that `Company` satisfies, so the use case imports nothing from the company module; the current dependency rules forbid that import. The company module (`src/server/modules/company/`) has the framework-free root `company.ts` (`Company`, `Radius`, `CompanyLocation`, `Alvara`, `CompanyRepository` with `get`, `exists`, and `save`, `InMemoryCompanyRepository`), `company.server.ts` (the tables, `DrizzleCompanyRepository`, `seedCompany`), `domain/` (`Company.entity.ts` and the value objects), `repos/company/` (the repository interface, its Drizzle and in-memory adapters, `DrizzleCompanyMapper` and the contract test), and `infra/outgoing/` (`drizzle/companyTable.ts` and the seed in `seed/`). The company profile feature (`pages/company/`, slice 11, [#265](https://github.com/prumod/prumod/issues/265)) holds `company.ts` (public entry: `UpdateCompanyProfileUseCase`, `updateCompanyProfileInputSchema`, `companyActions`, `presentUpdateCompanyProfileStep`), `company.page.tsx` (served at `/empresa`), `components/alvaraEditor.tsx`, and `useCases/updateCompanyProfile/` (behind `approvedContext`). `apps/web/src/shared/actions/actions.ts` provides the isomorphic `ActionCatalogue`, `DataChange`, `Step`, and `ActionContext`, composed in `apps/web/src/server/composition.server.ts`. Place new feature-owned behavior inside its feature rather than introducing a top-level technical layer to satisfy a checker.

The assistant feature (`pages/assistant/`, slice 08, [#262](https://github.com/prumod/prumod/issues/262)) follows the same structure. It holds the framework-free root `assistant.ts` (`SendMessageUseCase`, `GetConversationUseCase`, `GuardedTools`, `ModelInput`, `AssistantRuntime`, `ConversationRepository`, `InMemoryConversationRepository`, `ScriptedAssistantRuntime`, schemas and types), the server-only root `assistant.server.ts` (`AiSdkAssistantRuntime`, `DrizzleConversationRepository`, and the conversation Drizzle tables), `assistantPanel.tsx`, `useCases/` helpers (`assistantLoop.ts`, `guardedTools.ts`, `modelInput.ts`, `assistant.runtime.ts`, `conversation.repository.ts`, `conversation.types.ts`), the `sendMessage/` and `getConversation/` use-case folders (each with its use case and `.functions.ts` adapter behind `approvedContext`), and `infra/` (`conversationTable.server.ts`, Drizzle and in-memory `ConversationRepository`, `AiSdkAssistantRuntime`, `ScriptedAssistantRuntime`, and the repository contract test).

The conversation compaction ([#313](https://github.com/prumod/prumod/pull/313)) lives in the same feature. `ModelInput` (`planCompaction`, `build`) decides what to summarise and builds the messages; `AssistantLoop` makes the one `AssistantRuntime.summarize` call, which `AiSdkAssistantRuntime` and `ScriptedAssistantRuntime` implement; `SendMessageUseCase` stores the summary in the request's one write. `ConversationRepository` gained `discardFrom` (the persistence step of Reverter and «Nova conversa»; the summary goes with its message) and returns the summary from `load`, with the runs only of the messages after it. The summary is the `conversation_summary` table in `infra/conversationTable.server.ts`, one row per conversation, which `cairn_web` cannot DELETE.

## Module layout

A module under `*/modules/*` (`apps/web/src/server/modules/{access,company}` and `apps/collector/src/modules/recolha`) splits its code by role. The file names follow [Classes, pattern names and file names](../../CODING_STANDARDS.md#classes-pattern-names-and-file-names).

```text
modules/<module>/
  <module>.ts                       # framework-free public entry
  <module>.server.ts                # server-only public entry (apps/web)
  domain/                           # entities and value objects, with the exceptions only they use
    exceptions/<name>.exception.ts  # an exception that two or more objects use
  repos/<name>/
    <name>.repository.ts            # the interface
    Drizzle<Name>Repository.server.ts
    Drizzle<Name>Mapper.server.ts   # domain entity <-> database rows, specific to Drizzle
    InMemory<Name>Repository.ts
    <name>.repository.contract.test.ts
  infra/
    incoming/<transport>/           # infra that receives data, such as the HTTP request context
    outgoing/<name>/                # infra that talks to databases and outside services
      drizzle/<name>Table.ts        # the module's tables, read by drizzle-kit
  useCases/<useCase>/               # the collector's use cases
```

The collector drops the `.server` suffix: `repos/concurso/DrizzleConcursoRepository.ts`. Its `infra/outgoing/` holds `anuncioSource/` (`anuncio.source.ts`, `DiarioDaRepublicaSource.ts`, `FixtureAnuncioSource.ts`, `feed.ts`, `anuncioText.ts`), `writeBatch/` (`NeonWriteBatches.ts`, `InMemoryWriteBatches.ts`) and `drizzle/` (`feedCursorTable.ts`, `cpvTableStateTable.ts`, `unappliedMigrations.ts`). One abstraction stays outside its adapters' folder: the collector's `WriteBatch` and `WriteBatches` in `domain/writeBatch.ts`, because the repository interfaces reference them.

## Maintaining structure checks

Before adding or moving code or introducing a folder, apply the ownership and dependency rules above. When the intended placement conflicts with existing enforcement:

1. Update `.dependency-cruiser.cjs` to distinguish client modules, client-callable `useCases/*/*.functions.ts` adapters, plain `useCases/*/*.ts` application use cases, `domain/` rules, and `infra/*.server.ts` repositories within a feature. Preserve feature privacy and client/server isolation; replace path-wide assumptions with rules for these roles.
2. Update `scripts/prove-boundaries.mjs` in the same change. Prove allowed same-feature page-to-server-function, server-function-to-use-case, and use-case-to-domain imports. Prove rejection of use-case imports of infrastructure, domain imports of use cases or infrastructure, direct client imports of server-only implementation, and cross-feature private imports.
3. From the repository root, run `bun run lint:boundaries` and `bun run test:boundaries`. After changing server-function placement or imports, run `bun run build` and inspect `apps/web/dist/client` to verify server-only implementation and secrets are absent. Passing static import checks alone does not prove compiler extraction.
4. Update this reference and the affected architecture description to distinguish implemented enforcement from remaining gaps. Remove obsolete paths when moving an implementation.

The current checks distinguish `useCases/*/*.functions.ts` RPC entries, `.server.ts` helpers, plain `useCases/*/*.ts` use cases, `useCases/*.ts` use-case helpers, `domain/*.ts` rules, `infra/*.server.ts` repositories, and framework-free feature roots (`pages/<feature>/<feature>.ts`). Their synthetic proofs in `scripts/prove-boundaries.mjs` cover the allowed and rejected imports above, including same-feature type-only use-case imports, use-case helpers, and cross-feature framework-free root imports (slice 08, [#262](https://github.com/prumod/prumod/issues/262)). `server-module-cannot-import-pages` rejects every import from `apps/web/src/server/modules/` into `apps/web/src/pages/`, feature roots included. Other server code, such as the composition file `server/composition.server.ts`, may import a feature's root file (`pages/<feature>/<feature>.ts`) and no other `pages/` file; `server-cannot-import-client` allows the root-file pattern. `scripts/prove-boundaries.mjs` proves both: `server/probe.server.ts` → `pages/one/one.ts` is allowed, and `server/modules/two/probe.ts` → `pages/one/one.ts` is rejected. For modules, `server-module-repo-is-independent` lets a file in a server module's `repos/<name>/` that does not end in `.server.ts` import only its own module's `domain/` and `repos/` files that do not end in `.server.ts`, `packages/shared` and `zod`. `server-module-domain-root-is-independent` lets the module's root (`company.ts`) export those `repos/<name>/` files too, so it exports `CompanyRepository` and `InMemoryCompanyRepository`. In the collector, `collector-abstraction-is-independent` lets an abstraction (`repos/<name>/<lower>.repository.ts` or `infra/outgoing/<name>/<lower>.source.ts`) import only its module's `domain/`, other abstractions and `packages/shared`; `collector-usecase-is-independent` also allows those abstractions. `scripts/prove-boundaries.mjs` proves each rule. Remaining gaps: a dedicated rule restricting what `pages/<feature>/<feature>.ts` itself may import, and scanning `apps/web/evals` once evaluations exist.

## Current workspace layout

```text
apps/web/
  src/routes/                         # TanStack Start UI and server-handler routes
  src/pages/<feature>/                # page, useCases/, domain/, and infra/ code
  src/shared/<module>/                # reusable client modules
  src/shared/theme/                   # theme.tsx is the public entry; theme.test.tsx is its colocated unit test
  src/style.css                       # the one stylesheet: Tailwind, Fontsource, initial-visual's tokens, @theme, base rules
  src/server/modules/<domain>/        # server capabilities shared across feature/route consumers (access, company): domain/, repos/<name>/, infra/{incoming,outgoing}/
  src/server/shared/<module>/         # server-only support
  scripts/seedCompany.ts              # the CLI of `bun run seed:company`; every cloud deploy and `dev:db` run it
  tests/acceptance/integration/       # Vitest bindings of root .feature contracts (*.feature.test.ts)
  tests/typical/integration/          # technical HTTP/database integration tests without a scenario
  tests/support/                      # shared test application fixtures
  tests/acceptance/e2e/               # Playwright-BDD step bindings
  references/                         # reference designs and prototypes, outside the app
    interactive-wireframe.tsx         #   wireframe of the Later and Maybe features
    initial-visual/index.html           #   starting look of Now, light and dark (never edited)
  dist/                               # generated Worker entry and client assets
packages/
  db/src/                              # database client, schemas, and relations
  db/migrations/<timestamp_name>/     # Drizzle 1.0.0-rc.4 folder-based migrations
  infra/alchemy.run.ts                # Alchemy Cloudflare Website.Vite and Neon project stack
  infra/src/deployment.ts             # validated dev/testing/production bindings and domains
  infra/test/alchemy.run.ts           # local acceptance Worker stack
  config/                             # workspace configuration package
packages/shared/src/<module>/        # runtime-independent cross-workspace code (places, categorias, model)
packages/shared/scripts/             # the CAOP import, run by hand; not part of the package's public code
tools/oxlint/anti-slop/               # vendored anti-slop Oxlint plugin (developer tooling)
apps/collector/
  src/main.ts                         # the hourly run: schemaBehind check, then the recolha
  src/composition.ts                  # builds the collector with the real database and feed
  src/modules/recolha/                # domain/, repos/<name>/, infra/outgoing/<name>/, useCases/collectAnuncios/, recolha.ts (public entry)
  tests/acceptance/                   # Vitest bindings of features/recolha (in-memory adapters)
  tests/system/                       # the same feature against a controlled feed and the disposable database
  tests/typical/                      # the database grants test
  tests/fixtures/diarioDaRepublica/   # real public anúncios as text (no PDFs)
tests/system/                         # system tests that cross both apps (lotes-within-the-radius.feature.test.ts)
features/<capability>/<use-case>.feature  # root contracts (Playwright-BDD; @backend ones in Vitest)
```

The collector keeps its own `apps/collector/src/modules/recolha/domain/entity.ts`; only the web app (the company module and discovery's `Distance`) uses the shared `Entity` and `ValueObject`. `apps/web` depends on `@prumod/shared` (workspace). The root `tests/system/` folder is new: the system test runs the collector's `main.ts` against a controlled Diário da República and then `ListLotesUseCase` as `cairn_web`, so it lives outside both apps. `apps/collector` and `apps/web` never import each other, and `scripts/check-boundaries.mjs` does not scan `tests/`.

The repository is a Bun workspace over `apps/*` and `packages/*`. `apps/web` is a TanStack Start application built for Cloudflare Workers. `packages/infra` uses Alchemy to run the app locally and declares a Cloudflare target and, for cloud stages, a Neon project; the test fixture separately serves the compiled Worker in `workerd`. `packages/db` uses Drizzle with the Neon serverless HTTP driver. These package roles describe code structure, not a verified cloud deployment.

Nothing in `apps/web/src` imports `apps/web/references/`, and `lint:boundaries` does not scan it. `apps/web` `check-types` type-checks its `.tsx` files through `tsconfig.references.json`. See [the prototype contract](../product/system/prototype.md) for what each reference covers.

Generated build output, `.alchemy`/`.tanstack` local state/cache, and generated environment types are ignored. Keep secrets in ignored local environment files. The tracked `.env.schema` files define safe environment inputs.

## Currently enforced module privacy and dependency boundaries

For modules under `apps/collector/src/modules`, `apps/web/src/pages`, `apps/web/src/shared`, `apps/web/src/server/modules`, `apps/web/src/server/shared`, and `packages/shared/src`, production files at the module root are public entry points. Nested files are private. Other modules must import through the public entry point. A module's own colocated unit tests may import its private production files; other modules may not import private implementations or tests. Production code cannot import tests.

The dependency rules also enforce these workspace boundaries:

- Client application code cannot import `.server` implementations, server routes, server environment/services, database/infrastructure packages, Node APIs, or server runtime dependencies. Compiled feature `.functions.ts` entry points and server-only files are classified separately; tests and the generated route tree have explicit exceptions.
- A feature page may import its own `useCases/*/*.functions.ts` entry points. RPC adapters may import use cases, domain rules, infrastructure, and server helpers, but cannot import client pages or shared UI modules. Start transforms their server handlers into client-callable stubs.
- Plain production `.ts` files under `pages/<feature>/useCases/<useCase>/` and use-case helpers directly under `pages/<feature>/useCases/*.ts` (excluding `.server.ts`, `.functions.ts`, and tests) share the same isolation boundary. For value imports, a use case may import other files in its own use-case folder, its feature's `useCases/*.ts` helpers, `pages/<feature>/domain/` files, a feature's framework-free root (`apps/web/src/pages/<f>/<f>.ts`, where `<f>` is a dotless slug matching `[a-z][A-Za-z0-9]*`), runtime-independent `packages/shared/src` modules, the isomorphic `apps/web/src/shared/actions/actions.ts` root, a server module's framework-free domain root (`apps/web/src/server/modules/<m>/<m>.ts`), or `zod` (for action input schemas); a use-case helper has the same value-import allowlist except it cannot value-import individual `useCases/<useCase>/` folders. Both may import another `useCases/<other>/` folder of the same feature with `import type` only. Neither can import `.functions.ts`, `.server.ts`, or `pages/<feature>/infra/` files, including type-only imports (`feature-usecase-cannot-import-adapters`, `feature-usecase-type-only-boundary`, `feature-usecase-helper-type-only-boundary`).
- Server-module domain roots (`apps/web/src/server/modules/<m>/<m>.ts`) and their non-adapter `domain/*.ts` files may import only their own non-adapter `domain/` files, `packages/shared/src`, `apps/web/src/shared/actions/actions.ts`, or `zod`; `apps/web/src/shared/actions/actions.ts` may import only `packages/shared/src` or `zod`. This prevents server-only implementations, persistence, Drizzle, Node APIs, or server runtime dependencies from leaking through a domain root to client code.
- Production `.ts` files under `pages/<feature>/domain/` may import only other domain files of the same feature or runtime-independent `packages/shared/src` modules.
- Production `.ts` files under `apps/collector/src/modules/<module>/useCases/<useCase>/` may import only their own use-case folder, their module's `domain/` and `packages/shared/src`; `apps/collector/src/modules/<module>/domain/` files only their own `domain/` and `packages/shared/src`. Only `infra/`, the composition file and `main.ts` reach the database, the network and unpdf. `apps/collector` and `apps/web` never import each other.
- There is no current `packages/ui` workspace package. A reserved rule rejects server imports from that future client package shape, and synthetic boundary tests exercise it.
- Server modules and feature `.server.ts` files cannot import client pages or shared UI modules; feature use cases and adapters are classified separately.
- Nothing under `apps/web/src/server/modules/` imports anything under `apps/web/src/pages/`, feature roots included (`server-module-cannot-import-pages`). Other server code, such as the composition file, may import a feature's framework-free root.
- `packages/shared/src` cannot depend on `apps/web`, application packages, or the framework, database, validation, and runtime dependencies listed in `.dependency-cruiser.cjs`; the rule also reserves the absent `ui` package path. Keep this code runtime-independent.
- Client shared modules cannot import page modules; server-shared modules cannot import domain modules.
- Circular dependencies and unresolved imports fail. The runtime-resolved `cloudflare:workers` import is the explicit unresolved-import exception.
- These rules also apply to `import type` dependencies. Only the circular-dependency rule ignores cycles made entirely of type-only imports, because TanStack Router's generated `apps/web/src/routeTree.gen.ts` imports the router type from `router.tsx`.

`bun run lint:boundaries` scans the application source/tests, `packages/db/src`, Alchemy declarations/tests under `packages/infra` (including `packages/infra/src`), and `packages/shared/src`. `.alchemy` generated cache/state is excluded. `bun run test:boundaries` proves allowed route-to-server, own-module test, use-case helper, same-feature type-only use-case, and cross-feature framework-free root imports, and rejects representative private imports, same-feature value use-case imports, helper imports of adapters or `packages/db`, workspace package imports from client code, cross-application shared dependencies, cycles, and unresolved imports. It also creates a temporary `packages/ui` client file to prove that the reserved UI boundary rejects server imports; the package is absent from the actual workspace. These checks enforce dependency shape, not runtime behavior or provider configuration.

There is no separate `src/rpc` layer.

## Test discovery

Vitest discovers colocated tests under `apps/web/src/**/*.{spec,test}.{ts,tsx}`, the collector's under `apps/collector/{src,tests}/**/*.{spec,test}.ts`, and `packages/*/src/**/*.{spec,test}.{ts,tsx}`. It also discovers the tests of a package's import scripts under `packages/*/scripts/**/*.{spec,test}.ts` (`packages/shared/scripts/` holds the CAOP import). It also discovers integration tests under `apps/web/tests/{acceptance,typical}/integration/` and the system tests under `tests/system/` at the repository root (`tsconfig.acceptance.json` type-checks `tests/system/**/*.feature.test.ts` too). Playwright-BDD discovers root contracts under `features/`, with bindings under `apps/web/tests/acceptance/e2e/` (`discovery.steps.ts` binds the browser scenarios of `features/discovery/lotes-within-the-radius.feature`); it skips the scenarios tagged `@backend`, which Vitest binds (`features/recolha/` in `apps/collector/tests/`). Browser fixtures use the compiled Worker and disposable database/proxy pair. See [Testing](../../TESTING.md) for commands and current evidence limits.
