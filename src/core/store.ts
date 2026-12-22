export type Store<S> = {
  get(): S;
  /** Merges `patch`; listeners hear nothing unless some patched key changed. */
  set(patch: Partial<S>): void;
  subscribe(listener: () => void): () => void;
};

export function createStore<S extends object>(initial: S): Store<S> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    // State is replaced, never mutated, so useSyncExternalStore sees a new reference per change.
    set(patch) {
      const changed = (Object.keys(patch) as (keyof S)[]).some((k) => patch[k] !== state[k]);
      if (!changed) return;
      state = { ...state, ...patch };
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
