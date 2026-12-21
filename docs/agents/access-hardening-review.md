# Cold independent review: access hardening wave

> **Superseded (2026-12-21).** This review predates the final wave-1 changes. Findings 1 (no demotion rollback), 2 (`transitionStatus` signature), 3 (409 for duplicate identical changes), 5 (non-discriminating lifecycle tests) and 6 (aliases, duplicate import) are resolved; finding 4 (actor not re-checked at commit) is recorded as deferred in [decisions-and-risks.md](decisions-and-risks.md). Line numbers below refer to the earlier diff.

Date: 2026-12-19
Scope: the uncommitted diff on `t3/architectural-hardening-formal-verification` (10 modified, 9 new files). Read-only. I did not read `access-hardening-review-native.md` before forming these findings.

Finding count: **6** (0 high, 1 medium, 5 low/nit).

## Verified, no defect found

- `ChangeAccessUseCase` → `transitionStatus` is predicated on the observed status in both adapters. Drizzle writes `status` and the legacy `approved` column together (`DrizzleAccessRepository.server.ts:84-92`). The in-memory adapter derives `approved` from `status`, so the two agree. No remaining caller of the removed `save` (grep across `apps` and `packages`).
- `changeAccessStatusOf` stays exhaustive over `ChangeAccessRefusal`. The 409 is consistent with the existing `{ error }` body and `no-store` header.
- ManageAccess generation token: the `useRef` counter increments synchronously. The reducer compares against `state.load.requestGen`, and dispatches are applied in order, so a stale `loadSucceeded` or `loadFailed` is dropped. StrictMode setup, cleanup, setup yields two loads, and the first is discarded by generation rather than by the `mounted` flag. After unmount, no refresh is started and nothing is dispatched. The in-flight ref is released in `finally` on every path.
- `tsc --noEmit` (apps/web) and `oxlint` on `pages/access` and `shared/modules/access` are clean. The 4 test files under `pages/access` and `useCases` pass (10 tests).

## Findings

### 1. [medium] Guest sign-in demotes other administrators before it knows the guest grant will succeed, with no rollback

`apps/web/src/shared/modules/access/useCases/signInAsGuest/signInAsGuest.useCase.ts:30-70`

The demotion of other administrators (lines 34-41) commits independently of the later guest `replaceIfCurrent`, `insertAccessIfAbsent` and final-read checks (lines 55-71). Every one of those later checks now returns `GuestAccessChangedConcurrently` (HTTP 409). They used to throw (500). In either case the earlier demotion stays committed.

- Failure scenario: dev stage has administrator A. Guest G signs in as administrator. A is demoted. G's `replaceIfCurrent` loses, for example to a concurrent second guest sign-in that took the administrator slot and then lost. The final check fails and G gets 409. The installation can now have zero administrators, and `signInGuest` has already created G's browser session. Nobody can approve anyone.
- Scope: local development only, because the administrator role is not available on read-only stages. Severity is medium rather than high for that reason.
- The CAS work protects each row but not the demote-then-promote sequence. Either perform it as one conditional step (swap the administrator flag in a transaction or single statement), or restore the demoted administrator on the failure paths. The test suite does not cover "demotion succeeded, guest grant failed".

### 2. [low] `transitionStatus(access, expectedStatus)` takes a full `Access` but honours only `status`

`apps/web/src/shared/modules/access/repos/access/access.repository.ts:13`; `DrizzleAccessRepository.server.ts:84-92`; `InMemoryAccessRepositorySpy.ts:68-81`

Both adapters ignore `administrator` and `companyId` on the argument (the contract test passes a random `companyId` to prove it, `access.repository.contract.test.ts:96`). The interface cannot say "status only", so a future caller who builds `Access` with the wrong `administrator` gets silent success. A signature of `(userId, expectedStatus, nextStatus)` states the contract and removes the test's trick. This also leaves two overlapping write primitives (`replaceIfCurrent` and `transitionStatus`) where the first is used only by guest sign-in.

### 3. [low] Two concurrent identical changes return 409 for the loser, though the target is already in the requested state

