let statusOfLastRefusal: number | undefined;
let cacheControlOfLastRefusal: string | undefined;

export function resetRefusalStatus() {
  statusOfLastRefusal = undefined;
  cacheControlOfLastRefusal = undefined;
}

export function recordRefusalStatus(status: number, cacheControl?: string) {
  statusOfLastRefusal = status;
  cacheControlOfLastRefusal = cacheControl;
}

export function lastRefusalStatus() {
  return statusOfLastRefusal;
}

export function lastRefusalCacheControl() {
  return cacheControlOfLastRefusal;
}
