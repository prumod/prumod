# Collector: decisions recorded in code

## Status

Accepted

## Context

These decisions were written as code comments until comments were banned ([ADR 0012](0012-no-code-comments.md)). Each entry keeps the reason a reader cannot get from the code, and names where it applies.

## Decisions

### The job's log carries no anúncio content

The job's log is public, and an error's message can quote the environment, anúncio content or SQL parameters. The `collection_failed` event carries only the event name, a reason from a closed list and, for an unexpected error, its class name and SQLSTATE: never anúncio content, links, messages, SQL parameters or credentials. A thrown value that is not an `Error` adds nothing. `main` never throws, and it handles `uncaughtException` and `unhandledRejection` because Bun would print the message of an error that escapes. A replay is reported as one content-free JSON line. pdf.js is set to errors only, because its warnings go to the console.

Applies to: `apps/collector/src/main.ts` (`main`), `apps/collector/src/modules/recolha/domain/collectionFailed.ts` (`collectionFailedEvent`), `apps/collector/src/modules/recolha/useCases/collectAnuncios/runRecolha.ts` (`runRecolha`), `apps/collector/src/modules/recolha/useCases/collectAnuncios/runReplay.ts` (`runReplay`), `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/DiarioDaRepublicaSource.ts`, `apps/collector/tests/typical/main.test.ts`, `apps/collector/tests/support/alerts.ts` (`alertSchema`), `apps/collector/tests/acceptance/empreitadas-only.feature.test.ts`

### The time limits fit the job's 30 minutes

