# Company profile

The company profile page (`/empresa`) lets approved users inspect the company location and update the search radius and alvará categories that govern Discovery.

## Sub-features

- `COMP-01`: Renders company name, address/location (read-only), search radius, and alvará categories under title `Prumod | Perfil da empresa`.
- `COMP-02`: Saving a new radius updates persisted company state and immediately changes which lotes appear on `/`.
- `COMP-03`: Unauthenticated, unapproved, or foreign-Origin mutations are refused (`401` / `403`).

## How to get to it (user POV)

- Navigate to `<origin>/empresa` directly or via the company profile link in Discovery.

## Driving it with Playwright

Preconditions: `verify.mjs launch <run-id>` succeeded, `doctor <run-id>` returned `"ok": true`, and an approved user session exists.

- Open profile: navigate to `<origin>/empresa`, verify page title `Prumod | Perfil da empresa` and `Prumod de teste` details, and capture screenshot + ARIA snapshot.
- Update radius: change the radius field, submit, reload `<origin>/empresa`, and verify the new radius persists both in the UI and via a read-only `SELECT` on the `company` table in `databaseName`.
- Exercise full contract including refusals: run `bun run test:browser -- features/company/update-the-company-profile.feature`.

## Gotchas

- Company location (`latitude`, `longitude`, `locationLabel`) is read-only in the UI; changing it requires updating the seed or database.
- Verify mutations against both the reloaded UI and PostgreSQL, not just the immediate toast or form state.
