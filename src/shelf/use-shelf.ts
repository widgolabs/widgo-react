import { useMemo, useSyncExternalStore } from "react";
import {
  EMPTY,
  holds,
  type ShelfEntry,
  type ShelfState,
  type ShelfStore,
  shelfStore,
} from "../core/shelf";
import type { ShelfApi } from "./types";

// The server can't know what this visitor kept, so everything starts empty until hydration.
const server = () => EMPTY;

export const useShelfState = (store: ShelfStore): ShelfState =>
  useSyncExternalStore(store.subscribe, store.getState, server);

/** The shelf of a storage key, wherever on the page it is. */
export function useShelf(storageKey?: string | null): ShelfApi {
  const store = shelfStore(storageKey);
  const { items, max } = useShelfState(store);
  return useMemo(() => {
    const has = (id: string) => holds(store.getState().items, id);
    return {
      items,
      max,
      has,
      add: store.add,
      remove: store.remove,
      toggle: (item: ShelfEntry) => {
        if (has(item.id)) store.remove(item.id);
        else store.add(item);
      },
      clear: store.clear,
    };
  }, [store, items, max]);
}
