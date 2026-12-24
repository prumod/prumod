export function untilAborted<T>(work: PromiseLike<T>, signal: AbortSignal): Promise<T> {
  let onAbort = () => {};

  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);

    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });

  return Promise.race([work, aborted]).finally(() => signal.removeEventListener("abort", onAbort));
}
