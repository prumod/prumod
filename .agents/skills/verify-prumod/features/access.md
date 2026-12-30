# Access and sign-in

Prumod gates discovery and company data behind authentication and approved access. Signed-out visitors see Google sign-in (and guest options on development, testing, or demo stages).

## Sub-features

- `ACC-01`: Signed-out visitors on `/` see `Entrar com Google` (when Google auth is configured).
- `ACC-02`: `development`, `testing`, and `demo` stages expose guest sign-in buttons and honor `READ_ONLY` where configured.
- `ACC-03`: Administrators can approve or revoke pending accounts from the access management panel.
- `ACC-04`: Invalid or unauthenticated API calls return `401` / `403`.

## How to get to it (user POV)

- Open `<origin>/` while signed out.
- Use `Entrar com Google` or (on guest-enabled stages) the guest role buttons.
- After signing in as an administrator, open the access management panel on `/`.

## Driving it with Playwright

Preconditions: `verify.mjs launch <run-id>` succeeded (`--stage=test` for fake Google auth, or `--stage=demo` / `--stage=testing` for read-only guest stages) and `doctor <run-id>` returned `"ok": true`.

- Verify signed-out landing: open `<origin>/` and assert `page.getByRole("button", { name: "Entrar com Google" })` is visible; save ARIA snapshot and screenshot to `$EVIDENCE/`.
- Sign in via test auth: use `signInWithFakeGoogle` and `addSessionCookies` from `apps/web/tests/support/testAuth.ts` with the run's `<origin>`, reload `<origin>/`, and assert the discovery view or pending-access message renders.
- Exercise full approval/revocation flows: run `bun run test:browser -- --grep "access"` or bind scenarios from `features/access/*.feature`.

## Gotchas

- `APP_ENV=test` disables guest sign-in buttons; pass `--stage=development`, `--stage=testing`, or `--stage=demo` to `verify.mjs launch` when testing guest access.
- Fake Google ID tokens work only when `APP_ENV=test` and `GOOGLE_TEST_ID_TOKEN_SECRET` is set; issuer, audience, and expiry checks remain active.
- `testing` and `demo` stages omit Google credentials and run with `READ_ONLY=true`.
