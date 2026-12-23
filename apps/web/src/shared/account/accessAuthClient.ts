import { createAuthClient } from "better-auth/react";

// Same origin as the page. The server allowlist (routes/api/auth/$.ts) limits what it can reach.
// The timeout is above the server's own limits, so the server's answer arrives first.
export const authClient = createAuthClient({ fetchOptions: { timeout: 30_000 } });
