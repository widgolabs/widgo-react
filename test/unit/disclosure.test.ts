import { describe, expect, it, vi } from "vitest";
import { createDisclosure, disclosure } from "../../src/core/disclosure";
import { createStore } from "../../src/core/store";

describe("createStore", () => {
  it("replaces state and notifies only when a patched key changes", () => {
    const store = createStore({ a: 1, b: "x" });
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.get();
    store.set({ a: 1 });
    expect(listener).not.toHaveBeenCalled();
    expect(store.get()).toBe(before);
    store.set({ a: 2 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ a: 2, b: "x" });
    expect(store.get()).not.toBe(before);
  });

  it("stops calling a listener after it unsubscribes", () => {
    const store = createStore({ n: 0 });
    const listener = vi.fn();
    const off = store.subscribe(listener);
    off();
    store.set({ n: 1 });
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("createDisclosure", () => {
  it("starts closed, or open when asked", () => {
    expect(createDisclosure().getState().open).toBe(false);
    expect(createDisclosure(true).getState().open).toBe(true);
  });

  it("opens, closes and toggles, notifying once per change", () => {
    const d = createDisclosure();
    const listener = vi.fn();
    d.subscribe(listener);
    d.open();
    d.open();
    expect(d.getState().open).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    d.toggle();
    expect(d.getState().open).toBe(false);
    d.close();
    expect(listener).toHaveBeenCalledTimes(2);
    d.toggle();
    expect(d.getState().open).toBe(true);
  });
});

describe("disclosure", () => {
  it("folds the open and close patches into the same change", () => {
    const store = createStore({ open: false, unread: 3, expanded: true });
    const d = disclosure(store.get, store.set, { unread: 0 }, { expanded: false });
    d.open();
    expect(store.get()).toEqual({ open: true, unread: 0, expanded: true });
    d.toggle();
    expect(store.get()).toEqual({ open: false, unread: 0, expanded: false });
  });
});
