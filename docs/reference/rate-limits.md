# Request rate limits

This reference covers the web application's public request entry points that can trigger authentication work, mutate account state, or call an assistant model. The Worker stores one-minute fixed-window counters in `request_rate_limit`. Keys are SHA-256 digests of the scope and identity, so raw IP addresses and user IDs are not stored.

A rejected request is an HTTP `429` response with `Retry-After` in seconds and a no-store cache directive. Cloudflare's `CF-Connecting-IP` is the trusted IP source. Requests without that header use one shared fallback bucket, which is safe for local development and conservative for an unproxied deployment.

| Entry point                      | Per IP        | Per account   | Per API key | A single client sending 1,000 requests per minute                                                                                                                                                   |
| -------------------------------- | ------------- | ------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/sign-in/social`  | 10 per minute | None          | None        | 10 can enter the route. The rest receive `429` with `Retry-After`.                                                                                                                                  |
| `GET /api/auth/callback/google`  | 60 per minute | None          | None        | 60 can enter the route. The rest receive `429` with `Retry-After`.                                                                                                                                  |
| `GET /api/auth/get-session`      | 60 per minute | None          | None        | 60 can enter the route. The rest receive `429` with `Retry-After`.                                                                                                                                  |
| `POST /api/auth/sign-out`        | 60 per minute | None          | None        | 60 can enter the route. The rest receive `429` with `Retry-After`.                                                                                                                                  |
| `signInAsGuest` server function  | 10 per minute | None          | None        | 10 can create or refresh a guest session. The rest receive `429` with `Retry-After`.                                                                                                                |
| `sendMessage` server function    | 10 per minute | 20 per minute | None        | The IP bucket stops one client at 10. An approved account also has its own 20-request bucket across IPs. Production additionally keeps the existing 20-request-per-Lisbon-day assistant allocation. |
| `confirmChanges` server function | 10 per minute | 20 per minute | None        | The IP bucket stops one client at 10. An approved account also has its own 20-request bucket across IPs.                                                                                            |

The assistant model is not configured on testing, and demo uses the scripted runtime without an external provider. Production model calls are therefore covered by both the new burst limits and the existing daily account allocation.

## Entry points with no matching feature today

The allowed Better Auth surface has no signup, password login, password reset, email verification, email OTP, SMS, or phone OTP route. The application has no public API-key endpoint and no export endpoint. There is also no email or SMS provider call to rate limit.

The assistant origin's `GET /v1/conversations/:id` endpoint is an internal signed read. It requires a short-lived Ed25519 assertion, checks session, approved access, and conversation ownership in one database read, and does not call a model or send a message. It is not part of the public web request surface above.
