# Architectural hardening map

> **Baseline snapshot.** This map describes the code at the baseline commit, before wave 1. The access hotspots it lists are fixed. See [decisions-and-risks.md](decisions-and-risks.md) for the current state.

Date: 2026-12-19
Baseline: `4626dd8147e24541bcac538558d831bb59b24e49`

This map is a working audit for the hardening waves. It records live paths, owners, and the next verified target.

## Live user-facing paths

- Discovery (`apps/web/src/pages/discovery`) is the primary product surface. It reads public tenders, manages selections and context, and runs the assistant.
- Access (`apps/web/src/pages/access`) gates every protected route and exposes administrator access management. Its mutations are live in production and local guest mode.
- Company (`apps/web/src/pages/company`) edits the installation profile and feeds discovery.
- The collector (`apps/collector`) is a live scheduled ingestion path for Diário da República data. It writes the shared collection tables.
- Assistant origin (`apps/assistant`, `packages/infra/assistantOrigin.run.ts`) is an optional live integration for production assistant requests. Demo/testing use read-only or simulated paths.
- Backup (`apps/backup`) is operationally live and protects production data, but is outside the first product-flow wave.

## Persisted status/state owners and writers

- `user_access.status` (`pending | approved | revoked`) is owned by `apps/web/src/shared/modules/access/domain/Access.entity.ts`. The access use cases are the only application writers. Drizzle adapters map the entity to the row.
- `recolha_item.status` (`empreitada | outroContrato | porLer`) is owned by the collector recolha domain and `CollectAnunciosUseCase`/`ReplayUnreadUseCase`; the repository writes the resulting read model.
- `assistant_step.confirmation` and `assistant_step.applying` are owned by the assistant conversation repository and confirmation use cases. Database checks constrain the pair.
- `assistant_preference.mode` is owned by the assistant preference use case.
- Recolha run state is derived from rows and is not persisted as a separate status column.

## State-machine and lifecycle hotspots

- `AccessPage` already has a discriminated page view. `ManageAccess` still couples nullable people data, an error message, and unguarded refreshes. Concurrent approve/revoke actions can issue duplicate mutations and a late list response can overwrite a newer list.
- `AssistantPanel` has a guarded single mutation path and mounted/view refs, but has a large component-local state machine that should be characterized before extraction.
- `DiscoveryPage` has multiple local state values and effects. React Query owns query lifecycle, while selection and comparison state remain local.
- `PlacesMap` owns an async outline load and event listeners. It has cleanup, but should be covered by lifecycle tests before any structural change.
- `AccessPage` and `ManageAccess` use active flags rather than cancellation. This is safe against setState-after-unmount but does not prevent stale same-mount responses.

## Backend concurrency and integrity hotspots

- `ChangeAccessUseCase` reads an access row, changes it in memory, then `DrizzleAccessRepository.save` updates by user id without a compare-and-swap predicate. This allows duplicate requests from two tabs, retries, or double clicks to overwrite one another and does not report a lost update.
- Assistant conversation writes already use position/claim checks and database constraints. They are the strongest existing concurrency boundary and should be preserved.
- Collector writes are batched through `WriteBatch` and repository adapters. They need no first-wave change without a concrete failing interleaving.

## Test and CI observations

- Existing boundary, type, format, lint, and test-guard checks are strong. There is no formal-model toolchain installed (`java`, `lean`, `lake`, and `elan` are unavailable), so formal specs are deferred unless CI tooling can be added without destabilizing the repository.
- The highest-value first wave can be verified with focused pure reducer tests, repository contract tests, typecheck, lint, and the access integration suite.
- A CI ratchet should be added only after the canonical invariant is established. The first candidate is a small static check for direct access-status writes outside the access module.

## Wave ranking

1. Access administrator lifecycle and compare-and-swap status updates. High user impact, a concrete race, existing integration coverage, no schema migration required.
2. Discovery/assistant component state characterization and a pure lifecycle reducer. High impact, larger surface and greater regression risk.
3. Collector state transition table export and property tests. Important ingestion integrity, lower immediate user visibility.
4. Formal TLA+/Lean integration. High setup cost and currently blocked by absent local toolchains. Start after a production table/reducer is stable.
