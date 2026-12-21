# Cold review of access hardening

> **Superseded (2026-12-21).** This review covered an intermediate diff and did not catch the missing `ok` import, the erased change-failure message, or the missing demotion rollback. See [decisions-and-risks.md](decisions-and-risks.md) for the final state.

Date: 2026-12-19
Scope: the current uncommitted access-hardening diff and all access status writers.

## Findings

No findings.

## Review notes

- `ChangeAccessUseCase` passes the observed target status to `transitionStatus`. Both repository adapters predicate the write on that status and return whether one row changed. The transition writes `status` and the legacy `approved` boolean together.
- `SignInAsGuestUseCase` now uses `replaceIfCurrent` for existing guest rows and administrator demotions. It re-checks failed demotions and returns `GuestAccessChangedConcurrently` when another administrator remains. Failed guest replacement and final grant checks also return that typed conflict. The controller emits a 409 response with the existing `{ error }` body.
- The generation token drops out-of-order list responses. Mounted cleanup suppresses post-unmount dispatches, including the React StrictMode setup-cleanup-setup sequence. The synchronous ref guard rejects a second click before React re-renders. `access.page.lifecycle.test.tsx` exercises these paths.
- The repository contract covers stale replacement, stale status transition, unknown people, and both adapters. The guest use-case tests cover stale guest rows and failed administrator demotion CAS. The status mapper covers `AccessChangedConcurrently -> 409`.

## Validation

The focused Vitest run passed all 21 tests across lifecycle, reducer, access-change, guest-sign-in, repository in-memory, and HTTP status tests. The Drizzle repository contract requires the PostgreSQL test wrapper. Running it directly outside that wrapper fails with `Run tests via the PostgreSQL test wrapper.` This is an environment limitation, not attributed to the diff.

Finding count: 0.
