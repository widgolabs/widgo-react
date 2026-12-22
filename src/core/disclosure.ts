import { createStore, type Store } from "./store";

export type DisclosureState = { open: boolean };

export type DisclosureActions = { open(): void; close(): void; toggle(): void };

/** An open/close store, framework-free; the React layer reads it with `useStore`. */
export interface Disclosure extends DisclosureActions {
  getState(): DisclosureState;
  subscribe(listener: () => void): () => void;
}

/** Open/close actions over any store with an `open` key; the patches ride in the same change. */
export function disclosure<S extends DisclosureState>(
  store: Store<S>,
  onOpen?: Partial<S>,
  onClose?: Partial<S>,
): DisclosureActions {
  const open = () => store.set({ ...onOpen, open: true } as Partial<S>);
  const close = () => store.set({ ...onClose, open: false } as Partial<S>);
  return { open, close, toggle: () => (store.get().open ? close() : open()) };
}

export function createDisclosure(open = false): Disclosure {
  const store = createStore<DisclosureState>({ open });
  return { getState: store.get, subscribe: store.subscribe, ...disclosure(store) };
}
