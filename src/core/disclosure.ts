import { createStore, type Store } from "./store";

export type DisclosureState = { open: boolean };

export const selectOpen = (s: DisclosureState): boolean => s.open;

export type DisclosureActions = { open(): void; close(): void; toggle(): void };

/** An open/close store, framework-free; the React layer reads it with `useStore`. */
export interface Disclosure extends DisclosureActions {
  getState(): DisclosureState;
  subscribe(listener: () => void): () => void;
}

/** Open/close actions over any store with an `open` key; the patches ride in the same change. */
export function disclosure<S extends DisclosureState>(
  get: Store<S>["get"],
  set: Store<S>["set"],
  onOpen?: Partial<S>,
  onClose?: Partial<S>,
): DisclosureActions {
  const to = (open: boolean) => set({ ...(open ? onOpen : onClose), open } as Partial<S>);
  return { open: () => to(true), close: () => to(false), toggle: () => to(!get().open) };
}

export function createDisclosure(open = false): Disclosure {
  const store = createStore<DisclosureState>({ open });
  return { getState: store.get, subscribe: store.subscribe, ...disclosure(store.get, store.set) };
}
