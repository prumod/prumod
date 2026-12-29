# Web shared modules: decisions recorded in code

## Status

Accepted

## Context

These decisions were written as code comments until comments were banned ([ADR 0012](0012-no-code-comments.md)). Each entry keeps the reason a reader cannot get from the code, and names where it applies. Paths are under `apps/web/src/shared/` unless they start at the repository root. «PRD» is [PRD #104](https://github.com/prumod/prumod/issues/104), and «design» names a section of the discovery design.

## Decisions

### Account and theme

#### The auth client calls its own origin

The auth client has no base URL, so it calls the page's origin. The server's allowlist in `apps/web/src/routes/api/auth/$.ts` limits what it can reach.

Applies to: `account/accessAuthClient.ts` (`authClient`)

#### Sign-out clears the query cache and reloads the page

The next person to sign in on the same tab must not see what the last person's queries held, so sign-out clears the whole query cache. It then does a full page load, which puts every page, the sign-in gate included, back in its signed-out state.

Applies to: `account/accountMenu.tsx` (`AccountMenu`)

#### Editing stays off until the server says the stage is writable

The stage options are undefined until the server answers, and only an explicit `readOnly: false` enables editing. The demo stage can still answer questions with its local assistant without enabling server writes. Pages pass `getSignInOptions` in, because shared code cannot import the access module.

Applies to: `account/stageOptions.ts` (`useStageOptions`)

#### The theme script runs before first paint

`themeInitScript` runs inline in `<head>`, before first paint, and sets `data-color-scheme` on `<html>` from the saved choice, so the page never flashes the wrong theme. Until hydration, the toggle's label and `aria-pressed` use the server's state; its icon comes from CSS. Choosing the theme the system already prefers goes back to following the system.

Applies to: `theme/theme.tsx` (`themeInitScript`, `ThemeToggle`)

### Actions

#### One action catalogue serves the pages and the assistant

Pages and the assistant's guarded tools call the same `ActionCatalogue` entries (design «Action catalogue», growth guardrail 4), so the person and the assistant can do the same things by the same rules. No action input carries the company: it comes from the `ActionContext`, so a caller can never name another company.

Applies to: `actions/actions.ts` (`ActionCatalogue`, `ActionContext`), `modules/discovery/useCases/setLoteCategoria/setLoteCategoria.schema.ts` (`setLoteCategoriaInputSchema`)

#### A confirmed data action records its step before it writes

A data action can be split in two with `prepare`: the step an applied change gives, planned against the data as it is now, and the write that applies it. A confirmation records the planned step before it runs the write, so a failure between the write and its record never hides a change. `preview` gives the same step as `awaitingConfirmation`, or the refusal `execute` would give, with nothing written; the assistant's «Confirmar» mode shows it before the person decides.

Applies to: `actions/actions.ts` (`PreparedChange`, `ActionEntry.prepare`, `ActionEntry.preview`), `modules/company/useCases/updateCompanyProfile/updateCompanyProfile.useCase.ts` (`UpdateCompanyProfileUseCase`), `modules/discovery/useCases/setLoteCategoria/setLoteCategoria.useCase.ts` (`SetLoteCategoriaUseCase`)

#### Two refusal reasons tell a failed write from an unsure one

`writeFailed` means a confirmed change's write failed and nothing changed. `changedMeanwhile` means the write may not have finished and the data has changed since, so the outcome cannot be told.

Applies to: `actions/actions.ts` (`RefusalReason`)

#### An action declares its database queries for the assistant's subrequest budget

`ActionEntry.queries` gives the most database queries one call makes with its input, and the assistant's guard counts 2 for an entry without it. The counts follow the reads: a `setFilters` call that names entidades reads the entidades on offer first, one listing more. `findConcurso` and `findConcursoSummaries` each use one `db.batch`, so a concurso, or any number of summaries, costs one subrequest.

Applies to: `actions/actions.ts` (`ActionEntry.queries`), `modules/discovery/discovery.ts` (`discoveryActions`), `modules/discovery/repos/lote/DrizzleLoteRepository.server.ts` (`findConcurso`, `findConcursoSummaries`), `apps/web/src/pages/discovery/modules/assistant/useCases/guardedTools.ts` (`QUERIES_PER_TOOL_CALL`)

### Analytics and HTTP

#### Analytics and error reporting never throw into the app

Every analytics and error-reporting call swallows its own errors. Error reporting must not create another application error, and analytics must not interrupt sign-in, sign-out or the person's action.

Applies to: `analytics/analytics.ts`

#### An unexpected failure leaves one line and never reaches the browser raw

Without `start.ts`, Start logs nothing when a server function throws and sends the raw error to the browser, and a failed query's message holds its SQL and parameters. Start also protects server functions from cross-site requests by itself only while the app has no start instance, so `start.ts` registers that protection. `RequestFailed` has an HTTP status because Start prints an uncaught error that has none, message included. A validator's refusal reaches the app as a plain `Error` whose message is the JSON of the schema's issues, so only its text tells it apart. `Log` does not redact: an error reaches it only through `describeError`. A SQLSTATE always holds a digit, which tells it from a system code such as `EPIPE`.

Better Auth prints raw errors by default, and what follows a colon, a quote or a bracket in its messages is a value, such as a session token, so only the fixed start is kept. Some of its calls pass the error itself as the message. A line without an error is a refusal that a caller can cause at will, so it is a warning.

Applies to: `apps/web/src/start.ts`, `observability/observability.ts` (`RequestFailed`, `isInputRefusal`, `failureFields`, `requestLog`), `packages/shared/src/log/log.ts` (`Log`, `describeError`, `sqlStateOf`), `packages/auth/src/authLog.ts` (`authLogging`), `apps/web/tests/typical/integration/failureLog.test.ts`

#### Controllers name HTTP statuses from one list

A controller names a status by its entry in `HttpStatus`, never by its number ([#342](https://github.com/prumod/prumod/issues/342)), and only the statuses the app uses are listed. `ClientClosedRequest` (499) is not standard: it is the status Cloudflare and nginx log when the client closed the request.

Applies to: `api/httpStatus.ts` (`HttpStatus`)

#### A refusal answers with its status and a typed body

A server function that refuses sets its HTTP status and still returns its typed body. The page branches on `outcome`, so its query resolves with the refusal instead of failing and retrying, and the page shows the refusal's message.

Applies to: `modules/company/useCases/updateCompanyProfile/updateCompanyProfile.controller.ts`, `modules/discovery/useCases/getComparison/getComparison.controller.ts` (`getComparison`), `modules/discovery/useCases/getConcurso/getConcurso.controller.ts` (`getConcurso`), `modules/discovery/useCases/setLoteCategoria/setLoteCategoria.controller.ts` (`setLoteCategoria`)

### Access module

#### `approvedContext` is the one gate that keeps a read-only stage read-only

`approvedContext` checks, in order: the origin of a write (403), a write on a read-only stage (403, `StageReadOnly`), the session (401), then approval (403). Every server function that writes passes `write: true`, so testing and demo refuse every write whoever asks, and the read-only stage test posts every write server function of the build and expects this refusal. `getSignInOptions` tells the pages `readOnly`, so they hide what writes. `approvedContext` reads the session with its user, and only then the access row with the company and its alvará, one query each, so a revocation committed before the second query refuses the request. It only reads; `GetMyAccess` is the one place that creates rows.

Applies to: `modules/access/infra/incoming/http/context.server.ts` (`approvedContext`, `StageReadOnly`), `modules/access/useCases/getSignInOptions/getSignInOptions.controller.ts` (`SignInOptionsOutputDto`)

#### `signedInContext` does not check approval

`signedInContext` checks the origin of a write (403) and the session (401), but not approval, because its caller may be pending or revoked. The server function that finds or creates the caller's access row uses it.

Applies to: `modules/access/infra/incoming/http/context.server.ts` (`signedInContext`)

#### The context carries the session id for the assistant origin

The context carries the id of the session that signed the request in, because the assistant origin judges the session by it.

Applies to: `modules/access/infra/incoming/http/context.server.ts` (`sessionId`)

#### The sign-in options are public

`getSignInOptions` needs no session, because the sign-in page reads it before anyone has one. It offers Google when its client is set, the guests the stage lets in, and whether the stage is read-only.

Applies to: `modules/access/useCases/getSignInOptions/getSignInOptions.controller.ts` (`getSignInOptions`)

#### Guests sign in only where the stage lets them

Local development offers both guests, so a developer can try either access level without Google. A read-only stage offers only `user`, the approved person who only reads (`guestRolesOf` in `apps/web/src/config.server.ts`). A guest the stage does not let in gets 404, as if the function did not exist. The guest administrator takes the administrator role over, and the previous administrator keeps their status as an ordinary person.

Applies to: `modules/access/useCases/signInAsGuest/signInAsGuest.controller.ts` (`signInAsGuest`), `modules/access/useCases/signInAsGuest/signInAsGuest.useCase.ts` (`SignInAsGuestUseCase`), `modules/access/useCases/getSignInOptions/getSignInOptions.controller.ts` (`guestRoles`)

#### Guest administrator grants take turns

`grantGuestAccess` demotes the previous administrator and writes the guest's access in one transaction, so the handover happens whole or not at all, and an existing row keeps its company. Concurrent grants take turns behind an advisory lock, so the last guest administrator holds the role. A row lock is not enough: a waiting demotion would not see the administrator the first grant just made. The neon-http driver has no interactive transactions, but Neon runs a batch as one. Postgres alone decides this interleaving, so its test covers only the Drizzle adapter; it holds the current administrator's row to make both grants start before either commits.

Applies to: `modules/access/repos/access/DrizzleAccessRepository.server.ts`, `modules/access/repos/access/DrizzleAccessRepository.grant.test.ts`, `modules/access/repos/access/access.repository.ts`, `modules/access/useCases/signInAsGuest/signInAsGuest.useCase.ts` (`SignInAsGuestUseCase`)

#### A change of access is a compare-and-swap

The repository changes a person's status only when the row still has the status the caller read, and a lost swap answers 409. The use case reads again once after losing, because the other change may already have reached the same goal.

Applies to: `modules/access/repos/access/access.repository.ts`, `modules/access/useCases/changeAccess/changeAccess.useCase.ts`, `modules/access/infra/incoming/http/refusalStatus.ts`

#### Request limits slow abuse down and are not a quota

Limits with different names never share a counter. The identity is the client's IP address unless the limit gives one: `CF-Connecting-IP` is the only trusted source, because Cloudflare sets it, and requests without it share one counter. Cloudflare counts per location and approximately, and does not say when the caller may try again, so a refusal names the whole window. See [Request rate limits](../reference/rate-limits.md) and [Rate limits use Cloudflare's binding](../decisions/2026-12-22-rate-limits-in-cloudflare.md). The unit test's limiter counts exactly, as the binding does within one location.

Applies to: `api/rateLimit.server.ts` (`enforceRateLimit`, `RequestLimit`, `clientIpOf`), `api/rateLimit.server.test.ts`

#### The first access row decides the bootstrap administrator

`GetMyAccess` finds the caller's access row or creates it once. The first verified e-mail equal to the bootstrap address becomes the administrator, and only while no administrator exists. On a read-only stage it only reads: the guest's row comes from the guest sign-in, and a caller without one is shown as pending, with nothing written.

Applies to: `modules/access/useCases/getMyAccess/getMyAccess.useCase.ts` (`GetMyAccessUseCase`)

#### A partial unique index keeps at most one administrator

Every row of the partial index `user_access_one_administrator` has the same key, true, so at most one administrator exists. `insertAccessIfAbsent` inserts nothing when the index refuses the row, and callers read the row back. When a concurrent sign-in took the administrator slot, the caller joins as pending.

Applies to: `modules/access/infra/outgoing/drizzle/accessTable.server.ts` (`user_access_one_administrator`), `modules/access/repos/access/access.repository.ts` (`insertAccessIfAbsent`), `modules/access/useCases/getMyAccess/getMyAccess.useCase.ts` (`GetMyAccessUseCase`)

#### The status check constraint lists the access statuses

The `user_access_status_check` constraint must list the same statuses as `accessStatuses` in `Access.entity.ts`.

Applies to: `modules/access/infra/outgoing/drizzle/accessTable.server.ts` (`user_access_status_check`), `modules/access/domain/Access.entity.ts` (`accessStatuses`)

#### `status` replaces `approved` in two releases

Release A of [#197](https://github.com/prumod/prumod/issues/197) added `status` and `company_id` (expand-then-contract). Until release B, the repository writes `approved` in step with `status`, and `company_id` stays nullable; the company seed fills existing rows. Release B drops `approved` and sets `company_id` NOT NULL.

Applies to: `modules/access/infra/outgoing/drizzle/accessTable.server.ts` (`approved`, `companyId`), `modules/access/repos/access/DrizzleAccessRepository.server.ts`

#### People are listed pending first, then by name

The repository applies the order of `listPeople`, and the in-memory and Drizzle adapters must give the same one.

Applies to: `modules/access/repos/access/InMemoryAccessRepositorySpy.ts` (`listPeople`), `modules/access/useCases/listPeople/listPeople.useCase.ts` (`ListPeopleUseCase`)

### Company module

#### The company is seeded once from the deploy configuration and never changed by a deploy

`seedCompany` creates the installation's company with the default radius and an empty alvará, unless the installation already has one ([ADR 0002](0002-one-company-now-scoped-by-company.md)). It never updates an existing company, so a redeploy with other configuration neither duplicates nor moves it, and no action deletes it. It also gives every access row without a company the installation's company. The application is not ready without a company.

Applies to: `modules/company/infra/outgoing/seed/seedCompany.server.ts` (`seedCompany`), `modules/company/infra/outgoing/drizzle/companyTable.server.ts` (`companyTable`), `modules/company/repos/company/company.repository.ts` (`exists`)

#### The company seed refuses an empty or invalid value

An unset GitHub variable arrives as an empty string, and a number schema reads it as 0, so the company would be seeded at (0, 0). The seed is insert-only, so nobody could repair that. Every value must be non-empty after trimming, and a coordinate must be a finite number in range.

Applies to: `modules/company/infra/outgoing/seed/parseCompanySeed.server.ts` (`parseCompanySeed`), `modules/company/company.seed.test.ts`

#### The company's location is fixed

A profile update changes only the name, morada, radius and alvará. The installation's location is never accepted as input and never changed (PRD story 3).

Applies to: `modules/company/domain/Company.entity.ts` (`updateProfile`), `modules/company/useCases/updateCompanyProfile/updateCompanyProfile.schema.ts` (`updateCompanyProfileInputSchema`), `modules/company/useCases/updateCompanyProfile/updateCompanyProfile.useCase.ts` (`UpdateCompanyProfileUseCase`)

#### A profile save writes only what changed, atomically

`save` writes only the editable fields named in the update's changes, in one atomic write.

Applies to: `modules/company/repos/company/company.repository.ts` (`save`)

#### Coordinates are WGS84 degrees and subcategorias come from Lei 41/2015

The company's latitude and longitude are WGS84 degrees, the same frame as the CAOP points. An alvará subcategoria is an annex I code from Lei 41/2015, which the application validates against the annex I list; the database does not.

Applies to: `modules/company/infra/outgoing/drizzle/companyTable.server.ts` (`companyTable`, `companyAlvaraTable`)

#### A repository pair keeps a contract test

The contract test of a repository runs the same cases on the in-memory and the Drizzle adapter, so both behave the same.

Applies to: `modules/access/repos/access/access.repository.contract.test.ts`, `modules/company/repos/company/company.repository.contract.test.ts`, `modules/discovery/repos/loteCategoria/loteCategoria.repository.contract.test.ts`

### Discovery: radius and distance

#### The radius is the one limit on what the company sees

A lote with a point is inside when its distance, in whole km, does not pass the radius ([#195](https://github.com/prumod/prumod/issues/195)). «Todo o país» is always inside, and «Todo o distrito» is inside when some point of its distrito is. A lote whose place is unknown or several («Vários locais») is never hidden, because the radius cannot judge it. A concelho is inside when any place under it is, as the place tree lists it, so a concelho whose own point is outside can still have a freguesia inside; its map marker then says its point is outside. The distance rule lives once, in `RadiusFilter`, and the listing takes each lote's distance from it.

Applies to: `modules/discovery/domain/RadiusFilter.ts` (`RadiusFilter`, `admitsPlace`), `modules/discovery/domain/listedLote.ts` (`listedLoteOf`), `modules/discovery/domain/loteList.ts` (`PlaceMarker`)

#### Distances use one sphere and round half up

The radius, the distance filter, the places map, the bounding box, the seed and the SQL distance all measure on the same sphere, the mean Earth radius of 6371.0088 km, by the haversine formula. A distance is shown and compared in whole km, rounded half up (30.4 km is 30, 50.5 km is 51). The formula can give 50.49999999999999 for exactly 50.5 km, so rounding first drops the noise below a millimetre.

Applies to: `modules/discovery/domain/Distance.value.ts` (`EARTH_RADIUS_KM`, `Distance`, `rounded`), `modules/discovery/domain/boundingBox.ts`, `modules/discovery/infra/outgoing/seed/discoverySeed.ts`

#### The database narrows loosely and the listing decides

The database narrows only by bounds that can never drop a lote the filters admit ([#195](https://github.com/prumod/prumod/issues/195)): a box around the search area that holds every point within the radius plus 1 km, the publication dates widened by one day, and, when «Prazo terminado» is off, the instant before which a prazo has ended (a concurso with an intenção de cancelamento or no prazo always stays). The repository returns every lote of each concurso that has a lote inside the box or without a point, siblings outside the box included, and may return extra concursos. Near a pole, or when the circle passes over one or crosses the antimeridian, the box takes every longitude rather than split. `RadiusFilter` and the filters then decide every lote that remains.

Applies to: `modules/discovery/domain/boundingBox.ts` (`boundingBoxOf`), `modules/discovery/repos/lote/lote.repository.ts` (`Narrowing`, `findCandidates`), `modules/discovery/useCases/listLotes/listLotes.useCase.ts` (`narrowingOf`)

#### A concurso opens when one of its lotes is inside the radius

The consulta, `getConcurso`, `findConcurso`, the comparison and citations are limited by the radius alone; the listing's filters do not apply (PRD rule 5). A concurso opens when one of its lotes is inside, it shows only the lotes inside, and it stays open when the filters stop listing it. The repository reads the concurso unnarrowed for this. A concurso with every lote outside is refused with the distance of its nearest lote with a point, so the assistant can say how far it is.

Applies to: `modules/discovery/discovery.ts` (`concursoActions`), `modules/discovery/domain/concurso.ts` (`ConcursoOutcome`), `modules/discovery/domain/concurso.readModel.ts` (`ConcursoWithLotesReadModel`), `modules/discovery/domain/exceptions/concursoOutsideRadius.exception.ts`, `modules/discovery/useCases/getConcurso/getConcurso.useCase.ts` (`GetConcursoUseCase`), `modules/discovery/useCases/getComparison/getComparison.useCase.ts` (`ComparisonOutcome`), `modules/discovery/useCases/changeView/changeView.useCase.ts` (`openConcurso`)

#### Outside the radius only a title and a distance leave the module

A refusal says only why, never the concurso's data (design «Action catalogue», radius guard). A concurso found by name with no lote inside carries only its title and the distance of its nearest lote; its id, entidade and valor never leave the module. It is listed even with no distance («Todo o distrito»), so the model can say that it exists and is far. A citation's lote outside the radius gives its id and distance and nothing of its data, and a concurso with no lote inside gives no anúncios.

Applies to: `modules/discovery/domain/concursoCandidates.ts` (`OutsideCandidate`), `modules/discovery/useCases/concursoSummary.mapper.ts` (`presentGetConcurso`), `modules/discovery/useCases/findConcurso/findConcurso.mapper.ts` (`presentCandidates`), `modules/discovery/useCases/findConcurso/findConcurso.useCase.ts` (`FindConcursoUseCase`), `modules/discovery/useCases/getCitableConcurso/getCitableConcurso.useCase.ts` (`OutsideLote`, `CitableConcurso`, `GetCitableConcursoUseCase`)

#### The radius is decided before any company data is read

A public lote carries no company's categoria, so a caller decides the radius before it reads company data. `setLoteCategoria` refuses a lote outside the radius before it reads the company's old categoria, so the `DataChange` never shows an outside lote's categoria (design A31); its test uses a spy on the categoria repository because only the spy shows that it was never read. A title search reads public lotes only, so a lote outside the radius never carries company data.

Applies to: `modules/discovery/repos/lote/lote.repository.ts` (`findLote`, `findByTitleWords`), `modules/discovery/useCases/setLoteCategoria/setLoteCategoria.useCase.ts` (`SetLoteCategoriaUseCase`), `modules/discovery/useCases/setLoteCategoria/setLoteCategoria.useCase.test.ts`

#### `findLotes` marks a lote outside the radius instead of hiding it

`findLotes` finds lotes by id for whatever refers to them, such as a comment. It marks whether the radius admits each lote, so the caller decides what to do with one outside.

Applies to: `modules/discovery/useCases/findLotes/findLotes.useCase.ts` (`FindLotesUseCase`)

### Discovery: view and URL

#### The URL holds the search, memory holds the selection

The URL holds the filters, the sort, the open consulta and the comparison, and carries only what differs from the defaults. The lote and place selections are independent (PRD rule 3), live in memory, and are lost on reload (PRD story 27). Each normaliser puts a choice in one order, each value once, so the same choice always gives the same URL.

Applies to: `modules/discovery/domain/DiscoveryView.value.ts` (`DiscoverySelection`, `DiscoveryView`), `modules/discovery/domain/discoverySearch.ts` (`DiscoverySearch`, `normaliseEstados`, `normaliseEntidadeIds`, `normaliseCategorias`, `normalisePlaceIds`)

#### View transitions follow the PRD rules

- A distance at or above the radius is no filter, because the search never goes past it; an absent distance is the company's radius, and the listing reports the effective distance.
- A change of filters closes the comparison (PRD rule 7); a change of the sort alone keeps it.
- «Limpar filtros» keeps the sort and the open consulta (PRD stories 19, 23).
- Filtering by the chosen places replaces the place filter and empties the place selection (PRD rule 2).
- A comparison puts 2 to 4 lotes side by side (PRD story 23).
- Opening the comparison closes the consulta.
- A concurso the server refuses drops out of the view (design «Stale ids»).
- Each selection changes without touching the other (PRD rule 3). Only listed lotes can be selected, and one unlisted id refuses the whole call (PRD rule 2). The selection is pruned to listed lotes, and to places the tree still has (PRD rule 2, story 27).
- The consulta and the comparison never limit the listing.

Applies to: `modules/discovery/domain/LoteComparison.value.ts` (`LoteComparison`), `modules/discovery/domain/DiscoveryView.value.ts` (`DiscoveryView`), `modules/discovery/domain/discoverySearch.ts` (`DiscoverySearch`), `modules/discovery/domain/loteList.ts` (`LoteList`), `modules/discovery/useCases/changeView/changeView.useCase.ts` (`filterByPlaces`, `selectLotes`)

#### Back undoes opening, not filtering

Opening or closing the consulta or the comparison pushes a history entry, so Back undoes it. A change of the filters or the sort replaces the entry. When Back or Forward reaches an entry, only the consulta and the comparison come from it; the filters and the sort stay as the person has them now (PRD story 23). A view that changes both makes two steps, the filters first (keeping the open consulta) and then the consulta or comparison, so Back closes it and keeps the filters. A change of the selection alone makes none.

Applies to: `modules/discovery/domain/DiscoveryView.value.ts` (`historyModeFor`, `afterBack`, `historyStepsTo`)

#### Two views list the same lotes when every listing field compares equal

`ListingFieldComparisons` has one comparison per field of the listing's search, so a new filter cannot be left out of `sameListing`.

Applies to: `modules/discovery/domain/DiscoveryView.value.ts` (`ListingFieldComparisons`)

#### The URL falls back field by field; the assistant's wire refuses

The URL is outside input: each field that is missing or wrong falls back to its default, each end of a range on its own, so a bad value never spoils the others and parsing never throws (design «Discovery view state»). The view the browser sends with an assistant request never falls back: a wrong or missing value is a forged or broken request and is refused, so it costs no daily request and no model call.

Applies to: `modules/discovery/useCases/listLotes/discoverySearch.schema.controller.ts` (`discoverySearchSchema`, `discoverySearchWireSchema`), `modules/discovery/useCases/listLotes/discoverySearch.schema.controller.test.ts`

#### Outside input is bounded before any work

A crafted URL or input must not cost the Worker CPU, so every list and id has a cap that applies before the work: 50 places and 50 entidades in a filter, 1 000 selected lotes, 50 comparison ids before duplicates go, at most 20 estados, a distance of at most 2 000 km (more than Portugal spans), and a place id of at most 24 letters, digits and colons. A well-formed place id that the catalogue or the radius does not have is dropped or refused by the caller.

Applies to: `modules/discovery/domain/discoverySearch.ts` (`maxPlaceIds`, `maxEntidadeIds`), `modules/discovery/domain/placeId.schema.ts` (`placeIdSchema`), `modules/discovery/useCases/changeView/changeView.schema.ts` (`MAX_SELECTED`), `modules/discovery/useCases/getComparison/getComparison.schema.ts` (`comparisonLoteIdsSchema`), `modules/discovery/useCases/listLotes/discoverySearch.schema.controller.ts` (`discoverySearchSchema`)

#### A date is a real day between 1900 and 9998

A date is checked against the day it makes, because one that rolls over (2026-02-30) or does not exist reaches the listing, where shifting it by a day throws. The years are bounded because the day before 0000-01-01 and the day after 9999-12-31 are no `YYYY-MM-DD` text, so the database would refuse them.

Applies to: `modules/discovery/domain/isoDate.schema.ts` (`isoDateSchema`)

#### A comparison holds 2 to 4 lotes, refused as a size, not as bad input

Any count of uuids reaches the use case, so a size outside 2 to 4 is refused as `comparisonSize` before any read (design «Comparison size»), not as invalid input. The ids are uuids because the database reads them as uuids. Opening a comparison keeps the person's selection (PRD rule 4). The `getComparison` server function differs: its boundary schema already keeps 2 to 4 distinct ids, so `LoteComparison.make` cannot throw there.

Applies to: `modules/discovery/useCases/changeView/changeView.schema.ts` (`compareLotesInputSchema`), `modules/discovery/useCases/changeView/changeView.useCase.ts` (`compareLotes`), `modules/discovery/useCases/getComparison/getComparison.controller.ts` (`getComparison`)

#### One use case runs every view action

Each case of `ChangeViewUseCase` calls its `DiscoveryView` transition and does its own check; only when the filters or the sort changed does the common end list the new search and prune the selection (design «View actions: one use case»).

Applies to: `modules/discovery/useCases/changeView/changeView.useCase.ts` (`ChangeViewUseCase`)

#### `searchLotes` accepts what it reports as limited

A distance above the company's radius is accepted, so the action runs and reports `limited`. A valor range with min above max is accepted, so the listing runs without the valor filter and says so.

Applies to: `modules/discovery/useCases/searchLotes/searchLotes.schema.ts` (`searchLotesInputSchema`)

### Discovery: filters

#### A filter never hides a lote whose value is unknown

A lote with no point, no place, no valor or no prazo is never hidden by the filter on that value; an empty choice applies no filter. The estado filter does not offer «Prazo não indicado» and never hides it ([#195](https://github.com/prumod/prumod/issues/195)). A valor range with min above max does not apply.

Applies to: `modules/discovery/domain/DeadlineFilter.ts`, `modules/discovery/domain/DistanceFilter.ts`, `modules/discovery/domain/EstadoFilter.ts`, `modules/discovery/domain/PlaceFilter.ts`, `modules/discovery/domain/ValorFilter.ts`, `modules/discovery/domain/discoverySearch.ts` (`filterEstados`)

#### The valor is the preço base without IVA

The valor filter takes whole non-negative euros of the announced Preço base s/IVA; the lote stores cents.

Applies to: `modules/discovery/domain/discoverySearch.ts` (`ValorRange`), `modules/discovery/domain/ValorFilter.ts`

#### The categoria a company sees is its manual one, else the CPV one

A lote's categoria for a company is that company's manual categoria, else the one its CPV gives, else «Por classificar» (design «Concurso and its lotes», Categoria).

Applies to: `modules/discovery/domain/CategoriaFilter.ts`, `modules/discovery/domain/candidateLote.readModel.ts` (`CandidateLoteReadModel`), `modules/discovery/domain/loteCategoria.ts` (`categoriaOfLote`)

#### The listing reports the filters as applied

A chosen value the listing cannot use drops out of the applied filter: an entidade id that matches no entidade, a categoria outside the company's alvará (nor «Por classificar»), a place no longer inside the radius. A known entidade stays chosen even with 0 lotes; the listing reads it by id when the SQL narrowing left out its lotes.

Applies to: `modules/discovery/domain/loteList.ts` (`LoteList`), `modules/discovery/domain/entidade.readModel.ts`, `modules/discovery/useCases/listLotes/listLotes.useCase.ts` (`ListLotesUseCase`)

#### Place counts and entidade options leave out their own filter

The place tree counts lotes under every active filter except the place filter ([#195](https://github.com/prumod/prumod/issues/195), Q1). The entidade options count under every filter except the entidade filter ([#214](https://github.com/prumod/prumod/issues/214)), and add any chosen entidade with 0. The two filters cross-count against each other, so the other filters run once in common.

Applies to: `modules/discovery/useCases/listLotes/listLotes.useCase.ts` (`ListLotesUseCase`), `modules/discovery/domain/loteList.ts` (`LoteList`)

#### The listing is one narrowing query and one linear pass

The listing reads candidates with one query, then one pure pass decides the radius, the filters, the estado and the order (design «Lote listing», CPU). Its test lists 10 000 lotes in a time a quadratic pass could not meet, with a generous bound because CI hosts vary.

Applies to: `modules/discovery/useCases/listLotes/listLotes.useCase.ts` (`ListLotesUseCase`), `modules/discovery/useCases/listLotes/listLotes.useCase.test.ts`

#### Recolha states cover at most a year

The listing reads the recolha state of each date only when the publication range has both ends and spans at most 366 days, so it reads the table within a bounded range.

Applies to: `modules/discovery/domain/loteList.ts` (`recolhas`), `modules/discovery/useCases/listLotes/listLotes.useCase.ts` (`MAX_RECOLHA_DAYS`)

#### The estado comes from the stored fields and the clock

«Intenção de cancelamento» comes first, then «Prazo não indicado». Otherwise the concurso is open until its deadline minute, and the prazo has ended from then on.

Applies to: `modules/discovery/domain/estado.ts` (`estadoOf`)

### Discovery: places

#### The place tree holds only what is inside the radius

The tree runs from «Todo o país» down to freguesias and special leaves. A leaf is inside when the radius admits its place; a distrito or concelho is inside when one of its places is, and then holds only those. Each leaf counts its own lotes and every other place the sum below it, except «Todo o país», which counts only its own. The distritos have no parent in the catalogue, so «Todo o país» lists them from the catalogue's roots.

Applies to: `modules/discovery/domain/placeTree.ts` (`placeTreeOf`), `modules/discovery/domain/loteList.ts` (`PlaceNode`, `LoteList`)

#### The place selection holds the highest places ticked

The selection holds the highest-level places ticked, each standing for the places below it, so a place ticked through a place above it is not listed. «Todo o país» is a leaf of its own: it covers no place below, and ticking it adds only itself. Unticking a place checked through a place above removes that place and ticks the others beside the path, so only the one place stays unticked.

Applies to: `modules/discovery/domain/placeSelection.ts` (`isPlaceChecked`, `togglePlace`), `modules/discovery/domain/discoverySearch.ts` (`placeIds`)

#### A place's identity includes its parents

Freguesias in different concelhos can share a name, so a place is told apart with its parents, and a freguesia's label names its concelho. A special leaf's own name («Todo o concelho») repeats under every concelho.

Applies to: `modules/discovery/domain/concursoFacts.ts` (`distinctPlaces`), `modules/discovery/domain/placeName.ts` (`keysOf`, `PlaceNameIndex`)

#### Place names resolve against the tree the page shows

The assistant names places from the same tree the page shows (design «Places inside the radius»). A code is taken as it is, before any name; a name matches ignoring case, accents and extra spaces, alone or as the page labels it, and a name two places share is ambiguous. A name outside the tree is reported as outside the radius when the catalogue has it, but only distritos, concelhos and their special leaves are searched outside the tree, because a pass over every freguesia costs more CPU than a Worker request may use. The index folds every name once, so each name costs one lookup.

Applies to: `modules/discovery/domain/placeName.ts` (`PlaceNameIndex`)

#### An approximate point stands in for an unknown freguesia

A freguesia the CAOP does not have, such as a união das freguesias, takes its concelho's point, and the distance shows «≈». The seed places such a lote the same way.

Applies to: `modules/discovery/domain/candidateLote.readModel.ts` (`pointApproximate`), `modules/discovery/domain/loteList.ts` (`ListedLote`), `modules/discovery/domain/loteFormat.ts` (`distanceText`), `modules/discovery/infra/outgoing/seed/discoverySeed.ts` (`resolve`)

### Discovery: names and search

#### Assistant filter names resolve the same way everywhere

`searchLotes` and the view actions share one resolution of the assistant's names into ids, and a name that cannot be used refuses the whole call with a reason the model reads. An entidade resolves among the options offered under the other active filters ([#214](https://github.com/prumod/prumod/issues/214), design «Entidade options»): an exact id wins, then an exact folded designação, then a substring; several matches are ambiguous.

Applies to: `modules/discovery/useCases/filterNames.ts`, `modules/discovery/domain/entidadeName.ts` (`resolveEntidade`), `modules/discovery/useCases/changeView/changeView.useCase.ts` (`setFilters`)

#### NFKD folds the ordinal «ª»

Categoria names fold with NFKD rather than NFD, because NFKD turns the ordinal «ª» into «a», so «1.ª» matches.

Applies to: `modules/discovery/domain/categoriaName.ts` (`fold`)

#### A title search matches every word and reads a bounded set

- A name keeps at most 10 words, so the query stays small. Words shorter than three letters are particles («de», «da») that every title holds and are dropped, but a number stays, however short, because it tells concursos apart. A title matches when it holds every word, in any order.
- The database folds titles with `translate` over `accentedLetters`, which lists upper case too because `lower` does not fold accented capitals in every locale, so it drops no title `titleHoldsWords` keeps.
- A concurso inside the radius ranks before one outside, then by its nearest lote with a point, one with no point last, so a search reads at most `limit` concursos and a nearer one outside never displaces one inside.
- Of each concurso it reads the 10 lotes with a point nearest the company and one lote per place without a point, because a concurso can have thousands of lotes; those lotes stand for the rest, so the radius test and the distance are those of all its lotes.
- It asks for one concurso more than it reads, so it can say that the name matches more, and it tells the model about candidates it left out instead of dropping them silently.

Applies to: `modules/discovery/domain/concursoName.ts` (`maxNameWords`, `minNameWordLength`, `nameWords`, `accentedLetters`), `modules/discovery/domain/titleSearch.ts` (`NearestConcursos`, `insideTheRadius`, `lotesReadOf`), `modules/discovery/repos/lote/DrizzleLoteRepository.server.ts` (`findByTitleWords`), `modules/discovery/useCases/findConcurso/findConcurso.useCase.ts` (`MAX_SEARCHED`, `MAX_LOTES_PER_CONCURSO`), `modules/discovery/useCases/findConcurso/findConcurso.useCase.test.ts`

#### The CAOP writes a união with a prefix that people leave out

CAOP2025 names a freguesia «União das freguesias de …», «Freguesia de …» and variants, so `PlaceNameIndex` also matches the name without that prefix.

Applies to: `modules/discovery/domain/placeName.ts` (`freguesiaPrefix`)

#### The assistant's words follow the glossary

The text the model reads and repeats to the person uses the terms of `GLOSSARY.md`: «raio de pesquisa», never «raio» alone, and «entidade adjudicante», never «entidade» alone.

Applies to: `modules/discovery/useCases/changeView/changeView.mapper.test.ts`, `modules/discovery/useCases/filterNames.test.ts`

#### `findConcurso` is the assistant's one capability beyond the person's

The person has no search by name; the assistant does. The radius is its only limit.

Applies to: `modules/discovery/useCases/findConcurso/findConcurso.useCase.ts` (`FindConcursoUseCase`)

#### The listing summary for the model is bounded

One concurso of thousands of lotes must not spend the assistant's turn. The summary lists the first 10 concursos, at most 5 lotes of each and 24 in all, shared one lote of each concurso at a time so every concurso lists some before one lists many, and clips each obra to 120 characters (`getConcurso` has the whole text). It says how many lotes it left out. A concurso without a prazo carries a null `prazoEntrega`, so a reply can leave it out of the most urgent.

Applies to: `modules/discovery/useCases/listingSummary.mapper.ts` (`presentListingSummary`)

#### The screen and the assistant use the same words

The labels and formats in `loteFormat.ts` are shared by the discovery screen and the assistant, so both name a lote and its concurso the same way.

Applies to: `modules/discovery/domain/loteFormat.ts`

### Discovery: read models and repositories

#### A null field means the anúncio does not give it

In the read models, null on a valor, prazo de execução, prazo de entrega, categoria CPV or plataforma means the anúncio does not give it: «Valor não indicado no anúncio», «Prazo de execução não indicado no anúncio», «Prazo de entrega não indicado no anúncio», «Por classificar», plataforma not named. `placeId` is null exactly for «Vários locais» and «Localização desconhecida», and the point is null for those and for «Todo o distrito» and «Todo o país».

Applies to: `modules/discovery/domain/candidateLote.readModel.ts`, `modules/discovery/domain/concurso.readModel.ts`, `modules/discovery/domain/concurso.ts`, `modules/discovery/domain/loteList.ts`, `modules/discovery/useCases/getComparison/getComparison.useCase.ts` (`ComparedLote`), `modules/discovery/infra/outgoing/seed/discoverySeed.ts`

#### Dates are Lisbon days

A publication date is the Lisbon calendar day of the concurso's first anúncio, `YYYY-MM-DD`, and every date filter compares Lisbon days.

Applies to: `modules/discovery/domain/candidateLote.readModel.ts`, `modules/discovery/domain/concurso.readModel.ts`, `modules/discovery/domain/concurso.ts`, `modules/discovery/domain/discoverySearch.ts` (`DateRange`), `modules/discovery/domain/loteList.ts`, `modules/discovery/domain/PublicationDateFilter.ts`

#### A date column is read as text

The driver returns a date column as a string in Node and as a `Date` in the Worker. The repositories select a date as text in a fixed format, so both runtimes give «2026-12-02» and the listing matches recolha rows to dates by that text.

Applies to: `modules/discovery/repos/lote/DrizzleLoteRepository.server.ts` (`publicColumns`), `modules/discovery/repos/recolha/DrizzleRecolhaRepository.server.ts` (`findRange`)

#### SQL parameters for the distance are cast to double precision

Without the cast, Postgres types a whole number such as 38 as an integer.

Applies to: `modules/discovery/repos/lote/DrizzleLoteRepository.server.ts` (`findByTitleWords`)

#### The SQL distance and radius test mirror the domain

The title search computes in SQL the haversine distance of `Distance.between` and the radius test of `RadiusFilter`, and `insideTheRadius` repeats that test for the in-memory search. All must agree. A lote without a point has a null distance, because `least(1, null)` would give it the distance to the far side of the Earth.

Applies to: `modules/discovery/repos/lote/DrizzleLoteRepository.server.ts` (`findByTitleWords`), `modules/discovery/domain/titleSearch.ts` (`insideTheRadius`)

#### Anúncio numbers sort by length, then text

The IdIncm is a number written as text, so 99999 must come before 100000.

Applies to: `modules/discovery/repos/lote/DrizzleLoteRepository.server.ts` (`findConcurso`)

#### The listing selects only listing columns

The listing selects exactly the columns of `CandidateLoteReadModel` (design «Lote listing»): a concurso's texto, which repeats on every one of its lotes, and a lote's `local_anuncio` never leave the database. The company's manual categoria is the one column from its own table.

Applies to: `modules/discovery/repos/lote/DrizzleLoteRepository.server.ts` (`publicColumns`, `candidateColumns`), `modules/discovery/repos/lote/DrizzleLoteRepository.server.test.ts`

#### The repository caches only the latest narrowing

A request that searches again with other dates reads again, and keeps only the latest candidates, never one array of up to 10 000 lotes per narrowing tried (risk gate 3).

Applies to: `modules/discovery/repos/lote/DrizzleLoteRepository.server.ts` (`cached`), `modules/discovery/repos/lote/DrizzleLoteRepository.server.test.ts`

#### A citation reads a concurso's summary without its texto

A citation's origin reads a concurso's título, its anúncios' ids and numbers, and its lotes' places, and nothing else: no texto, entidade or plataforma.

Applies to: `modules/discovery/domain/concursoSummary.readModel.ts` (`ConcursoSummaryReadModel`), `modules/discovery/repos/lote/lote.repository.ts` (`findConcursoSummaries`), `modules/discovery/useCases/getCitableConcurso/getCitableConcurso.useCase.ts` (`CitableConcursoSummary`)

#### A manual categoria lives in its own company-scoped table

The row in `lote_categoria_manual` exists exactly while the company's choice does: «Repor categoria do CPV» deletes it, which is the only way to «Por classificar». It never sits on the public `lote`, so one company's choice cannot reach another's list ([ADR 0002](0002-one-company-now-scoped-by-company.md)), and the collector has no grant on it. Every read carries only the viewing company's categoria.

Applies to: `modules/discovery/infra/outgoing/drizzle/loteCategoriaManualTable.server.ts` (`loteCategoriaManualTable`), `modules/discovery/repos/loteCategoria/loteCategoria.repository.ts` (`LoteCategoriaRepository`), `modules/discovery/repos/lote/lote.repository.ts` (`findLotes`), `modules/discovery/useCases/setLoteCategoria/setLoteCategoria.useCase.ts` (`SetLoteCategoriaUseCase`)

#### The web app only reads the recolha table

The collector writes the recolha table, and the web app may only read it. A date with no run has no row.

Applies to: `modules/discovery/repos/recolha/recolha.repository.ts` (`RecolhaRepository`)

#### The anúncio chain head is the current anúncio

The current anúncio is the chain head, the one no other anúncio alters. An anúncio known only from an alteração's header has no link («sem ligação»). The concurso's texto is the current anúncio's text without section 28, which names the anúncio's authors. «Alterado» means the concurso has more than one anúncio.

Applies to: `modules/discovery/domain/concurso.ts` (`AnuncioRecord`), `modules/discovery/domain/concurso.readModel.ts` (`texto`), `modules/discovery/domain/candidateLote.readModel.ts` (`alterado`), `modules/discovery/domain/loteList.ts` (`alterado`)

#### Concurso facts use every sibling lote

The facts of a concurso are taken from all its lotes, before the search filters, because an obra description alone cannot identify a shared obra. They are sorted by lote number first, because the database returns the siblings in no fixed order.

Applies to: `modules/discovery/domain/concursoFacts.ts` (`concursoFacts`)

### Discovery: seed

#### The seed writes rows the way the collector does

The seed places a lote from the names an anúncio prints, as the collector does; a lote seeded by `kmFromCompany` lies due north of the company, where a meridian arc is exactly distance / radius radians long. Its insert is idempotent: a row whose id exists takes the new values, so writing the same rows again changes nothing and new deadlines move. Non-alteração anúncios go first, then the alterações that name the concurso's original anúncio; the chain head is the last anúncio in publication order, as the insert marks it.

Applies to: `modules/discovery/infra/outgoing/seed/discoverySeed.ts` (`resolve`, `discoveryRowsOf`), `modules/discovery/infra/outgoing/seed/insertDiscoveryRows.server.ts` (`insertDiscoveryRows`)

#### The fictional seed is stable within a day

The local and demo dataset is invented: every entidade, concurso and number is fictional, and links point to `.test` domains. Its lotes lie around Leiria, where `bun run dev:db` puts the company, with a few farther away so the radius has something to leave out. Dates count in days from today, so prazos stay open and the recolha is recent whenever it is seeded. Ids are version 5 UUIDs from the names (random in the tests' worlds), so a second run on the same day refreshes the same rows and never duplicates.

Applies to: `modules/discovery/infra/outgoing/seed/localDiscoverySeed.ts` (`localDiscoverySeed`), `modules/discovery/infra/outgoing/seed/discoverySeed.ts` (`SeedIds`), `modules/discovery/infra/outgoing/seed/seedLocalDiscovery.server.ts` (`uuidOf`, `seedDiscoveryInto`)

#### The fictional seed refuses any database with real data

The seed writes only to a local host or to a database named exactly `prumod_demo`, which only the demo deploy gives a Neon project (`fictionalDatabaseName` in `packages/infra/src/deployment.ts`); testing and production keep Neon's default database. It refuses anything else before it connects. Before it writes to the demo database, it refuses one that holds a person whose e-mail is not on the guests' reserved domain `@prumod.invalid` (`packages/auth/src/guestSignIn.ts`), or a concurso the seed did not write.

Applies to: `modules/discovery/infra/outgoing/seed/seedLocalDiscovery.server.ts` (`seedTargetOf`, `assertOnlyFictionalData`, `seedLocalDiscovery`)
