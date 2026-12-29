# Discovery

Discovery (`/`) is the primary workspace where approved users view public-works lotes within their company's search radius, filter and sort them, select 2–4 lotes to compare, and open a concurso consulta panel.

## Sub-features

- `DISC-01`: Lists lotes within the company's search radius grouped by concurso with rounded distances.
- `DISC-02`: Filters by distance, publication date, deadline, estado, valor, entidade adjudicante, alvará categoria, and places tree/map.
- `DISC-03`: Selects lotes and opens side-by-side comparison (`Comparar aceita 2 a 4 lotes`).
- `DISC-04`: Opens a concurso consulta panel and allows manual categoria overrides per company.

## How to get to it (user POV)

- Sign in as an approved user and open `<origin>/`.
- Use the filter controls, places filter, lote rows, selection bar, comparison panel, and consulta panel.

## Driving it with Playwright

Preconditions: `verify.mjs launch <run-id>` succeeded, `doctor <run-id>` returned `"ok": true`, and an approved user session exists with seeded lotes in `databaseName`.

- Verify baseline discovery table: navigate to `<origin>/`, confirm the search profile header for `Prumod de teste` is visible, and capture screenshot + ARIA snapshot.
- Exercise filters, sorting, selection, comparison, and consulta: run `bun run test:browser -- features/discovery/*.feature` or seed specific concursos/lotes into `testDatabaseUrl` / `databaseName` (following `apps/web/tests/acceptance/e2e/discovery.steps.ts`).
- Check side effects after a manual categoria override by reloading `<origin>/` and verifying the persisted value appears in both the table and consulta.

## Gotchas

- `verify.mjs launch` seeds only `Prumod de teste` (Leiria, 50 km radius) and no concursos/lotes; journeys expecting lote rows must seed them or report the missing seed precondition.
- The default estado filter (`Aberto`) hides closed or awarded lotes unless explicitly changed.
- `apps/web/src/routes/index.tsx` strips default search params from the URL; assert visible table state and non-default params rather than expecting defaults in `location.search`.
