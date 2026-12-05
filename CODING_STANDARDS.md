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
- **Pattern names in use:** Entity, Value Object, Exception, Repository, Use Case (one thing a person or the assistant does; the view actions are one, `ChangeViewUseCase`), Service (a rule that spans several entities), Filter, and Source or Client (adapters). A Presenter is a plain function, not a class, that writes the text for a result; its file is `<name>.presenter.ts`.
- **Errors and exceptions.** An exception is an expected failure in code we own, such as an invalid input or a refused action. Return it in a `Result` from `@prumod/shared/model`; never throw it. An error is an unexpected failure outside our hands (an external system, configuration) or a broken invariant. Throw it. Each exception is its own class made with `Exception(tag)` in `<name>.exception.ts`, and its name does not end in `Error`.
- **Pattern names not used in code:** Aggregate (say «`Concurso` owns its lotes»), Policy, Specification and Criterion (use a `Filter` or an entity method), Read Model and Query object (use a repository method), Bounded Context, Anti-Corruption Layer and Domain Event.
- **The pattern appears in the declaration and in the file name:** `class Concurso extends Entity` in `concurso.entity.ts`; `type SearchRadius = Value<"SearchRadius", number>` with `export const SearchRadius = { make, default }` in `searchRadius.valueObject.ts`; `class InvalidSearchRadius extends Exception("InvalidSearchRadius")<…>` in `invalidSearchRadius.exception.ts`; `interface ConcursoRepository` in `concurso.repository.ts`, implemented by `DrizzleConcursoRepository` in `concurso.repository.server.ts` and `InMemoryConcursoRepository` in `concurso.repository.fake.ts`; `class SetLoteCategoriaUseCase` in `setLoteCategoria.useCase.ts`; `class DistanceFilter implements LoteFilter` in `distance.filter.ts`.
- **`extends` only for `Entity` and `Exception(tag)`**, whose base classes share real behaviour (identity equality; a `_tag` and a message). Repositories, filters and adapters `implement` an interface. Use cases and services have no base class.
- **Value objects** are a `Value<Key, T, Fields>` type with a `const` object of the same name: `make` (built with `Value.make<V>()(construct)`, whose construct returns `ok({ value, …fields })` or `err(new SomeException(…))`), and any functions that read the value, such as `Alvara.categorias(alvara)`. `X.make(input)` throws a `ValueError` and is for input known to be valid, such as a row read from the database; `X.make.result(input)` returns the `Result` for input from outside. Read the value as `.value`; compare with `.equal` (objects) or `===` (primitives).

## Module shape and dependencies

