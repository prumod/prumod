# Coding standards

## Sources of truth

Formatting, linting, and compiler rules live in the native tool configuration and root `package.json`; use the existing checks instead of maintaining a second style guide. Custom lint rules are vendored in `tools/oxlint/anti-slop/` as repository-owned code; record their upstream source and local deviations in its `UPSTREAM.md`. `bun run lint` runs them; fix findings instead of suppressing them, and justify each type assertion with a `// SAFETY:` comment. Follow [Architecture](ARCHITECTURE.md) for system boundaries and [Testing](TESTING.md) for test contracts.

## Code and contracts

- Use names that expose intent. For domain vocabulary and architectural decisions, follow [Domain docs](docs/agents/domain.md).
- Match types to the runtime values and states the code supports. Validate external input at the boundary where it enters the application.
- Make failure behavior explicit; preserve useful error context rather than silently treating a failure as success.
- Keep changes scoped to the requested behavior. Add dependencies or abstractions for a concrete need, not a hypothetical one. For data-structure design, follow [Data structures](docs/agents/data-structures.md).
- When replacing a code path or interface, remove the obsolete implementation rather than retaining compatibility layers.

## Classes, pattern names and file names

The code uses plain object-oriented forms and only the pattern names a junior developer understands. Base: [Which tactical patterns and control styles does the design use?](https://github.com/prumod/prumod/issues/203#issuecomment-6719884889).

- **Class or function.** Use a class when several functions belong together, or when a value and a function that uses it belong together. Data with no behaviour is a TypeScript `type`. Otherwise, use a plain function.
- **Domain word or pattern word.** A type that _is_ a domain concept (an entity, a value object or an exception) takes the domain word alone: `Teacher`, `Money`. A type that _works on_ or _represents_ a concept takes its pattern word: `DrizzleTeacherRepository`, `ListLotesUseCase`, `CandidateLoteReadModel`. The name shows the role before the file is opened. Whether the domain word is the right one (`Teacher` or `Person`) is a judgment for code review; no rule checks it.
- **Pattern names in use:** Entity, Value Object, Exception, Repository, Use Case (one thing a person or the assistant does; the view actions are one, `ChangeViewUseCase`), Service (a rule that spans several entities), Filter, Watched list, and adapters: Source, Client or Runtime (`QueryClient` from a library is not one).
- **Data shapes** name their role:
  - **DTO** (data transfer object): data that crosses a boundary. `*InputDto` is what enters a use case, usually inferred from Zod. `*OutputDto` is what a controller sends to the browser. A DTO may be declared next to the use case or the controller.
  - **View model:** the data a component renders: a `type` plus a `const` of the same name with `fromDomain` or `fromDto` to build it. A page owns its view models.
  - **Read model:** what a repository returns for reading when the result is not an entity, such as `CandidateLoteReadModel`.
  - **Result** names only the ok/err type from `@prumod/shared/model`.
  - **Mapper:** a plain function that transforms one shape of data into another: a row into a domain value, or a domain result into the text the assistant reads.
  - **No Presenter.** UI shapes are view models and text is a mapper. The name stays free for a frontend coordinator, if one ever exists.
- **Controller:** the `*.controller.ts` file that defines one use case's RPC entry (`createServerFn`). It parses the input, builds the context, calls the use case and maps the result to the response.
- **Watched list:** a `WatchedList<T>` from `@prumod/shared/model` holds an entity's collection as stored and what changed in it since (`getNewItems`, `getUpdatedItems`, `getRemovedItems`), so the repository's `save` writes only that. It never changes: `with` returns the list with other items and the same baseline, `committed` the list whose baseline is its items. The entity changes it only through its own methods (`Concurso.anuncios` and `Concurso.lotes`).
- **Spy:** a double that stores state in place of an external store and records its calls. A double that only supplies input (`FixedClock`, `FixtureAnuncioSource`, `ScriptedAssistantRuntime`) is not a spy.
- **Unit of work:** the object that collects a request's writes and commits them together, such as the collector's `WriteBatch` and `WriteBatches`.
- **Composition root:** the one file per app that builds the objects with `new` and returns the use cases: `apps/web/src/compositionRoot.server.ts` and `apps/collector/src/compositionRoot.ts`. Its factories, such as `createServices`, are documented functions without a suffix.
- **Errors and exceptions.** An exception is an expected failure in code we own, such as an invalid input or a refused action. Return it in a `Result` from `@prumod/shared/model`; never throw it. An error is an unexpected failure outside our hands (an external system, configuration) or a broken invariant. Throw it. Each exception is its own class made with `Exception(tag)`. An exception that only one object uses is defined in that object's file (`InvalidSearchRadius` in `SearchRadius.value.ts`). An exception that two or more objects use gets its own file, `modules/<module>/domain/exceptions/<name>.exception.ts`.
- **A refusal sets its status and returns its typed body (#342).** A refusal the page branches on (`outcome`, `kind`) calls `setResponseStatus(<name>StatusOf(exception))` and returns the typed body, so the query or mutation resolves and does not retry. A refusal the page handles as a failure throws a `Response` with `{ error }`. Statuses come only from `HttpStatus` in `shared/api/httpStatus.ts`, never a bare number. A thrown `Response` from a query makes TanStack Query retry it three times before it errors.
- **Pattern names not used in code:** Aggregate (say «`Concurso` owns its lotes»), Policy, Specification and Criterion (use a `Filter` or an entity method), Query object (use a repository method), Bounded Context, Anti-Corruption Layer and Domain Event.
- **File names.** A file's suffix names the pattern its main export plays; a plain function or type has no suffix. An abstraction's file starts in lower case: `interface ConcursoRepository` in `concurso.repository.ts`. A concretion's file is named after its main export: `class Concurso extends Entity` in `Concurso.entity.ts`, `SearchRadius.value.ts` for the `SearchRadius` value. A use case keeps the name of its folder: `class ListLotesUseCase` in `useCases/listLotes/listLotes.useCase.ts`, next to `listLotes.controller.ts`.
- **Server-only files.** `.server` marks backend code. The Start compiler denies client imports of `**/*.server.*`, and the boundary rules rely on it, so `DrizzleCompanyRepository.server.ts` keeps it. The collector has no client bundle and drops it.
- **An abstraction sits as close as possible to its implementations.** In every module (`apps/web/src/shared/modules/<m>/`, `apps/web/src/pages/<page>/modules/<m>/`, `apps/collector/src/modules/<m>/`), `repos/<name>/` holds a repository's interface (`<name>.repository.ts`), its Drizzle and in-memory adapters and the shared contract test; for example, `shared/modules/company/repos/company/`. A repository converts between domain entities and database rows with local functions, such as `toAccess` and `toRow` in `DrizzleAccessRepository.server.ts`. Add an ORM-specific mapper (`Drizzle<Name>Mapper.server.ts`, next to the repository) only when two or more files use the same row↔domain transformation. `infra/incoming/<transport>/` holds infra that receives data, such as the HTTP request context in `access/infra/incoming/http/`. `infra/outgoing/<name>/` holds infra that talks to databases and outside services, such as the Drizzle tables in `infra/outgoing/drizzle/*Table.server.ts` (`*Table.ts` in the collector) and the collector's `infra/outgoing/anuncioSource/`. One abstraction stays elsewhere: the collector's `WriteBatch` and `WriteBatches` stay in `domain/writeBatch.unitOfWork.ts`, because the repository interfaces reference them. A module lives in the page that uses it and moves to `apps/web/src/shared/modules/` when a second page needs it; composition does not count as a use. A page never imports another page's modules, and nothing in `apps/web/src/shared/` imports `apps/web/src/pages/`. The entity a module's repository stores lives in that module's `domain/`, such as `Access` in `shared/modules/access/domain/Access.entity.ts`.
- **`extends` only for `Entity`, `Exception(tag)` and `Spy<T>`**, whose base classes share real behaviour (identity equality; a `_tag` and a message; the record of a double's calls). A double that stores state in place of an external store is `class InMemoryXRepositorySpy extends Spy<XRepository> implements XRepository`, and each method of it calls `this.record(name, ...arguments)` first. Repositories, filters and adapters `implement` an interface. Use cases and services have no base class.
- **Value objects** are a `Value<Key, T, Fields>` type with a `const` object of the same name: `make` (built with `Value.make<V>()(construct)`, whose construct returns `ok({ value, …fields })` or `err(new SomeException(…))`), and any functions that read the value, such as `Alvara.categorias(alvara)`. `X.make(input)` throws a `ValueError` and is for input known to be valid, such as a row read from the database; `X.make.result(input)` returns the `Result` for input from outside. Read the value as `.value`; compare with `.equal` (objects) or `===` (primitives).

### Naming rule index

Each rule below enforces a decision in [#339](https://github.com/prumod/prumod/issues/339); the rule's lint message names it.

Scope notes:

- Decision 12's file check covers only patterns whose files declare a class or interface. `*.controller.ts` and `*.mapper.ts` files export functions, and `writeBatch.unitOfWork.ts` keeps `WriteBatch` and `WriteBatches`.
- Decision 10 also allows these non-pattern suffixes: `.config`, `.d`, `.gen` and `.run` (names that tools require), `.spec`, `.test`, `.contract`, `.steps`, `.learning`, `.feature`, and `.server`.

Rules:

- `pattern-naming/dto-view-model-data-only`: decision 1
- `pattern-naming/no-row-or-result-type-suffix`: decisions 1 and 7
- `apps/web/tests/typical/repositoryReturnTypes.test.ts`: decision 7
- `pattern-naming/controller-server-fn`: decision 3
- `pattern-naming/no-presenter`: decision 2
- `pattern-naming/in-memory-spy`: decision 4
- `pattern-naming/composition-root-only`: decision 5
- `pattern-naming/unit-of-work-file`: decision 6
- `apps/web/tests/typical/useCaseReturnTypes.test.ts` and `apps/collector/tests/typical/useCaseReturnTypes.test.ts`: decision 8
- `.dependency-cruiser.cjs` rules `view-models-only-under-pages`, `view-models-only-under-pages-orphan` and `shared-cannot-import-view-models`: decision 9
- `pattern-naming/known-file-suffix`: decision 10
- `pattern-naming/no-event-file`: decision 11
- `pattern-naming/domain-and-pattern-type-names`: decision 12
- `pattern-naming/no-unused-pattern-type-suffix`: decision 12

## Module shape and dependencies

Base: [What properties should the code have, and not have?](https://github.com/prumod/prumod/issues/206).

- **Deep modules.** A module has one small entry point with the behaviour behind it. For example, `ListLotesUseCase.execute(context, search)` applies the filters, distance, estado, sort and grouping; its internal classes are not exported.
- **A seam only where two adapters exist.** Declare an `interface` with swappable adapters only where two adapters really exist, such as a Drizzle and an in-memory repository, a real and a fake clock, or a real and a fake model. Elsewhere, use the class directly, and extract the interface when the second adapter arrives.
- **Constructor injection, wired by hand.** A class receives its dependencies through its constructor. One composition file per app builds the objects with plain `new`; there is no DI container. Only the composition file branches on environment or configuration: it takes a Zod-parsed, typed `env`, handles a choice with several values as a union in an exhaustive `switch`, and picks the adapters. Classes never read `process.env` or bindings. The web app composes inside the request handler with that request's `env`; an app with a single process composes once at start.
- **Who changes what.** An entity changes only through its own methods, and its repository saves it. A value object never changes. View state and the selection return a new value on each change.
- **Use case shape.** A use case class takes its dependencies in its constructor and has one `execute(context, input)` method, the same shape for every action. The context holds the company, the actor and the current time; a view action's context also holds the current view, and the action returns `Promise<Result<{ view, step }, Exceptions>>`. Every use case's `execute` returns `Promise<Result<T, Exceptions>>`, and each refusal is an `Exception(tag)` that its controller or the action catalogue matches with `exception.match`. The view actions share one use case, `ChangeViewUseCase`, whose input is `{ name, input }` and whose body is one exhaustive `switch`. No input carries the company. The input is the action's Zod input, nothing more; for `ChangeViewUseCase`, that input tagged with its action name. Base: [What is the program design inside each Now module?](https://github.com/prumod/prumod/issues/235#issuecomment-6726996956).
- **One write per request.** Repositories queue their writes on the request's `WriteBatch`, and the request commits it once, as one database batch. A read in the same request does not see the queued writes, so code uses what a use case returns, not a read back.
- **Imports between modules.** A use case or domain file imports another module only through that module's public, framework-free root file, or through `src/shared/actions`. It never imports another module's infra. Inside a module, a use case may import the `useCases/` root helpers and receive another use case of the same module through its constructor, with an `import type`. `lint:boundaries` enforces these rules ([Project structure](docs/reference/project-structure.md#currently-enforced-module-privacy-and-dependency-boundaries)).
- **What tests reach.** High-value tests reach only a module's interface (its entry point and the adapters at its seams), with real collaborators and no mocks. A typical test may import a private file of its own module, colocated with it, only to check a technical detail faster or more precisely. See [Testing](TESTING.md).

## Styling

Production starts from `apps/web/references/initial-visual/` and changes its look where the PRD or the technical design needs it ([evolution method](docs/product/system/prototype.md#produção--parte-do-initial-visual)), with Tailwind v4 utilities over initial-visual's tokens. Base: [How does production replicate the final visual's look?](https://github.com/prumod/prumod/issues/202#issuecomment-6725983558).

- **One stylesheet.** `apps/web/src/style.css` holds the Tailwind imports, the Fontsource imports, initial-visual's colour tokens (CSS custom properties, unchanged), the `@theme` block and the base rules. Do not add other `.css` files. One package stylesheet is imported elsewhere: `apps/web/src/routes/__root.tsx` imports `@ui-sdk/core/web.css`, ui-sdk's default look for its own components. It stays although no ui-sdk component is rendered yet.
- **Tailwind imports the theme and utilities, not the package.** `style.css` imports `tailwindcss/theme.css` and `tailwindcss/utilities.css`, each in its own layer. It does not import `tailwindcss`, because that also brings Tailwind's preflight reset, which would change unstyled elements the design does not ask to change, such as the legal pages' `h2` headings.
- **Layers and base rules.** `style.css` declares `@layer theme, base, utilities` at its top, so the base rules in `@layer base` lose to any Tailwind utility. Components use utilities rather than classes of their own, so the stylesheet has no class selectors.
- **Colours and font sizes come only from the theme:** `bg-panel`, `text-muted`, `border-line`, `text-amber`. Tailwind's default palette is removed. When initial-visual uses a font size the theme lacks, add it to `@theme` instead of writing `text-[11.5px]`. Other one-off geometry may use a bracket value, such as `pl-[34px]`.
- **No `dark:` classes.** The tokens switch with the theme (see the next two bullets), so class names stay the same in both themes.
- **Theme on `<html>`.** `@ui-sdk/core` sets `data-color-scheme` on `<html>` to `light`, `dark` or `system`. The colour tokens switch on it in `apps/web/src/style.css`. `system`, the default, means the browser's preference applies. The choice is stored in `localStorage` under the key `cairn-theme`; a missing, invalid or blocked value means `system`. `apps/web/src/shared/theme/theme.tsx` is the module's public entry: it holds the `colorScheme` preference, `themeInitScript` and `ThemeToggle`. Other code uses that entry rather than reading `localStorage` or `data-color-scheme` directly.
- **Set before first paint.** `apps/web/src/routes/__root.tsx` renders `themeInitScript`, which `preferencesScript` builds from `colorScheme`, as an inline `<script>` that is the first child of `<head>`, before `HeadContent`, so `data-color-scheme` is set before the page paints. `<Preferences>` wraps the body and keeps the attribute current when the visitor chooses. `ThemeToggle` renders both icons and `style.css` shows the right one from `data-color-scheme`, so the icon is correct before scripts run. Its label reads the preference through `usePreference`, which renders the server's initial state before hydration, so server and client markup match. Choosing the theme the system already prefers stores `system`, so the page follows the system again. The `<meta name="color-scheme" content="light dark">` tag and `:root { color-scheme: light dark }` keep a dark system dark before the stylesheet applies.
- **No `@apply` and no class-merging library.** Write a conditional class as a template string, and a set of variants as a plain object: `const dueTone = { soon: "text-amber font-semibold", past: "italic" }`. When the same class list repeats in three places, extract a React component.
- **Fonts** are Inter and IBM Plex Mono, self-hosted with Fontsource and declared only as the theme's `--font-sans` and `--font-mono`. `style.css` imports `@fontsource/inter` at weights 400, 500, 600 and 700, and `@fontsource/ibm-plex-mono` at 400, 500 and 600, so Vite bundles the files. The page makes no request to a font service.

## Comments

A comment records what the code cannot express; delete any comment a reader could write from the code next to it. Follow [Code comments](docs/reference/code-comments.md) for interface, data-structure, implementation, and cross-module comments, and for writing interface comments before the implementation.

## Documentation

Follow [Documentation maintenance](docs/agents/documentation.md) when a change affects a documented contract. Keep these standards current when an agreed coding convention changes.
