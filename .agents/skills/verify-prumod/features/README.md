# Prumod verification map

This directory is the maintained source for verifying the user-facing behavior of the Prumod web application (`apps/web`). Read this index before driving the app, then follow the matching feature file.

## Baseline preconditions

- Build the Worker (`bun run build`) and launch an isolated stack with `node .agents/skills/verify-prumod/helpers/verify.mjs launch <run-id>`.
- Run `node .agents/skills/verify-prumod/helpers/verify.mjs doctor <run-id>` and require `"ok": true`.
- The baseline database is cloned from `prumod_test_template` with `Prumod de teste` seeded (Leiria, 50 km radius) and zero collected concursos/lotes unless a test seeds them.
- Never drive an instance not started by your verification run.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names (Portuguese UI copy) over CSS selectors or DOM positions.
- Keep quoted names, routes, and flags unchanged.
- Do not remove proof artifacts in `evidenceDir` during cleanup.

## Proof and skip reporting

- Capture the action and the resulting state, not only the final screen.
- UI proof includes an ARIA snapshot or screenshot plus the visible URL/heading.
- API proof includes the command, HTTP status code, and response body.
- Mutation proof includes a read-only second view of the persisted database row or reload persistence.
- Report any unreachable path with the attempted command and unmet precondition.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing user-visible behavior, followed by exactly four H2 sections in this order:

1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with <harness>` (starts with `Preconditions:`)
4. `Gotchas`

## Features

- [Health and static routes](./health-and-static.md) covers `/healthz`, `/privacy`, `/terms`, and `/` boot check.
- [Access and sign-in](./access.md) covers signed-out landing, Google sign-in, guest/read-only stages, and access approval.
- [Discovery](./discovery.md) covers the lote table within radius, filters, sorting, selection, comparison, and concurso consulta.
- [Company profile](./company-profile.md) covers `/empresa`, radius updates, and alvará categories.
- [Assistant](./assistant.md) covers the discovery assistant panel, view changes, data-change confirmations, comments, and citations.
