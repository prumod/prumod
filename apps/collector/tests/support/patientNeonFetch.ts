import { neonConfig } from "@neondatabase/serverless";

/** What the local Neon proxy answers when it could not open a connection for a request. */
const refusedConnections = [
  "Failed to acquire permit to connect to the database",
  "Control plane request failed",
];

/**
 * Makes this test file's Neon requests wait for the local proxy, which opens only so many
 * connections at a time and refuses the rest. It refuses before any statement runs, so the same
 * request is safe to send again. Every other answer, an error included, is returned as it is.
 */
export function usePatientNeonFetch() {
  const send = async (url: string, init: RequestInit): Promise<Response> => {
    const response = await fetch(url, init);

    if (response.ok) return response;

    const answer = await response.clone().text();

    if (!refusedConnections.some((message) => answer.includes(message))) return response;

    await new Promise((resolve) => setTimeout(resolve, 20));

    return send(url, init);
  };

  neonConfig.fetchFunction = send;
}
