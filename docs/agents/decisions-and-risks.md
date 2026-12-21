# Architectural hardening decisions and risks

Dates: 2026-12-19 (wave 1 implemented), 2026-12-21 (wave 1 completed and verified)
Baseline: `4626dd8147e24541bcac538558d831bb59b24e49` (equal to `origin/main` on 2026-12-21)

Scope delivered: wave 1 of [architecture-hardening-map.md](architecture-hardening-map.md), access administration. Waves 2–4 of that map were not started.

## Confirmed bugs fixed

- **Lost access updates.** `ChangeAccessUseCase` read a row, changed it in memory, and saved by user id without a predicate, so two tabs, a retry, or a double click could overwrite a newer decision silently. The write is now `AccessRepository.transitionStatus(userId, expectedStatus, nextStatus)`, a compare-and-swap that changes only `status` and the legacy `approved` column. A loser that finds the row already in its requested status succeeds, which makes duplicate identical requests idempotent. Any other loser gets `AccessChangedConcurrently` (HTTP 409). Regression tests: `changeAccess.useCase.test.ts` (concurrent approve/revoke, duplicate approve) and the repository contract (both adapters).
- **Guest sign-in wrote without a predicate.** It used the same unconditional save, so a change landing between its read and its write was overwritten silently. Guest replacement and administrator demotion now use `replaceIfCurrent(current, next)`, a full-row compare-and-swap, which closes that read-to-write window. Signing in as a guest still deliberately re-approves a guest an administrator revoked earlier: that is the guest flow's purpose, not a race. The Drizzle adapter maps the partial unique index violation (`23505`, bare or as the `cause` of Drizzle's `DrizzleQueryError`) to `false`. Regression tests: `signInAsGuest.useCase.test.ts` and the contract test "does not promote a second administrator".
- **Guest administrator handover could leave zero administrators.** The demotion of the previous administrator committed before the guest's own grant. When the grant lost a race, the request failed with the demotion still in place. A failed grant, whether it returns a conflict or throws, now restores the demotion. The restore is itself a compare-and-swap, so it yields if someone else changed that row or took the administrator slot. Regression tests: "restores the demoted administrator when the guest grant then loses its race" and "…when the guest grant throws". Scope: local development only, because read-only stages offer no administrator guest.
- **Stale access list.** A late `listPeople` response could replace a newer one. `manageAccess.ts` is now a pure, total reducer with a monotonic `requestGen`, and the panel drops older responses and failures. Regression tests: reducer tests and the StrictMode out-of-order lifecycle test.
- **Concurrent double submit.** A synchronous in-flight ref rejects a second click before React re-renders, and the buttons are disabled while a change is pending. Regression test: "guards a double click before React re-renders". It sends two clicks inside one `act`, fails when the ref guard is removed, and asserts the disabled button.
- **Missing `ok` import** (found 2026-12-21). The idempotent duplicate path in `changeAccess.useCase.ts` called `ok` without importing it and would have thrown `ReferenceError` at runtime. It was caught by the new duplicate-approve test and by `bun run typecheck`.
- **Failed change message erased** (found 2026-12-21, introduced by the first wave-1 draft). The panel always refreshes after a change. The first draft's `loadSucceeded` cleared the shared `message`, so a refused change's alert disappeared at once. The change outcome (`idle | pending | failed`) now lives apart from the load lifecycle, and `manageAccessMessage` derives the alert. When both the change and its refresh fail, one combined message reports both. Regression tests: "keeps a failed change visible through the refresh that follows it" and the "shows a failed change" component test.

Every guard above was mutation-checked on 2026-12-21. Removing any of the following makes at least one named test fail: the in-flight ref, the unmount guard on refresh, either `requestGen` comparison, the demotion restore (result path or throw path), the idempotent re-read, or the separation of change failure from refresh. The cold review repeated most of these checks independently.

## Structural and DRY cleanups

- `AccessRepository.save` was removed and has no remaining callers. Its two replacements state their predicates in their signatures.
- `ManageAccess` moved from `access.page.tsx` into `manageAccessPanel.tsx`, with its server functions injected. The page keeps a small container that wires `listPeople`, `changeAccess`, and the stage's `readOnly` option.
- Shared class tokens moved to `accessStyles.ts`. The page and the panel import them, which removes the page→panel style dependency and the local aliases.
- `SignInAsGuestUseCase` is split into demote, grant, and restore steps, with one optional demotion (the index allows one administrator). Two redundant checks were dropped, because the one-administrator index and the final read-back already decide those outcomes: the re-read after a failed replace, and the "another administrator remains" query after a lost demotion.

## Behavior changes requiring sign-off, and deferred items

- **New HTTP 409 responses.** These are additions, not unchanged shapes. `changeAccess` answers 409 `{ error: "O acesso foi alterado entretanto." }` when another change won. `signInAsGuest` answers 409 `{ error: "O acesso de convidado foi alterado entretanto." }` where it used to throw (500). Both clients show their existing generic failure text. First committed transition wins.
- **Actor not re-checked at commit (pre-existing).** The acting administrator's own access is read once per request and is not part of the target's compare-and-swap. A concurrent demotion or revocation of that administrator does not fail the write. "Only an approved administrator changes access" holds at the read, not at the commit. Closing it needs a transaction or a joined predicate. Deferred.
- **Guest session survives a 409 (pre-existing).** `signInGuest` sets the session cookie before the use case runs. A conflict (formerly a 500) leaves the browser signed in as the guest while the UI reports failure. Local development and read-only stages only. Deferred.
- **No retry control after a failed first list load (pre-existing).** The administrator must reload the page. Deferred.
- **Guest restore is best effort.** If the demoted row changes again between demotion and restore, the restore yields and the installation can still have no administrator. Local development only. Deferred.
- **Formal verification not done.** `java`, `lean`, `lake` and `elan` are not installed, so no TLA+ or Lean artifacts exist and no model-sync or tables-drift ratchet was added. No `fast-check` property suite was added either. Coverage is example-based unit, component, and contract tests.
- **CI ratchets not added.** The non-owner access-status-write linter proposed in the map is not implemented.
- No database migration, deployment configuration, or CI workflow changed.

## Reviews

- 2026-12-19: two cold reviews of intermediate diffs. Both are now marked superseded: [access-hardening-review.md](access-hardening-review.md) and [access-hardening-review-native.md](access-hardening-review-native.md).
- 2026-12-21: a cold, read-only review (Opus 5.5) of the final diff found 0 high, 0 medium, 4 low, and 5 nit findings. All but one were addressed: the throw-path restore, the redundant guest check, the doc wording, the combined failure message, the dead unmount checks, the disabled-button assertion, the single demotion, and the map banner. One nit was declined: reusing the use case's `AccessAction` type in the page breaks the `lint:boundaries` rule that pages import only controllers, so the panel keeps a one-line local union. That reviewer could not run the Drizzle contract test because Docker had run out of network address pools.
