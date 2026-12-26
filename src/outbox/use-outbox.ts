import { useMemo, useSyncExternalStore } from "react";
import { EMPTY, type Outbox, type OutboxState } from "../core/outbox";

const all = (state: unknown) => state;

/**
 * The outbox's state, or what `select` takes from it: `useOutbox(outbox, (s) => s.waiting)`
 * renders only when that number changes.
 */
export function useOutbox<P, T = OutboxState<P>>(
  outbox: Outbox<P>,
  select: (state: OutboxState<P>) => T = all as (state: OutboxState<P>) => T,
): T {
  const read = useMemo(() => {
    // Remembered per state, so a `select` that builds an object doesn't render for ever.
    let last: OutboxState<P> | undefined;
    let value: T;
    return (state: OutboxState<P>) => {
      if (state !== last) value = select(state);
      last = state;
      return value;
    };
  }, [select]);
  return useSyncExternalStore(
    outbox.subscribe,
    () => read(outbox.getState()),
    // The server can't know what this browser keeps, so hydration starts from nothing.
    () => read(EMPTY),
  );
}
