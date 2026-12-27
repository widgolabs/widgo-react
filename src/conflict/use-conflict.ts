import { useEffect, useRef, useState } from "react";
import {
  type ConflictAnswer,
  type ConflictDetails,
  type ConflictInput,
  type ConflictStore,
  createConflict,
} from "../core/conflict";
import { useIsoLayoutEffect } from "../react/shared/dialog";
import { useStore } from "../react/shared/use-store";
import type { UseConflictOptions, UseConflictResult } from "./types";

/** The store behind the widget and the hook, kept in step with the host's latest options. */
export function useConflictStore<T extends object>(options: UseConflictOptions<T>): ConflictStore {
  const { base, mine, theirs, fields, prefer, author, at, autoResolve } = options;
  const latest = useRef(options);
  latest.current = options;
  const keys = fields.map((f) => f.key);
  const input = { base, mine, theirs, keys, prefer, author, at } as ConflictInput;
  const [store] = useState(() =>
    createConflict(
      input,
      (merged, details) =>
        // The store works on any record; the host's type comes back here.
        latest.current.onResolve(
          merged as T | null,
          details as ConflictDetails<T>,
        ) as ConflictAnswer,
    ),
  );
  // On every render, since hosts pass new literals; the store tells whether anything changed.
  useIsoLayoutEffect(() => store.update(input));

  // Saving by itself is only for a merge nobody has looked at yet.
  const free = useStore(store, (s) => s.status === "open" && !s.ask);
  useEffect(() => {
    if (autoResolve && free) void store.resolve();
  }, [autoResolve, free, store]);
  return store;
}

/** The widget's behaviour without its interface, for a host that draws its own. */
export function useConflict<T extends object>(
  options: UseConflictOptions<T>,
): UseConflictResult<T> {
  const store = useConflictStore(options);
  const state = useStore(store, (s) => s);
  const idle = state.status === "idle";
  const { choose, write, chooseAll, resolve } = store;
  return {
    ...state,
    // The store keeps the last conflict for a panel that is still closing.
    ...(idle && { clashes: [], unlisted: [], combined: [], fresh: [], deleted: false }),
    merged: idle ? null : store.result().merged,
    left: idle ? 0 : state.clashes.length - state.picks.size,
    choose,
    write,
    chooseAll,
    resolve,
  } as unknown as UseConflictResult<T>;
}
