import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ChecklistRecord,
  checklistProgress,
  checklistTracker,
  forgetChecklistTrackers,
} from "../../src/core/checklist";

const blank: ChecklistRecord = { dismissed: false, completed: false };

beforeEach(() => {
  localStorage.clear();
  forgetChecklistTrackers();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("checklistProgress", () => {
  it("counts the done steps out of the counted ones", () => {
    expect(
      checklistProgress([{ done: true }, { done: false }, { done: true }, { done: false }]),
    ).toEqual({ done: 2, total: 4, complete: false });
  });

  it("never counts optional steps, done or not", () => {
    const steps = [
      { done: true },
      { done: true, optional: true },
      { done: false, optional: true },
      { done: false },
    ];
    expect(checklistProgress(steps)).toEqual({ done: 1, total: 2, complete: false });
  });

  it("is complete when every counted step is done, whatever the optional ones say", () => {
    expect(checklistProgress([{ done: true }, { done: false, optional: true }])).toEqual({
      done: 1,
      total: 1,
      complete: true,
    });
  });

  it("is never complete with nothing to count", () => {
    expect(checklistProgress([])).toEqual({ done: 0, total: 0, complete: false });
    expect(checklistProgress([{ done: true, optional: true }])).toEqual({
      done: 0,
      total: 0,
      complete: false,
    });
  });
});

describe("checklistTracker", () => {
  it("starts blank", () => {
    expect(checklistTracker("k").getState()).toEqual(blank);
  });

  it("stores a dismissal, notifies once and keeps it across a reload", () => {
    const t = checklistTracker("k");
    const listener = vi.fn();
    const off = t.subscribe(listener);
    t.dismiss();
    t.dismiss();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(t.getState()).toEqual({ dismissed: true, completed: false });
    expect(JSON.parse(localStorage.getItem("k") as string)).toEqual({ d: true, c: false });
    off();
    forgetChecklistTrackers();
    expect(checklistTracker("k").getState().dismissed).toBe(true);
  });

  it("records completion once per key", () => {
    const t = checklistTracker("k");
    const listener = vi.fn();
    t.subscribe(listener);
    expect(t.complete()).toBe(true);
    expect(t.complete()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    forgetChecklistTrackers();
    expect(checklistTracker("k").complete()).toBe(false);
    expect(checklistTracker("other").complete()).toBe(true);
  });

  it("reads what another writer stored, without a reload", () => {
    const t = checklistTracker("k");
    localStorage.setItem("k", JSON.stringify({ d: true, c: true }));
    expect(t.getState()).toEqual({ dismissed: true, completed: true });
    expect(t.getState()).toBe(t.getState());
    localStorage.removeItem("k");
    expect(t.getState()).toEqual(blank);
  });

  it("treats corrupt or wrongly shaped storage as a first visit", () => {
    for (const raw of ["{", "null", "[]", '{"d":1,"c":false}', '{"d":true}']) {
      localStorage.setItem("k", raw);
      expect(checklistTracker("k").getState(), raw).toEqual(blank);
    }
  });

  it("shares one tracker per key and uses the default key", () => {
    const a = checklistTracker();
    expect(checklistTracker("widgo-checklist")).toBe(a);
    expect(checklistTracker("other")).not.toBe(a);
    a.dismiss();
    expect(localStorage.getItem("widgo-checklist")).not.toBeNull();
  });

  it("with a null key keeps state in memory only and never touches storage", () => {
    const getItem = vi.fn();
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem, setItem });
    const t = checklistTracker(null);
    expect(checklistTracker(null)).not.toBe(t);
    t.dismiss();
    expect(t.complete()).toBe(true);
    expect(t.getState()).toEqual({ dismissed: true, completed: true });
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("keeps working in memory when storage can't be read", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("blocked");
      },
      setItem,
    });
    const t = checklistTracker("k");
    expect(t.getState()).toEqual(blank);
    t.dismiss();
    expect(t.getState().dismissed).toBe(true);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("falls back to memory when a write fails", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem() {
        throw new Error("quota");
      },
    });
    const t = checklistTracker("k");
    const listener = vi.fn();
    t.subscribe(listener);
    t.dismiss();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(t.getState().dismissed).toBe(true);
    expect(t.complete()).toBe(true);
    expect(t.getState()).toEqual({ dismissed: true, completed: true });
  });

  it("on the server reads nothing, shares nothing and stays blank", () => {
    const win = globalThis.window;
    const getItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem });
    // @ts-expect-error simulating a server without window
    delete globalThis.window;
    try {
      const t = checklistTracker("k");
      expect(checklistTracker("k")).not.toBe(t);
      expect(t.getState()).toEqual(blank);
    } finally {
      globalThis.window = win;
    }
    expect(getItem).not.toHaveBeenCalled();
  });
});
