import { useCallback, useMemo, useSyncExternalStore } from "react";

/** Anything with a snapshot and a change feed: the chat store, a disclosure. */
export type Readable<S> = { getState(): S; subscribe(listener: () => void): () => void };

function memoSelect<S, T>(read: () => S, select: (s: S) => T): () => T {
  let lastState: S | undefined;
  let lastResult: T;
  return () => {
    const state = read();
    if (state !== lastState) {
      lastState = state;
      lastResult = select(state);
    }
    return lastResult;
  };
}

export function useStore<S, T>(store: Readable<S>, select: (s: S) => T): T {
  // The server snapshot must be stable, so it is the state at first render.
  const initial = useMemo(() => store.getState(), [store]);
  // Memoise on the last state so selectors that build objects don't loop useSyncExternalStore.
  const getSnapshot = useMemo(() => memoSelect(() => store.getState(), select), [store, select]);
  const getServerSnapshot = useMemo(() => memoSelect(() => initial, select), [initial, select]);
  const subscribe = useCallback((l: () => void) => store.subscribe(l), [store]);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
