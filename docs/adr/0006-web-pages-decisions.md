# Web pages and entry points: decisions recorded in code

## Status

Accepted

## Context

These decisions were written as code comments until comments were banned ([ADR 0012](0012-no-code-comments.md)). Each entry keeps the reason a reader cannot get from the code, and names where it applies. Paths are under `apps/web/` unless they start at the repository root. «PRD» is [PRD #104](https://github.com/prumod/prumod/issues/104), and «design» names a section of the discovery design.

## Decisions

### Configuration and composition

#### Blank values count as not set

An unset GitHub secret arrives as blank text, so blank configuration text reads as missing or absent. URL refinements can run on invalid text, so reading a scheme never throws.

Applies to: `src/config.server.ts` (`required`, `optional`, `schemeOf`), `src/compositionRoot.server.ts` (`optionalText`)

#### Who may sign in as a guest

A guest signs in without Google. A read-only stage (testing, demo; see `packages/infra/src/deployment.ts`) has one guest, an approved person who only reads and is never the administrator. Local development has both the administrator and the approved person, only when `APP_ENV=development` (the Alchemy `dev` stage; the cloud stages set production) and the origin is loopback, so a cloud stage wrongly set as development still refuses them. Anywhere else there is none, and the server refuses a guest the stage does not let in.

Applies to: `src/config.server.ts` (`guestRolesOf`), `src/pages/access/components/guestSignIn.tsx` (`GuestSignIn`)

#### Read-only is exactly testing and demo

The deploy sets `READ_ONLY` from the stage name (`packages/infra/alchemy.run.ts`). The configuration refuses the Worker if it is set anywhere else, which would let a guest in without Google, or unset on testing or demo. A read-only stage never holds a real person's data, so nobody signs in there with Google, and every write is refused. `BOOTSTRAP_ADMIN_EMAIL` is required except in local development, where the guest administrator stands in, and on read-only stages, which have no administrator.

Applies to: `src/config.server.ts` (environment schema and its refinements, `readOnly`)

#### Which assistant adapter a stage gets

Demo always runs the deterministic scripted model, even if a real provider was configured by accident, and its read-only send never opens the shared guest's conversation. Other read-only stages refuse every assistant request. An Anthropic key wins over Workers AI, so production moves to Anthropic by setting the key alone (owner decision, 2026-12-03). Apart from demo, the scripted fake is local only: a hosted stage with no provider says the assistant is unavailable and never answers with the fake.

Applies to: `src/compositionRoot.server.ts` (`createAssistantRuntime` and its choice of provider)

#### Claude's model settings

Effort is `low`, and the cache is set on the prefix (tools and instructions) and on the history (design «Model input», Configuration).

Applies to: `src/compositionRoot.server.ts` (`ANTHROPIC_SETTINGS`)

#### A test cookie can make the scripted model unavailable

The cookie's value is the reason, so browser tests can show the panel's unavailable messages. A visitor can forge a cookie, so only a local stage in the test environment reads it.

Applies to: `src/compositionRoot.server.ts` (`SCRIPTED_MODEL_UNAVAILABLE_COOKIE`, `scriptedUnavailableReason`)

#### The privacy page names the provider that really receives the requests

The provider shown comes from the same choice that builds the runtime. It is a hosted provider, the local test model, or none. An Anthropic key with a base URL override goes to a service the Prumod does not name («anthropic-compatible»). A configuration that cannot build a runtime sends nothing anywhere («unconfigured»), and the page must still render. The provider holds no secret, so reading it needs no session (design audit A14, spec review A MED 3).

Applies to: `src/compositionRoot.server.ts` (`assistantProviderOf`), `src/pages/privacy/modules/assistantProvider/assistantProvider.ts` (`AssistantProvider`), `src/pages/privacy/modules/assistantProvider/useCases/getAssistantProvider/getAssistantProvider.controller.ts` (`getAssistantProvider`), `src/pages/privacy/privacy.page.test.tsx`

#### The assistant origin is all or nothing

The origin needs the stage's hostname, audience, Access token and key. A value that is set must be well formed, and error messages never quote a value. Without all of them (local development and the test stage) every read is refused as not configured.

Applies to: `src/compositionRoot.server.ts` (`assistantOriginEnvSchema`, `createAssistantOrigin`)

#### Alerts reach PostHog only in production

Only there is the project token set and do the alerts e-mail the owner (design «Production monitoring»). Elsewhere the client logs.

Applies to: `src/compositionRoot.server.ts` (`createAlertClient`)

#### One place wires the use cases of a request

`createServices` picks the adapters for one request (`CODING_STANDARDS.md`, «Constructor injection, wired by hand»). The access use cases are the exception: they take the access repository that the request context already built to check the session. The assistant runtime is built only when a request reads `sendMessage`, so a wrong provider configuration cannot break other server functions.

Applies to: `src/compositionRoot.server.ts` (`createServices`)

#### The installation is not ready without its company

Every request depends on the company.

Applies to: `src/application.server.ts` (readiness check)

#### `cloudflare:workers` is external to the build

workerd resolves it at runtime, and node builds cannot bundle it.

Applies to: `vite.config.ts` (`build.rollupOptions.external`)

### Scripts and references

#### The company is seeded insert-only from the deploy configuration

The script creates the installation's company unless it already has one, so running it again changes nothing. Run it after the migrations: `DATABASE_URL=… COMPANY_NAME=… COMPANY_MORADA=… COMPANY_LOCATION_LABEL=… COMPANY_LATITUDE=… COMPANY_LONGITUDE=… bun run seed:company`. An empty or invalid value stops it before anything is written.

Applies to: `scripts/seedCompany.ts`

#### Fictional discovery data is written only to safe databases

The script writes fictional entidades, concursos, anúncios, lotes and recolhas so the discovery pages show content. `bun run dev:db` runs it on the local development database, and the demo deploy runs it on the demo database (`prumod_demo`). It refuses any other `DATABASE_URL` before it connects, and it refuses, before writing, a database that holds a real person or a concurso it did not write (`seedLocalDiscovery.server.ts`). Run it after the migrations (`DATABASE_URL=… bun run seed:dev`); running it again refreshes the same rows.

Applies to: `scripts/seedLocalDiscovery.ts`

#### The interactive wireframe holds Later and Maybe features only

Now (N01–N04, N13, N14) lives in `references/initial-visual/`. The company profile is edited in the Now prototype (N01), so the wireframe shows a fixed example.

Applies to: `references/interactive-wireframe.tsx` (`licence`)

### Routes, sign-in and company

#### Only listed method and path pairs reach better-auth

Every other path answers 404. On a read-only stage the Google pairs also answer 404: there is no Google sign-in, and a Google callback that never reaches better-auth cannot consume a pending sign-in's state.

Applies to: `src/routes/api/auth/$.ts` (`allowedRoutes`)

#### A failed Google sign-in comes back as `?error`

Better Auth sends a failed or cancelled sign-in back to the page with an `error` query.

Applies to: `src/pages/access/access.page.tsx` (`signInFailedFromUrl`), `src/routes/index.tsx` (`searchSchema`)

#### One change of access at a time, and the list always refreshes

The list refreshes after every change, a refused one included, because a 409 means the list on screen is stale. A second click is refused by reading the mutation cache: `change.isPending` is true only after a render, while the cache already knows of the first click. The test puts both clicks in one outer `act`, which defers the render and leaves only that check to refuse the second. `AccessAction` repeats the controller's input enum, because a page may import only controllers (`bun run lint:boundaries`).

Applies to: `src/pages/access/manageAccessPanel.tsx` (`ManageAccess`, `startChange`, `AccessAction`), `src/pages/access/access.page.lifecycle.test.tsx`

#### The theme script is first in `<head>`

It sets `data-color-scheme` before the first paint.

Applies to: `src/routes/__root.tsx` (root document)

#### A new radius drops the cached consultas

A consulta answered under the old radius, shown or refused, is not true under the new one.

Applies to: `src/pages/company/company.page.tsx` (`getConcurso` queries)

### Discovery page: view, URL and selection

#### The URL holds the filters, the sort, the consulta and the comparison

Filters and the sort replace the history entry. Opening or closing the consulta or the comparison adds one, so Back undoes it. Back only closes or opens those two: the filters and the sort the person has now stay (PRD story 23). On reaching an entry, the page replaces it with that entry's consulta and comparison and the filters and the sort of the view the person saw just before. Its test uses the real router with a memory history, because what matters is how Back meets an entry that a filter replaced. The browser scenarios cover the comparison and the sort.

Applies to: `src/pages/discovery/discovery.page.tsx` (`DiscoveryPage`), `src/pages/discovery/useKeepFiltersOnBack.ts` (`useKeepFiltersOnBack`), `src/pages/discovery/useKeepFiltersOnBack.test.tsx`

#### Opening a concurso renders a separate reading screen on /

Opening a concurso via `?consultaId=…` hides the discovery list and selection bar and renders the dedicated `ConcursoScreen` with «← Voltar à lista», keeping `SearchProfileHeader`, `FilterControls`, `PlacesFilter`, `AssistantOptions` and `AssistantPanel` visible. Both «← Voltar à lista» and browser Back close the consulta while preserving active filters and sort, and returning to the list restores the saved scroll position.

Applies to: `src/pages/discovery/discovery.page.tsx` (`DiscoveryPage`, `concursoScreen`, `listScroll`), `src/pages/discovery/components/concursoScreen.tsx` (`ConcursoScreen`)

#### Read-only stages hide comments, citations and edits

Demo still offers read-only assistant requests. Without `onSet`, a categoria and its origin are shown and cannot change. Without `onCite`, citation controls stay hidden. Without `onComment`, there is no «Comentar».

Applies to: `src/pages/discovery/discovery.page.tsx` (`DiscoveryPage`), `src/pages/discovery/components/concursoScreen.tsx` (`ConcursoScreen`), `src/pages/discovery/components/loteCategoria.tsx` (`LoteCategoriaCell`), `src/pages/discovery/components/loteTable.tsx` (`onSetCategoria`), `src/pages/discovery/components/placesFilter.tsx` (`onComment`), `src/pages/discovery/components/selection/selectionBar.tsx` (`SelectionBar`)

#### A change applies to the latest view

Each control gives a function from the latest view to the next, applied to the search the router holds, including a change still on its way. Two quick changes to different controls both land. A control that the URL owns keeps its value locally, so a change shows at once. The distance filter goes from 1 km to the company's radius and starts at the radius.

Applies to: `src/pages/discovery/components/filterControls.tsx` (`ViewChange`, `FilterControls`, `useMirrored`), `src/pages/discovery/discovery.page.tsx` (`change`)

#### Unreadable valor text changes nothing

A blank field clears the end and a whole number of euros sets it. Other text leaves the applied end as it is, and the message under the field says so. Only a new end changes the filters, because a change of filters also closes the comparison.

Applies to: `src/pages/discovery/components/filterControls.tsx` (valor range field)

#### Selections live in memory

The ticked places, the lote selection and the expanded groups are not in the URL, so a reload empties them (PRD story 27, rule 3). The lote selection keeps the ids, the anchor of a range and the keyboard focus. Only lotes the table shows stay selected: one hidden by a filter or a collapsed group leaves for good (PRD rule 2). The previous listing stays on screen while a new one loads, so it must not prune lotes that the new listing has.

Applies to: `src/pages/discovery/discovery.page.tsx` (`selection`, `rawLoteSelection`, `loteSelection`), `src/pages/discovery/components/selection/SelectionGestures.ts` (`LoteSelection`, `prune`)

#### Selection gestures follow Windows 11 Explorer

The gestures act over the lotes the table shows, in its order (PRD story 24), and Ctrl stands for ⌘ too. Each group starts collapsed. Selection keys act only on a focused lote row, so they never reach a text field. The browser's focus follows the selection's focus only while it is in the table, so arrows never pull it from a field elsewhere. Shift+click selects rows, not text. A click on a button of the categoria editor is not a selection gesture, but a click on the categoria's text is.

Applies to: `src/pages/discovery/components/selection/SelectionGestures.ts` (`Modifiers`, `SelectionGestures`), `src/pages/discovery/components/loteTable.tsx` (`LoteTableView`), `src/pages/discovery/components/loteCategoria.tsx` (`keepButtonClicks`)

#### Actions on the selection

«Abrir» and Enter act on exactly one lote, «Comparar» on 2 to 4 (with 5 or more the page says why not), and «Comentar» on one or more. After an action the selection is empty (PRD story 26). A comparison opens in the order of the table. The size notice answers one selection, so it goes when the selection changes.

Applies to: `src/pages/discovery/discovery.page.tsx` (`openSelected`, `compareSelected`, `openComparison`, `setLoteSelection`, comment submit), `src/pages/discovery/components/selection/selectionBar.tsx` (`SelectionBar`)

#### Stale ids are refused and dropped from the URL

A concurso or comparison that does not open shows why, and the URL drops it, replacing the entry (design «Stale ids»). The message stays after the field is gone, and a concurso that opens clears it. While a fetch runs, the stored outcome is from an earlier opening, so it waits. A refusal belongs to the concurso it answered, so a newer consulta opened meanwhile stays.

Applies to: `src/pages/discovery/discovery.page.tsx` (consulta and comparison outcome effects)

#### A categoria change refetches the listing and the consulta

The company's categoria of a lote changes the table, the filter and the consulta alike. Editing Categoria on a grouped identical-lote row awaits every member write with `Promise.allSettled`, always invalidates both `["listLotes"]` and `["getConcurso"]` after settlement, and identifies any failed or refused members. Save feedback lives in `categoriaFeedback`, separate from navigation refusals, so a `getConcurso` refetch never clears it; it clears only on a new Categoria edit or when switching/closing the concurso.

Applies to: `src/pages/discovery/discovery.page.tsx` (`categoria` mutation, `categoriaFeedback`, `setGroupCategoria`), `src/pages/discovery/components/categoriaBatch.ts` (`applyGroupCategoria`), `src/pages/discovery/components/concursoScreen.tsx` (`ConcursoScreen`)

#### A failed refresh keeps the list on screen

The listing error replaces the page only when there is nothing to show. Otherwise it would take down the assistant panel with the person's draft and the notice of a refusal (review E2, finding 1).

Applies to: `src/pages/discovery/listingStatus.ts` (`listingStatusOf`)

#### The assistant's result goes through the same rules as the person's change

The consulta and the comparison push history, filters and the sort replace it. Steps navigate one at a time, so the second does not cancel the first, and the selections follow once the search is the router's, so the old table does not prune them. A group the person collapsed opens when the assistant selects one of its lotes, or the lote would leave the selection. A listing that cannot be read leaves the groups as they are, because the table shows that failure. The result waits for a listing read and applies only if the person has not changed the selection or the view meanwhile. The live view is read before the early returns, so a reply to a comment can tell whether the person still sees the view it was sent with, and before the selection clears, because clearing changes it. The selection clears first, so the selection the reply ends with is kept.

Applies to: `src/pages/discovery/discovery.page.tsx` (`showAssistantView`, `selectionChanges`, `shown`, `sendComment`)

#### A citation shows the context list again

A cited excerpt joins the unsent context (PRD story 31).

Applies to: `src/pages/discovery/discovery.page.tsx` (`citeExcerpt`)

#### The header always shows the search profile

PRD story 2.

Applies to: `src/pages/discovery/components/searchProfile.tsx` (`SearchProfileHeader`)

### Places map and filter

#### Ticking a place selects it, and a button applies the filter

The tree lists only places with lotes under the current filters, but a ticked place stays so the person can untick it. «Filtrar por estes locais» applies the selection.

Applies to: `src/pages/discovery/components/placesFilter.tsx` (`PlacesFilter`)

#### The outline file is read in one place

The places import writes the simplified CAOP2025 topology, and its test checks the file's shape, so only the loader names it. Positions are GeoJSON `[longitude, latitude]`. SVG's y grows downwards and the map's y grows northwards, so paths and markers flip it. A concelho's id is its CAOP code. Only the borders between two distritos are drawn, not the coast or borders inside a distrito.

Applies to: `src/pages/discovery/components/placesMap/outlinePaths.ts` (`loadCaop2025Topology`, `linePath`, `outlinePathsOf`), `src/pages/discovery/viewModels/placesMap.viewModel.ts` (`PlaceMarkerViewModel`)

#### The projection is azimuthal equidistant, centred on the company

A point's distance on the map is its great-circle distance, which the radius measures. The radius is a true circle, and a concelho's point outside the radius lies outside it. Parallels curve, so a point due east is only within 45° of the x axis, and the test asserts that much.

Applies to: `src/pages/discovery/components/placesMap/projectFromCompany.ts` (`projectFromCompany`), `src/pages/discovery/components/placesMap/projectFromCompany.test.ts`

#### Markers keep their size and stay readable

A marker's screen size does not change with zoom. Larger markers are painted first, so a smaller one is never covered. An edge label (a concelho whose point is outside the radius with freguesias inside) is written only when the marker is selected or zoom is at least 2×, because at the opening view several would overlap. The marker's name and hover title always carry it.

Applies to: `src/pages/discovery/components/placesMap/placesMap.tsx` (`radiusOf`, `showsEdgeLabel`), `src/pages/discovery/viewModels/placesMap.viewModel.ts` (`markersInDrawingOrder`, `edgeLabel`)

#### Map gestures are handled natively

The wheel listener is native so it can stop the page scrolling. A move with no button pressed means the release was missed, so the drag ends. Only a real drag captures the pointer: a capture on a click would retarget a click on a marker to the map. The click that ends a drag reaches no marker, so a drag never toggles a concelho.

Applies to: `src/pages/discovery/components/placesMap/placesMap.tsx` (`PlacesMap`)

#### The map credits CAOP

The credit «© DGT, CAOP2025 (CC BY 4.0)» is the same as the places catalogue's text, and the two must stay in sync.

Applies to: `src/pages/discovery/viewModels/placesMap.viewModel.ts` (`placesMapAttribution`)

### Consulta and comparison text

#### Only an https anúncio link opens

A stored link with any other scheme is shown as text. The «—» placeholder is not data of the concurso, so it cannot be cited.

Applies to: `src/pages/discovery/viewModels/concursoPanel.viewModel.ts` (`httpsLinkOf`, facts)

#### Multi-lote concursos group identical lotes and collapse alteration descriptions

In `ConcursoScreen`, single-lote concursos render obra and lote facts directly, while multi-lote concursos group lotes whose displayed anúncio data match into one row marked «Iguais nos dados do anúncio» with a «Mostrar tudo» toggle when optional columns match. Every lote number uses the square accent-soft chip in `LoteNumbers`. Full alteration descriptions live inside the collapsed-by-default «O que foi alterado» disclosure (`@ui-sdk/react/collapsible`), keeping `data-citable="descricaoAlteracoes"` and `data-anuncio-id` on each description so excerpts remain citable once expanded.

Applies to: `src/pages/discovery/components/concursoScreen.tsx` (`ConcursoScreen`, `CollapsedChanges`), `src/pages/discovery/viewModels/loteDisplay.viewModel.ts` (`LoteDisplayViewModel`, `groupIdenticalLotes`, `lotesName`), `src/pages/discovery/components/loteNumbers.tsx` (`LoteNumbers`)

#### The comparison shortens union freguesia names

The catalogue keeps «União das freguesias de» in front of the name. A «Todas» lote names its concelho, and a freguesia names itself without that prefix, with its concelho in brackets, such as «Marrazes e Barosa (Leiria)».

Applies to: `src/pages/discovery/viewModels/comparison.viewModel.ts` (`uniaoDeFreguesias`, `placeOf`)

#### Diário da República links open its home page

The project has checked no per-date address, so every link opens the home page and its label names the date. One date gets a single line, and a range of failed recolhas gets one warning with a link per failed date.

Applies to: `src/pages/discovery/viewModels/loteTable.viewModel.ts` (`DIARIO_HOME`, `RecolhaNoticeViewModel`, `recolhaNoticeOf`)

### Comments and citations

#### An excerpt keeps the field's own characters

The browser's selection string collapses runs of spaces and line breaks in rendered text, so the excerpt comes from the range. The server then checks it against the stored field exactly (design «Comments and citations (context)»). The citar button keeps the selection while it is clicked.

Applies to: `src/pages/discovery/components/citableSelection.ts`, `src/pages/discovery/components/citableSelection.test.ts`, `src/pages/discovery/components/concursoScreen.tsx` (citar button)

#### Nothing is sent or lost without the person

Nothing leaves the comment box until «Guardar», and the text may be empty. The box says why it cannot save when something blocks it. Deleting prepared work asks «Tem a certeza?» with «Cancelar» focused, so Enter does not delete (PRD rule 8). Only comments with text ask. The unsent list does not reach the assistant.

Applies to: `src/pages/discovery/components/context/commentBox.tsx` (`CommentBox`), `src/pages/discovery/components/context/confirmDelete.tsx` (`ConfirmDelete`), `src/pages/discovery/components/context/contextList.tsx` (`ContextList`), `src/pages/discovery/viewModels/context.viewModel.ts` (`asksBeforeDelete`)

#### A comment without text reads as a citação

It refers to lotes or places but has no text of the person's own, so it is listed, edited and named as a citação, and is neither counted, sent nor asked about before delete (PRD story 32, decision #337). It keeps the comment's entity. A citation always counts.

Applies to: `src/pages/discovery/viewModels/context.viewModel.ts` (`commentOf`, `fromDomain`), `src/pages/discovery/viewModels/context.viewModel.test.ts`, `src/pages/discovery/components/context/contextList.tsx` (`isShownAsCitation`), `src/pages/discovery/components/context/contextList.test.tsx`

#### The list names the assistant as author until the person edits

An item the assistant wrote shows «Assistente»; the person's own items show no label (PRD story 35, decision #279-3).

Applies to: `src/pages/discovery/viewModels/context.viewModel.ts` (`authorLabelOf`, `authorLabel`), `src/pages/discovery/viewModels/context.viewModel.test.ts`

#### A citation outside the radius shows no excerpt

Its row says that it is outside the radius (design «Limits»).

Applies to: `src/pages/discovery/viewModels/context.viewModel.ts` (`CitationRowViewModel`), `src/pages/discovery/viewModels/context.viewModel.test.ts`

#### A sent comment's bubble reads label, then text

A space between the label and the text puts them in that order in the accessible name. The button collapses it on the line.

Applies to: `src/pages/discovery/components/sentItems.tsx` (`CommentMessage`)

### Assistant panel

#### The panel shows the steps, and never overrides the person's view

The panel shows each message, its executed steps before the reply, and «a trabalhar…» while the server runs (PRD stories 33, 36, 38). A request carries the view the page shows. A reply's view goes to the page only when the person's view is still that one; otherwise the panel offers «Mostrar o resultado do assistente» (PRD story 37). The page's view is updated before the browser paints, so a reply that lands right after a change reads it. A second click on the offer finds nothing. A reply has something to show when its view differs from the request's or it opens the company's screen; «descoberta» is the screen the person is on.

Applies to: `src/pages/discovery/components/assistantPanel.tsx` (`AssistantPanel`, `offer`, `showReply`), `src/pages/discovery/components/assistantAnswers.ts` (`changesWhatIsShown`)

#### A data change says what happened to it

A change still `applying` was confirmed, and the request that wrote it failed before it could tell; the next request settles it. A new request leaves waiting changes «Não confirmada», as the server stores them, and answers given to them are void. Answers to a message's pending changes go together once every one is answered, and answers of another message are not sent, because the server refuses a call that does not answer exactly the pending changes of the last message.

Applies to: `src/pages/discovery/components/assistantPanel.tsx` (`confirmationLabel`, `answers`, `confirm`), `src/pages/discovery/components/assistantAnswers.ts` (`supersededPending`, `answersToSend`)

#### What becomes stale after a request

A confirmation that applied a data change makes the page's data and the conversation stale, and always the unsent list, because the continued request may write comments and citations. A send that settled an earlier change may have changed the data (review E, finding 3). A refused or failed request may have settled an earlier change first, so it makes all of them stale (review E2, findings 1 and 2). The page shows what the server kept, whatever the error. A caller that reads the conversation and the unsent list itself asks for the data keys alone, so nothing is read twice (review E2, finding 4). The unsent list and the conversation are read again after every reply, because the reply's cache entry lacks the items the request sent. Both reads are awaited, so the mutation stays pending until both are fresh.

Applies to: `src/pages/discovery/components/assistantAnswers.ts` (`staleAfterConfirm`, `staleAfterSend`, `staleAfterFailedRequest`, `dataKeysOf`), `src/pages/discovery/components/assistantPanel.tsx` (send and confirm mutations, `refreshConversation`), `src/pages/discovery/components/assistantCommentSend.ts` (`sendCommentToAssistant`)

#### A request goes with exactly the items the person sees

Every citation and each comment with text is attached (PRD story 32). Until the list has loaded, the page does not send. Until the conversation is read its next position is unknown, so sending would claim position 1 and be refused with a conflict.

Applies to: `src/pages/discovery/components/assistantAnswers.ts` (`attachedItemIds`), `src/pages/discovery/components/assistantPanel.tsx` (`context` query, `cannotSend`)

#### «Enviar ao assistente» sends one comment alone

The comment is the message (story 30a), so other unsent comments and citations stay unsent. The reply is shown as a request's reply is, and a refused or unavailable comment returns the server's sentence.

Applies to: `src/pages/discovery/components/assistantCommentSend.ts` (`sendCommentToAssistant`), `src/pages/discovery/components/assistantAnswers.ts` (`shownByCommentReply`)

#### Demo guests keep their transcript only in the panel

Demo guests share one identity, so each send starts an independent turn on the server, and the transcript goes away when the guest leaves the page.

Applies to: `src/pages/discovery/components/assistantPanel.tsx` (`demoMessages`)

#### A summary note marks where the history is cut

The messages above it reach the model only as the summary.

Applies to: `src/pages/discovery/components/assistantPanel.tsx` (`SummaryNote`)

#### A suggested request is sent at once

Choosing one sends it, as initial-visual does (decision #267-2); to fill the request field instead, call `setDraft`. Only requests the assistant can carry out are suggested, because others would be refused (decision #267-1).

Applies to: `src/pages/discovery/components/assistantPanel.tsx` (`chooseSuggestion`), `src/pages/discovery/components/suggestedRequests.tsx` (`SUGGESTED_REQUESTS`)

#### The assistant mode is stored per person

«Opções» chooses what the assistant does when it wants to change data (PRD story 45). The mode is stored on the server, so it survives a reload. The choice is held in component state, so the radio is checked when the click ends; a value arriving later would first flash back.

Applies to: `src/pages/discovery/components/assistantOptions.tsx` (`AssistantOptions`)
