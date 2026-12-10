# Assistant reads its ownership check in one statement

## Status

Decided on 2026-12-10, in the code of `apps/assistant`. The repository does not record who decided it; the owner needs to confirm.

## Context

The assistant origin's first path, `GET /v1/conversations/:id`, must judge three facts together: the browser session is live, the person has approved access to a company, and the conversation belongs to that person in that company. The database client is the Neon serverless HTTP driver of `packages/db` ([Architecture](../../ARCHITECTURE.md#current-system)), which has no interactive transactions.

Read in separate statements, each fact would be judged at its own moment. A session that expires, or an approval that is revoked, between two statements would leave the answer based on a mix of states.

## Decision

`readOwnedConversation` in `apps/assistant/src/database/assistantReads.ts` judges all three in one `SELECT`. It joins `session`, `user` and `user_access`, left-joins `conversation`, and filters on the session's id and expiry. The approved access is a condition of the `user_access` join, not of the `WHERE` clause. It opens no transaction. A read that must judge several tables together follows the same rule.

## Consequences

- A revoked approval or an expired session takes effect on the next request, and no request sees the check half-judged.
- A new fact in the check changes the join, not a second query.

## Reconsider when

- The Neon HTTP driver gains interactive transactions, or `@prumod/db` adds a client that supports them and the reads use it.
- A check needs a write in the same unit of work, or a fact that one statement cannot judge.
