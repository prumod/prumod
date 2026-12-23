/**
 * Settles as `work` does, or rejects with the signal's reason as soon as `signal` aborts. For a
 * dependency that takes no signal, or that may ignore the one it gets: `work` itself is not
 * stopped, only no longer waited for, so a write it carries may still happen.
 */
export function untilAborted<T>(work: PromiseLike<T>, signal: AbortSignal): Promise<T> {
  let onAbort = () => {};

  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);

    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });

  return Promise.race([work, aborted]).finally(() => signal.removeEventListener("abort", onAbort));
}
