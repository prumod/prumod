# Rate limits use Cloudflare's binding

## Status

On 2026-12-22 the owner chose Cloudflare's rate limiting binding over the counter table first written for [#452](https://github.com/prumod/prumod/pull/452).

## Context

The entry points that start a sign-in or call the assistant can be called in a loop. The counters must be shared by every copy of the Worker, so they cannot live in its memory.

## Considered options

- **A Postgres table.** Exact and worldwide. It adds a database write to every limited request, including each session read, and needs a job that deletes old rows.
- **Better Auth's limiter.** It covers only the authentication routes, not the guest sign-in or the assistant.
- **Cloudflare's binding.** No table, no migration and no clean-up. It counts per location and approximately, and does not report when to try again.

## Decision

Use Cloudflare's binding. The limits exist to slow abuse down, which does not need an exact count. The exact limit on assistant spending stays in the database, as the daily allocation of each account.

## Reconsider when

A limit must be exact or worldwide, such as a paid quota, or abuse spread over several Cloudflare locations gets past the caps.
