export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline' https://eu-assets.i.posthog.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://lh3.googleusercontent.com",
  "font-src 'self'",
  "connect-src 'self' https://eu.i.posthog.com https://eu-assets.i.posthog.com",
].join("; ");

export const STRICT_TRANSPORT_SECURITY = "max-age=63072000; includeSubDomains; preload";

export const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["Content-Security-Policy", CONTENT_SECURITY_POLICY],
  ["Strict-Transport-Security", STRICT_TRANSPORT_SECURITY],
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
];

export function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);

  for (const [name, value] of SECURITY_HEADERS) headers.set(name, value);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function wrapWorkerFetch(
  handler: { fetch(request: Request): Promise<Response> | Response },
  request: Request,
): Promise<Response> {
  try {
    const response = await handler.fetch(request);

    return applySecurityHeaders(response);
  } catch (error) {
    if (error instanceof Response) return applySecurityHeaders(error);

    const pathname = new URL(request.url).pathname;
    const message = error instanceof Error ? error.message : "Unknown error";

    console.error("worker.fetch.unhandled", {
      method: request.method,
      pathname,
      error: message,
    });

    return applySecurityHeaders(new Response("Internal Server Error", { status: 500 }));
  }
}