Base: [What properties should the code have, and not have?](https://github.com/prumod/prumod/issues/206).

- **Deep modules.** A module has one small entry point with the behaviour behind it. For example, `ListLotesUseCase.execute(context, search)` applies the filters, distance, estado, sort and grouping; its internal classes are not exported.
- **A seam only where two adapters exist.** Declare an `interface` with swappable adapters only where two adapters really exist, such as a Drizzle and an in-memory repository, a real and a fake clock, or a real and a fake model. Elsewhere, use the class directly, and extract the interface when the second adapter arrives.
- **Constructor injection, wired by hand.** A class receives its dependencies through its constructor. One composition file per app builds the objects with plain `new`; there is no DI container. Only the composition file branches on environment or configuration: it takes a Zod-parsed, typed `env`, handles a choice with several values as a union in an exhaustive `switch`, and picks the adapters. Classes never read `process.env` or bindings. The web app composes inside the request handler with that request's `env`; an app with a single process composes once at start.
- **Who changes what.** An entity changes only through its own methods, and its repository saves it. A value object never changes. View state and the selection return a new value on each change.
- **Use case shape.** A use case class takes its dependencies in its constructor and has one `execute(context, input)` method, the same shape for every action. The context holds the company, the actor and the current time; a view action's context also holds the current view, and the action returns `{ view, step }`. The view actions share one use case, `ChangeViewUseCase`, whose input is `{ name, input }` and whose body is one exhaustive `switch`. No input carries the company. The input is the action's Zod input, nothing more; for `ChangeViewUseCase`, that input tagged with its action name. Base: [What is the program design inside each Now module?](https://github.com/prumod/prumod/issues/235#issuecomment-6726996956).
- **One write per request.** Repositories queue their writes on the request's `WriteBatch`, and the request commits it once, as one database batch. A read in the same request does not see the queued writes, so code uses what a use case returns, not a read back.
- **Imports between modules.** A use case or domain file imports another module only through that module's public, framework-free root file, or through `src/shared/actions`. It never imports another module's infra. Planned, not yet enforced (the exact rule is in [Project structure](docs/reference/project-structure.md#apps-packages-and-infra)): inside a feature, a use case may import the `useCases/` root helpers and receive another use case of the same feature through its constructor, with an `import type`. Until the first slice that needs it changes the dependency rules, `lint:boundaries` rejects both.
- **What tests reach.** High-value tests reach only a module's interface (its entry point and the adapters at its seams), with real collaborators and no mocks. A typical test may import a private file of its own module, colocated with it, only to check a technical detail faster or more precisely. See [Testing](TESTING.md).

## Styling

Production starts from `apps/web/references/initial-visual/` and changes its look where the PRD or the technical design needs it ([evolution method](docs/product/system/prototype.md#produção--parte-do-initial-visual)), with Tailwind v4 utilities over initial-visual's tokens. Base: [How does production replicate the final visual's look?](https://github.com/prumod/prumod/issues/202#issuecomment-6725983558).

- **One stylesheet.** `apps/web/src/style.css` holds the Tailwind imports, the Fontsource imports, initial-visual's colour tokens (CSS custom properties, unchanged), the `@theme` block and the base rules. Do not add other `.css` files. One package stylesheet is imported elsewhere: `apps/web/src/routes/__root.tsx` imports `@ui-sdk/core/web.css`, ui-sdk's default look for its own components. It stays although no ui-sdk component is rendered yet.
- **Tailwind imports the theme and utilities, not the package.** `style.css` imports `tailwindcss/theme.css` and `tailwindcss/utilities.css`, each in its own layer. It does not import `tailwindcss`, because that also brings Tailwind's preflight reset, which would change unstyled elements the design does not ask to change, such as the legal pages' `h2` headings.
- **Layers and base rules.** `style.css` declares `@layer theme, base, utilities` at its top, so the base rules in `@layer base` lose to any Tailwind utility. Components use utilities rather than classes of their own, so the stylesheet has no class selectors.
- **Colours and font sizes come only from the theme:** `bg-panel`, `text-muted`, `border-line`, `text-amber`. Tailwind's default palette is removed. When initial-visual uses a font size the theme lacks, add it to `@theme` instead of writing `text-[11.5px]`. Other one-off geometry may use a bracket value, such as `pl-[34px]`.
- **No `dark:` classes.** The tokens switch with the theme (see the next two bullets), so class names stay the same in both themes.
- **Theme on `<html>`.** The colour tokens switch on `data-theme` on `<html>`: `light` or `dark` when the visitor has chosen one, and no attribute when the system preference applies. The choice is stored in `localStorage` under the key `cairn-theme`; a missing, invalid or blocked value means the system preference applies. `apps/web/src/shared/theme/theme.tsx` is the module's public entry, holding the key, the read, apply and store functions, `themeInitScript` and `ThemeToggle`. Other code uses that entry rather than reading `localStorage` or `data-theme` directly.
- **Set before first paint.** `apps/web/src/routes/__root.tsx` renders `themeInitScript` as an inline `<script>` that is the first child of `<head>`, before `HeadContent`, so `data-theme` is set before the page paints. The script is built from the same storage key. `ThemeToggle` starts from the light state and reads the current theme after mount, so server and client markup match.
- **No `@apply` and no class-merging library.** Write a conditional class as a template string, and a set of variants as a plain object: `const dueTone = { soon: "text-amber font-semibold", past: "italic" }`. When the same class list repeats in three places, extract a React component.
- **Fonts** are Inter and IBM Plex Mono, self-hosted with Fontsource and declared only as the theme's `--font-sans` and `--font-mono`. `style.css` imports `@fontsource/inter` at weights 400, 500, 600 and 700, and `@fontsource/ibm-plex-mono` at 400, 500 and 600, so Vite bundles the files. The page makes no request to a font service.

## Comments

A comment records what the code cannot express; delete any comment a reader could write from the code next to it. Follow [Code comments](docs/reference/code-comments.md) for interface, data-structure, implementation, and cross-module comments, and for writing interface comments before the implementation.

## Documentation

Follow [Documentation maintenance](docs/agents/documentation.md) when a change affects a documented contract. Keep these standards current when an agreed coding convention changes.