The feed takes at most 13 minutes (three 60 s attempts and two 5 min waits, design [#154](https://github.com/prumod/prumod/issues/154)). A PDF answers in about a second; one that keeps failing takes at most 66 s (three 20 s attempts, 2 s and 4 s waits), or 120 s when a `Retry-After` asks for the longest waits of 30 s each. A job stopped by its timeout reads «falhou», and the next hour's run goes on from the items already stored.

Applies to: `apps/collector/src/compositionRoot.ts`, `apps/collector/src/main.ts` (`FEED_RETRY_DELAY_MS`), `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/DiarioDaRepublicaSource.ts` (`DiarioDaRepublicaSourceConfig`)

### The Diário da República is read sparingly and only on its own origin

The User-Agent names the project and its public repository, and nothing about who runs it. The collector pauses before each PDF request after the first. Only a 429, a 5xx, a dropped connection or a timeout is tried again; the wait doubles, or follows `Retry-After` up to 30 s, and a PDF that fails on every attempt is left for the next run. Redirects are followed at most three times and only within the feed's origin. Another answer, another origin or too many bytes is permanent at once. The request's timeout signal also ends a body that is still arriving. Production reads `https://files.diariodarepublica.pt/rss/serie2&parte=l.xml`.

Applies to: `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/DiarioDaRepublicaSource.ts` (`userAgent`, `getWithin`, `retryAfterMs`, `downloadPdf`)

### Nothing of the PDF is kept, and the authors are left out

Each anúncio is read from its PDF, of which only the text is read and nothing is kept; the anúncio keeps the PDF's link. Section 28 names the anúncio's authors, so it is removed from the text (design [#182](https://github.com/prumod/prumod/issues/182)). A `lastError` is a short code, never anúncio content.

Applies to: `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/DiarioDaRepublicaSource.ts` (`DiarioDaRepublicaSource`), `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/anuncioText.ts` (`textoWithoutAuthors`), `apps/collector/src/modules/recolha/domain/anuncio.ts`, `apps/collector/src/modules/recolha/domain/recolha.readModel.ts`

### The feed is read with a conditional GET, confirmed only after the items are stored

The RSS items carry a title, a description and the PDF link, with no date or guid (design [#154](https://github.com/prumod/prumod/issues/154)). The channel's description names the day, as in «Diário do Dia - Série II - Parte L - 2026-12-02», and the IdIncm is the PDF's file name. Every item must link to a PDF on the feed's own origin. An unchanged feed costs one 304 and lists no items, so the cursor also keeps the day it listed. `confirm` is called once every item is stored, so a run that fails before it sees the same items again.

Applies to: `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/feed.ts` (`parseFeed`), `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/anuncio.source.ts` (`AnuncioSource`, `FeedListing`), `apps/collector/src/modules/recolha/infra/outgoing/drizzle/feedCursorTable.ts`, `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/FixtureAnuncioSource.ts`

### The source reports problems as results

`listToday` throws `FeedUnavailable` when the source cannot be reached. `read` never throws for an item it cannot read: that is an `unreadable` result, and an item it cannot fetch this time is `unavailable`.

Applies to: `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/anuncio.source.ts` (`AnuncioSource`, `AnuncioRead`)

### The parser follows the headings of Portaria n.º 318-A/2023, Anexo I

The text is the one unpdf extracts from a 2.ª série, Parte L anúncio, and the fixtures in `apps/collector/tests/fixtures/diarioDaRepublica` show the shapes it handles. Only the listed section titles are headings, and sections come in increasing order, so a capitalised numbered list inside a section («9 - ARRANJOS EXTERIORES» in section 6) is that section's text and never reopens one. A section whose title is missing from the list is read as the previous section's text, which the parser does not read past its first labelled values. Each page adds furniture (series, number, date, entidade, page number, repeated anúncio line, footer) that is dropped. The question «Procedimento com lotes? Sim» has no colon.

Applies to: `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/anuncioText.ts` (`sectionTitles`, `numberedLines`, `withoutPageFurniture`)

### Only known shapes are read without «Tipo de Contrato Principal»

Such a text is a hasta pública (a sale) or a free-form anúncio with no numbered template, such as CP's «Não é aplicável a parte II do Código dos Contratos Públicos». A free-form one that names an empreitada is stored with only what it prints: its entidade from the capitals line of the page furniture, its NIPC from the «Entidade contraente» sentence, its text up to the last printed sentence (signatures follow), its price if in euros, and a deadline only if it prints one calendar date, taken as the end of that Lisbon day. It prints no place, so the lote reads «Localização desconhecida». Anything else stays unreadable, so a real format change still alerts.

Applies to: `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/anuncioText.ts` (`parseWithoutContractType`, `freeFormEntidade`, `freeFormDeadlineOf`, `freeFormCentsOf`, `freeFormTexto`)

### A value that cannot be stored as printed makes the anúncio unreadable

An empreitada with a NUL character, an impossible date or a repeated lote stays «por ler». The limits are the column types: smallint, integer and a safe bigint. A contract other than an empreitada de obras públicas is kept only as its id. A prazo stated in another unit, such as «12 MESES», and a deadline in another shape read as null.

Applies to: `apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/anuncioText.ts` (`parseAnuncioText`, `daysOf`, `deadlineOf`)

### What the anúncio's fields mean

The IdIncm identifies an anúncio; `numero` is as in «28442/2026»; the publication date is a Lisbon calendar date. A lote's `numero` is the k of «LOT-000k», 1 for the implicit lote of a concurso without lotes; `valorCents` is «Preço base s/IVA»; `cpv` is the 8 digits of «Vocabulário Principal»; `locais` has one entry per printed place of section 9; `prazoExecucaoDias` is section 10 in days. `motivo` and `descricaoAlteracoes` come from section 29 and are null for an original. `nipcRaw` is section 1, field 1.3, as printed; `titulo` is «Designação do contrato»; `deadline` is «Prazo para apresentação das propostas». Each value is null when the anúncio does not state it.

Applies to: `apps/collector/src/modules/recolha/domain/anuncio.ts` (`PrintedLocal`, `ParsedLote`, `ParsedAnuncio`)

### Lisbon wall times have one rule at the clock changes

At the autumn change the earlier of the two instants wins, so the larger offset is tried first. A time skipped in spring moves one hour forward. A time no clock shows, such as 31 February or 24:00, is `InvalidLisbonWallTime`.

Applies to: `apps/collector/src/modules/recolha/domain/clock.ts` (`lisbonWallTime`)

### A concurso changes only through the collector and is never deleted

Only the collector changes a concurso, through its own methods, and its repository has no delete.

Applies to: `apps/collector/src/modules/recolha/domain/Concurso.entity.ts` (`Concurso`), `apps/collector/src/modules/recolha/repos/concurso/concurso.repository.ts` (`ConcursoRepository`)

### The chain head gives the concurso its data

The chain head is the anúncio no other anúncio alters; two alterações of one anúncio leave two heads and the latest published wins. An anúncio the concurso already holds changes nothing, unless it was known only from an alteração's header (number and date only, no link and no collection date), in which case it gains its link. An anúncio that is not the head, such as a late original, adds provenance and replaces nothing. A matched lote keeps its id and takes the head's data, a number the head lacks keeps its lote, and a new number adds one; each of the last two changes sets «lotes alterados». A lote's id never changes ([ADR 0003](0003-a-lote-lasts-across-alteracoes.md)). An alteração whose altered anúncio is not held opens the concurso, with the altered one as a header entry.

Applies to: `apps/collector/src/modules/recolha/domain/Concurso.entity.ts` (`Anuncio`, `chainHead`, `fromFirstAnuncio`, `applyAnuncio`)

### IdIncm is compared as a number

The IdIncm is a number written as text, and 99999 comes before 100000.

Applies to: `apps/collector/src/modules/recolha/domain/Concurso.entity.ts`, `apps/collector/src/modules/recolha/repos/concurso/DrizzleConcursoRepository.ts`

### Null categoria, place and point have set meanings

A null `categoriaCpv` is «Por classificar», also for a lote without a CPV, whatever the table says. A `placeId` is null exactly for «Vários locais» and «Localização desconhecida». A point is null for «Todo o distrito», «Todo o país» and those two. `pointApproximate` («≈») means the concelho's point stands in for a freguesia the catalogue does not know.

Applies to: `apps/collector/src/modules/recolha/domain/lotePlace.ts` (`LotePlace`, `placeLote`), `apps/collector/src/modules/recolha/domain/cpvTable.ts` (`categoriaOf`), `apps/collector/src/modules/recolha/repos/concurso/DrizzleConcursoRepository.ts`

### An entidade without a NIPC is matched by its normalised designação

The NIPC is null when the anúncio prints none or a malformed one, and `nipcFlag` also marks one that fails the mod-11 check. Without a NIPC the match key is the designação with whitespace collapsed (design [#209](https://github.com/prumod/prumod/issues/209)). An existing entidade keeps its key and takes the new names.

Applies to: `apps/collector/src/modules/recolha/domain/entidadeAdjudicante.readModel.ts`, `apps/collector/src/modules/recolha/repos/concurso/concurso.repository.ts` (`findEntidade`), `apps/collector/src/modules/recolha/repos/concurso/InMemoryConcursoRepositorySpy.ts`

### A changed CPV table recomputes the categorias in the same batch as its hash

The stored hash is the SHA-256 of the prefixes and their categorias, so a changed label leaves it as it was. When it differs, every lote's categoria is read again and the categorias and the hash go in one batch, so they never disagree (design [#205](https://github.com/prumod/prumod/issues/205)). A company's manual categoria lives in a table this repository never writes. The recompute is the first work of a run, after the date reads «falhou» and before anything new is stored.

Applies to: `apps/collector/src/modules/recolha/domain/cpvTable.ts` (`CpvTable`), `apps/collector/src/modules/recolha/useCases/collectAnuncios/categoriaRecompute.ts` (`CategoriaRecomputeService`), `apps/collector/src/modules/recolha/useCases/collectAnuncios/collectAnuncios.useCase.ts`, `apps/collector/src/modules/recolha/repos/concurso/concurso.repository.ts` (`recomputeCategoriasCpv`), `apps/collector/src/modules/recolha/infra/outgoing/drizzle/cpvTableStateTable.ts`

### A run that stops halfway reads «falhou»

The run marks the date failed when it starts, before it lists the feed when the date already has a row, and records «ok» only when it ends. Without a row for today none is created before the listing, because the feed may still list an earlier day and the collector cannot delete a row. `start` keeps the count. `recordRun` creates the row when missing, and an item is saved only after its date's row exists. Only a finished run may record «ok», and an event a phase does not accept is a broken invariant that throws. `closedAt` is set when a run sees the feed on a later day.

Applies to: `apps/collector/src/modules/recolha/useCases/collectAnuncios/collectAnuncios.useCase.ts` (`CollectAnunciosUseCase`), `apps/collector/src/modules/recolha/domain/collectionRun.ts` (`CollectionRun`), `apps/collector/src/modules/recolha/repos/recolha/recolha.repository.ts` (`start`, `saveItem`), `apps/collector/src/modules/recolha/repos/recolha/recolha.repository.contract.test.ts`, `apps/collector/src/modules/recolha/domain/recolha.readModel.ts`

### One bad item does not block a day

Each item is one write batch: the concurso with its entidade, anúncio, lotes and item record. An item whose data the database refuses stays «por ler» and the run goes on. An item the source cannot fetch stays unrecorded; the run stores the others, then fails. Every empreitada anúncio is merged, so a «por ler» item means the source's format changed or the database refused the data, and the date fails until the item is read again ([#310](https://github.com/prumod/prumod/issues/310)). (PRD [#104](https://github.com/prumod/prumod/issues/104) story 5, rule 11.)

Applies to: `apps/collector/src/modules/recolha/useCases/collectAnuncios/collectAnuncios.useCase.ts` (`CollectAnunciosUseCase`), `apps/collector/src/modules/recolha/domain/collectionRun.ts`

### A conflict fails the run unless another run already stored the anúncio

A conflict while joining means another run changed the concurso, so the run fails and reads the item again next time. When opening a concurso, the anúncio is looked up again: if another run stored it first, it is collected. A stored reason keeps only the SQLSTATE and never quotes the anúncio.

Applies to: `apps/collector/src/modules/recolha/useCases/collectAnuncios/anuncioStore.ts` (`AnuncioStore`)

### An anúncio that bridges two concursos stays «por ler»

Joining an anúncio's own concurso with the concurso of the anúncio it alters would need one deleted, which the repository cannot do. An operator decides what to do, and the run goes on with the other items.

Applies to: `apps/collector/src/modules/recolha/useCases/collectAnuncios/anuncioStore.ts` (`AnuncioBridgesConcursos`)

### The replay counts each date as it goes

The replay reads every «por ler» item, oldest first (by date, then IdIncm), and stores it as the hourly run does. A date's items are together, so its count is refreshed as soon as they are stored and a later failure leaves the earlier dates right. The count is not in the items' batches, so the replay first recounts the dates a stopped replay left wrong. A date's last outcome and run time stay. The result is ok only when no item is left «por ler».

Applies to: `apps/collector/src/modules/recolha/useCases/collectAnuncios/replayUnread.useCase.ts` (`ReplayUnreadUseCase`), `apps/collector/src/modules/recolha/repos/recolha/recolha.repository.ts` (`listPorLer`, `staleCountDates`)

### The recolha stores every concurso, whatever its distance

The web app applies the company's search radius.

Applies to: `apps/collector/tests/acceptance/alteracoes-and-warnings.feature.test.ts`

### A batch is all or nothing, and its errors never quote the data

Repositories queue writes on a `WriteBatch`, reads do not see them, and the Neon adapter sends them as one HTTP batch, which is one transaction. `WriteRejected` is only for SQLSTATEs that the stored values alone cause, such as an untranslatable character (22021, 22P05), a number out of range (22003), a bad date (22007), a CHECK (23514), too long a text (22001) or an unreadable value (22P02). `WriteConflict` is a key that already exists (23505): another run or a defect. Any other error, such as a missing column, grant or foreign key, a timeout or a lost connection, is thrown on and fails the run. The driver's error quotes the statement and its parameters, so both classes keep only the SQLSTATE. A repeated lote number is unreadable to the parser, so only a defect reaches the database with it, and that is a conflict.

Applies to: `apps/collector/src/modules/recolha/domain/writeBatch.unitOfWork.ts` (`WriteBatch`, `WriteRejected`, `WriteConflict`), `apps/collector/src/modules/recolha/infra/outgoing/writeBatch/NeonWriteBatches.ts` (`rejectedData`, `NeonWriteBatch`), `apps/collector/src/modules/recolha/repos/concurso/concurso.repository.contract.test.ts`

### The current anúncio moves in two statements

Only what changed is written. The partial unique key allows one current anúncio per concurso, so the one that stops being current is written first.

Applies to: `apps/collector/src/modules/recolha/repos/concurso/DrizzleConcursoRepository.ts` (`save`)

### The in-memory adapters behave as the Drizzle ones

Contract tests run each pair on the disposable database, connected as `cairn_collector`. The in-memory batch applies its writes in order and undoes them all when one throws. The in-memory concurso repository refuses what PostgreSQL refuses: a NUL in text and each unique key, including one current anúncio per concurso.

Applies to: `apps/collector/src/modules/recolha/repos/concurso/concurso.repository.contract.test.ts`, `apps/collector/src/modules/recolha/repos/cpvTableState/cpvTableState.repository.contract.test.ts`, `apps/collector/src/modules/recolha/repos/recolha/recolha.repository.contract.test.ts`, `apps/collector/src/modules/recolha/repos/concurso/InMemoryConcursoRepositorySpy.ts` (`rejectedBy`), `apps/collector/src/modules/recolha/infra/outgoing/writeBatch/InMemoryWriteBatchesSpy.ts`, `apps/collector/tests/acceptance/empreitadas-only.feature.test.ts`

### A schema behind the code writes nothing

Any migration of the checkout that the database has not applied stops the run with `schemaBehind` before it writes. The deploy (Alchemy's Neon.Project) journals in `public.__alchemy_migrations`; drizzle's migrator (test fixtures, `bun run dev:db`) journals in `drizzle.__drizzle_migrations`. Both keep the folder name in `name`, and Alchemy may keep `<folder>/migration.sql`. A journal created after the roles migration has no grant for the collector and counts as absent, so it fails as `schemaBehind`, not on a permission error. `to_regclass` fails without USAGE on the schema, so the schema is checked first.

Applies to: `apps/collector/src/main.ts` (`main`), `apps/collector/src/modules/recolha/infra/outgoing/drizzle/unappliedMigrations.ts` (`appliedNames`, `unappliedMigrations`)

### Every table's grants to the program roles are listed in a test

The grants read from the migrated database must equal the design's list (design «Data model», Database roles), also on a database the deploy migrates, whose journal table exists before any migration. A new table is added to a list and granted explicitly by its migration. `conversation_summary` is written by the web app and deleted only by the cascade of its message. The assistant reads only the listed columns and writes nothing on that path. `cairn_assistant` is NOINHERIT, so it takes no privilege from a role it is a member of. The roles are shared by the whole cluster and test databases give them a login, so NOLOGIN is checked by running the migration's role statement under fresh names.

Applies to: `apps/collector/tests/typical/grants.test.ts`

### Disposable test databases go through the local Neon proxy

They need the PostgreSQL test wrapper (`TEST_DATABASE_URL`, `TEST_NEON_PORT`, `TEST_TEMPLATE_DATABASE`), which gives the program roles a login and a local test password. With the default migrations and no `prepare` hook the database clones the migrated template; otherwise it starts empty and migrates. `DROP DATABASE … WITH (FORCE)` ends the pools' connections, so those errors are ignored.

Applies to: `apps/collector/tests/support/disposableDatabase.ts` (`createDisposableDatabase`)

### Test anúncios are real public ones

Fixtures are real public anúncios of the Diário da República (`apps/collector/tests/fixtures/diarioDaRepublica/README.md`), including originals with their alterações; the scenario defaults are anúncio n.º 28442/2026. A fixture served under another number gets its IdIncm from that number the same way in the fixture source and in the controlled server. The controlled server builds plain PDFs in Helvetica with WinAnsi encoding, which covers the Portuguese letters; a character outside Latin-1 becomes «?».

Applies to: `apps/collector/tests/support/anuncios.ts` (`idIncmOf`), `apps/collector/tests/support/realAnuncios.ts` (`realTextAs`), `apps/collector/tests/support/textPdf.ts`

### Repository and use case return types are checked for the collector too

The rule and its reasons are in [ADR 0009](0009-test-support-decisions.md) (decisions 7 and 8). The inventory of repository interfaces is written by hand, so the test also searches the sources for any it misses. A type's name is not visible to the compiler, so the test reads its own `AssertRepository` lines to check the `ReadModel` suffix.

Applies to: `apps/collector/tests/typical/repositoryReturnTypes.test.ts`, `apps/collector/tests/typical/useCaseReturnTypes.test.ts`
