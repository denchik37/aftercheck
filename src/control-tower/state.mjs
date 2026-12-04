/** Coalesce only reads belonging to the same application state generation. */
export function createStateReader(loadState) {
  let pending = null;
  return {
    read() {
      if (pending) return pending;
      const request = Promise.resolve().then(loadState).finally(() => {
        // An invalidated read may finish after a newer read has started.
        if (pending === request) pending = null;
      });
      pending = request;
      return request;
    },
    // Existing callers retain their original result; later callers must reload.
    invalidate() {pending = null;}
  };
}
