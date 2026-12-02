let statusOfLastRefusal: number | undefined;

export function resetRefusalStatus() {
  statusOfLastRefusal = undefined;
}

export function recordRefusalStatus(status: number) {
  statusOfLastRefusal = status;
}

export function lastRefusalStatus() {
  return statusOfLastRefusal;
}
