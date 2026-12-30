# Health and static routes

Prumod exposes a readiness endpoint (`/healthz`), public legal routes (`/privacy`, `/terms`), and the root shell (`/`) that verify the compiled Worker and database connection are serving correctly.

## Sub-features

- `HLTH-01`: `GET /healthz` returns HTTP `200` and JSON `{"status":"ready"}` when PostgreSQL is reachable.
- `HLTH-02`: `GET /` returns HTTP `200` and renders the app shell without server errors.
- `HLTH-03`: `GET /privacy` and `GET /terms` return HTTP `200` and load without authentication.

## How to get to it (user POV)

- Open `<origin>/` in a browser.
- Open `<origin>/privacy` or `<origin>/terms` in a browser.
- Request `<origin>/healthz` directly from an uptime check or curl.

## Driving it with curl and Playwright

Preconditions: `verify.mjs launch <run-id>` succeeded and `doctor <run-id>` returned `"ok": true`.

- Check readiness: run `curl -sS -D - "<origin>/healthz" | tee "$EVIDENCE/healthz.txt"` and expect HTTP `200` and `{"status":"ready"}`.
- Check root shell: run `curl -sS -o "$EVIDENCE/root.html" -w "%{http_code}\n" "<origin>/"` and expect `200`.
- Check legal routes: run `for p in /privacy /terms; do curl -sS -o /dev/null -w "$p %{http_code}\n" "<origin>$p"; done | tee "$EVIDENCE/static-routes.txt"` and expect `200` for both.
- Check browser render of `/`: open `<origin>/` in headless Chromium, wait for network idle, verify either the sign-in button (`Entrar com Google`) or guest panel is visible, and save a screenshot and ARIA snapshot to `$EVIDENCE/`.

## Gotchas

- `GET /healthz` checks database readiness; it passes on a fresh empty-of-lotes DB as long as `company` is seeded and migrations ran.
- Do not confuse `GET /` returning `200` with the client-side `getMyAccess` / `getSignInOptions` calls succeeding; always check the rendered browser state or console errors too.
