/** Abort sibling work on failure and settle it before the caller releases the job lease. */
export async function runFolderPool<T>(items: readonly T[], parent: AbortSignal,
  operation: (item: T, signal: AbortSignal) => Promise<unknown>): Promise<void> {
  const stop = new AbortController();
  const signal = AbortSignal.any([parent, stop.signal]);
  let next = 0;
  let failed = false;
  let failure: unknown;
  const consume = async () => {
    while (!signal.aborted && next < items.length) {
      const item = items[next++]!;
      try { await operation(item, signal); }
      catch (error) {
        if (!failed) { failed = true; failure = error; }
        stop.abort();
      }
    }
  };
  await Promise.all([consume(), consume()]);
  if (failed) throw failure;
  signal.throwIfAborted();
}
