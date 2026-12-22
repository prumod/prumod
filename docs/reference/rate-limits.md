# Request rate limits

This reference covers the web application's public request entry points that can trigger authentication work, mutate account state, or call an assistant model. The Worker counts requests with [Cloudflare's rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). [Rate limits use Cloudflare's binding](../decisions/2026-12-22-rate-limits-in-cloudflare.md) records why.

| Entry point                      | Per IP        | Per account   |
| -------------------------------- | ------------- | ------------- |
| `POST /api/auth/sign-in/social`  | 10 per minute | None          |
| `GET /api/auth/callback/google`  | 60 per minute | None          |
| `GET /api/auth/get-session`      | 60 per minute | None          |
| `POST /api/auth/sign-out`        | 60 per minute | None          |
| `signInAsGuest` server function  | 10 per minute | None          |
| `sendMessage` server function    | 10 per minute | 20 per minute |
| `confirmChanges` server function | 10 per minute | 20 per minute |

Each entry point counts apart from the others. The IP cap stops one client; the account cap also covers an account that changes address.

A refused request gets HTTP `429` with `Cache-Control: no-store` and `Retry-After: 60`. Cloudflare does not report when the caller may try again, so the header always names the whole window.

## How exact the caps are

- **Approximate.** Cloudflare updates its counts with a short delay, so a fast burst can pass a few requests over the cap.
- **Per Cloudflare location.** A client that reaches two locations has a separate count in each.
- **Shared by an IP address.** People behind one address, such as an office or a mobile network, share its caps.

These limits slow abuse down; they are not a spending limit. Production's assistant spending is bounded by the daily request allocation of each account, which is counted exactly in the database. Testing has no assistant model, and demo uses the scripted runtime without an external provider.

## Bindings

The Worker has one binding for each cap: `RATE_LIMIT_10`, `RATE_LIMIT_20` and `RATE_LIMIT_60`. Bindings with the same namespace id share counters across the whole Cloudflare account, so `packages/infra/src/rateLimits.ts` gives every stage and cap its own id. To use another cap, add it there, in `rateLimitBindings.ts` and in `RequestLimit` (`apps/web/src/shared/api/rateLimit.server.ts`). Cloudflare accepts windows of 10 or 60 seconds only.

`CF-Connecting-IP` is the trusted source of the client's address, because Cloudflare sets it on every request. Requests without it share one counter.

## Entry points with no matching feature today

The allowed Better Auth surface has no signup, password login, password reset, email verification, email OTP, SMS, or phone OTP route. The application has no public API-key endpoint and no export endpoint. There is also no email or SMS provider call to rate limit.

The assistant origin's `GET /v1/conversations/:id` endpoint is an internal signed read. It requires a short-lived Ed25519 assertion, checks session, approved access, and conversation ownership in one database read, and does not call a model or send a message. It is not part of the public web request surface above.