`apps/web/src/shared/modules/access/useCases/changeAccess/changeAccess.useCase.ts:48`

Two tabs both approve a revoked person. The second CAS (`status = 'revoked'`) fails, so the second request gets 409 "O acesso foi alterado entretanto." even though the end state is what the user asked for. `decisions-and-risks.md` records first-writer-wins and the generic UI message, so this is accepted behaviour. It is listed because the UI then shows "Não foi possível alterar o acesso." for what is effectively success. Treating "re-read the row, already in the requested status" as success would remove it.

### 4. [low, pre-existing] The actor's own access is not part of the CAS

`changeAccess.useCase.ts:35-48`; `transitionStatus` predicate

`dependencies.actor` is the `Access` loaded by `approvedContext` earlier in the request. A concurrent demotion or revocation of that administrator, for example by guest sign-in, does not fail the target write. The window is small and was not introduced here. It means the formal claim "only an approved administrator changes access" holds at the read of the actor, not at the commit of the write. The wave's docs should not say more than that.

### 5. [low] Two of the three new lifecycle tests do not discriminate the behaviour in their titles

`apps/web/src/pages/access/access.page.lifecycle.test.tsx:66` and `:84`

- "guards a double click before React re-renders" (line 84): RTL's `fireEvent` runs inside `act`, so React re-renders and the button is `disabled` before the second `fireEvent.click`. A disabled button does not fire `onClick`, so the test passes with the `changeInFlight` ref guard deleted. Nothing proves the ref guard.
- "does not dispatch a result after unmount" (line 66): React 18 and later turn a dispatch on an unmounted component into a no-op, so the test passes with the `mounted` guard removed. The assertion `queryByText("Ana")` is trivially true after unmount.
- There is also no component test for the change success → refresh path, the `changeFailed` message, or the "stale response before refresh starts" interleaving. The reducer tests cover these only as pure transitions.
- Because the guarantees are untested, "formal/invariant honesty" in the docs is overstated for the UI. The claims need either a test that fails when the guard is removed (for example, call `change` twice in one `act` through a captured handler, or dispatch the click twice inside a single `act`) or softer wording.

### 6. [nit] Redundant guards and leftover aliases

- `manageAccessPanel.tsx:38,70-72`, `manageAccess.ts:84`, and the `disabled` props: three layers guard the same single-flight rule (ref, reducer `changeStarted` no-op, `disabled`). Keep the ref, which is the one that is synchronous, and the `disabled` for the UI. Drop the reducer check, or the reverse, and test the one that is kept.
- `apps/web/src/pages/access/access.page.tsx:28-30`: `const box = accessBoxClass; const panel = accessPanelClass; const primaryButton = accessPrimaryButton;` are pure aliases. Import under the original names, or use the exported names directly. The page importing class tokens from a panel module also inverts the dependency direction. A shared `access.styles.ts` would be cleaner.
- `ManageAccessContainer` only injects the two server functions into `ManageAccess`. That is fine for testability, but it is one more wrapper to read.
- `refusalStatus.test.ts` adds a second import from the same module instead of extending the first.

## Not verified

- **Drizzle adapter** (`DrizzleAccessRepository.server.ts`): the contract test needs the Docker/PostgreSQL wrapper (`scripts/with-test-postgres.mjs`). I did not start containers. The compare-and-swap predicates, `.returning` row counts, and the `UniqueViolation` zod union matching Drizzle's wrapped error (`{ cause: { code: "23505" } }`) are verified by reading only. The in-memory adapter passes the same contract, which says nothing about Postgres semantics.
- The `docs/agents/access-hardening-review-native.md` statement "Both adapters" is therefore not verified for Drizzle in this review either.
- TLA+ and Lean: not run and not present. `decisions-and-risks.md` says so. The "executable pure invariants" it promises are not in this diff. The only invariant checks are the three reducer tests and the repository contract.
- Response-contract note: `decisions-and-risks.md` says "existing response shapes and routes remain unchanged", but `signInAsGuest` now answers 409 where it used to fail with an unhandled error, and `changeAccess` gains a 409. Both are additions the client treats as a generic failure. The wording should say so.
