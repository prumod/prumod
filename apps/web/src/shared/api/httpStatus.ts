/**
 * The HTTP statuses that the server functions answer with (#342). A controller names a status by
 * its entry here, never by its number. Only the statuses the app uses are listed.
 */
export const HttpStatus = {
  BadRequest: 400,
  Unauthorized: 401,
  Forbidden: 403,
  NotFound: 404,
  Conflict: 409,
  PayloadTooLarge: 413,
  UnprocessableContent: 422,
  TooManyRequests: 429,
  /** Not standard: the status that Cloudflare and nginx log when the client closed the request. */
  ClientClosedRequest: 499,
  InternalServerError: 500,
  ServiceUnavailable: 503,
} as const;

export type HttpStatusCode = (typeof HttpStatus)[keyof typeof HttpStatus];
