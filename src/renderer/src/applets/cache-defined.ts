/**
 * Wraps an async loader so that only a defined result is kept. An undefined
 * result or a rejection is not remembered, so the next call tries again.
 * Concurrent callers share one in-flight load.
 */
export function cacheDefined<T>(load: () => Promise<T | undefined>): () => Promise<T | undefined> {
  let cached: T | undefined;
  let inFlight: Promise<T | undefined> | undefined;

  return () => {
    if (cached !== undefined) return Promise.resolve(cached);
    if (!inFlight) {
      inFlight = load()
        .then((value) => {
          if (value !== undefined) cached = value;
          return value;
        })
        .finally(() => {
          inFlight = undefined;
        });
    }
    return inFlight;
  };
}
