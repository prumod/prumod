import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({ fetchOptions: { timeout: 30_000 } });
