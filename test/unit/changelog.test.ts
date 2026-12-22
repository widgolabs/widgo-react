import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ChangelogRecord,
  changelogTracker,
  forgetChangelogTrackers,
  unreadIds,
} from "../../src/core/changelog";

const DAY = 864e5;
const NOW = Date.parse("2026-12-22T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);

const entries = [
  { id: "a", date: daysAgo(2) },
  { id: "b", date: daysAgo(10) },
  { id: "c", date: daysAgo(45) },
];

const blank: ChangelogRecord = { seen: [], newest: null, announced: [] };

beforeEach(() => {
  localStorage.clear();
  forgetChangelogTrackers();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("unreadIds", () => {
  it("counts only the last 30 days before the first open", () => {
    expect(unreadIds(entries, blank, 30, NOW)).toEqual(["a", "b"]);
  });

  it("takes the window from unreadDays", () => {
    expect(unreadIds(entries, blank, 5, NOW)).toEqual(["a"]);
    expect(unreadIds(entries, blank, 60, NOW)).toEqual(["a", "b", "c"]);
    expect(unreadIds(entries, blank, 0, NOW)).toEqual([]);
  });

  it("defaults to 30 days and now", () => {
    expect(unreadIds(entries, blank)).toEqual(["a", "b"]);
  });

  it("after a visit counts what is newer than the newest seen, minus the seen ids", () => {
    const newest = Date.parse(daysAgo(2));
    const record = { seen: ["a"], newest, announced: [] };
    const later = [{ id: "d", date: daysAgo(1) }, { id: "e", date: daysAgo(2) }, ...entries];
    // e shares a's day but was added after the visit; b and c are older than what was seen.
    expect(unreadIds(later, record, 30, NOW)).toEqual(["d", "e"]);
  });

  it("an old visit makes everything since then unread, past the first-visit window", () => {
    const record = { seen: ["z"], newest: NOW - 100 * DAY, announced: [] };
    expect(unreadIds(entries, record, 30, NOW)).toEqual(["a", "b", "c"]);
  });

  it("accepts Date objects and ignores dates that don't parse", () => {
    const mixed = [
      { id: "d", date: new Date(NOW - DAY) },
      { id: "x", date: "not a date" },
    ];
    expect(unreadIds(mixed, blank, 30, NOW)).toEqual(["d"]);
  });
});

describe("changelogTracker", () => {
  it("starts blank and persistent with working storage", () => {
    const t = changelogTracker("k");
    expect(t.getState()).toEqual(blank);
    expect(t.persistent()).toBe(true);
  });

  it("marks the unread entries seen, stores the newest date and notifies", () => {
    const t = changelogTracker("k");
    const listener = vi.fn();
    const off = t.subscribe(listener);
    expect(t.markSeen(entries)).toEqual(["a", "b"]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(t.getState().newest).toBe(Date.parse(daysAgo(2)));
    expect(unreadIds(entries, t.getState())).toEqual([]);
    expect(JSON.parse(localStorage.getItem("k") as string)).toEqual({
      s: ["a"],
      d: Date.parse(daysAgo(2)),
      a: [],
    });
    // Nothing new: no write, no notification, nothing returned.
    expect(t.markSeen(entries)).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it("uses unreadDays to decide what is newly seen", () => {
    expect(changelogTracker("k").markSeen(entries, 60)).toEqual(["a", "b", "c"]);
  });

  it("does not write when nothing was unread", () => {
    const t = changelogTracker("k");
    expect(t.markSeen([{ id: "old", date: daysAgo(90) }])).toEqual([]);
    expect(localStorage.getItem("k")).toBeNull();
  });

  it("keeps the badge honest across reloads and new entries", () => {
    changelogTracker("k").markSeen(entries);
    forgetChangelogTrackers();
    const t = changelogTracker("k");
    expect(unreadIds(entries, t.getState())).toEqual([]);
    const added = [{ id: "new", date: daysAgo(0) }, ...entries];
    expect(unreadIds(added, t.getState())).toEqual(["new"]);
    // A removed entry simply stops counting; the rest stay read.
    expect(unreadIds(added.slice(0, 2), t.getState())).toEqual(["new"]);
  });

  it("prunes seen ids older than the newest seen, keeping unknown ones", () => {
    localStorage.setItem("k", JSON.stringify({ s: ["gone"], d: null, a: [] }));
    const t = changelogTracker("k");
    t.markSeen(entries);
    expect(t.getState().seen).toEqual(["gone", "a"]);
  });

  it("reads what another writer stored, without a reload", () => {
    const t = changelogTracker("k");
    expect(t.getState()).toEqual(blank);
    localStorage.setItem("k", JSON.stringify({ s: ["a"], d: 5, a: ["a"] }));
    expect(t.getState()).toEqual({ seen: ["a"], newest: 5, announced: ["a"] });
    expect(t.getState()).toBe(t.getState());
    localStorage.removeItem("k");
    expect(t.getState()).toEqual(blank);
  });

  it("treats corrupt or wrongly shaped storage as a first visit", () => {
    for (const raw of [
      "{",
      "null",
      "[]",
      JSON.stringify({ s: "a", d: null, a: [] }),
      JSON.stringify({ s: [1], d: null, a: [] }),
      JSON.stringify({ s: [], d: "x", a: [] }),
      JSON.stringify({ s: [], d: null }),
    ]) {
      localStorage.setItem("k", raw);
      expect(changelogTracker("k").getState(), raw).toEqual(blank);
    }
  });

  it("records announced ids once", () => {
    const t = changelogTracker("k");
    const listener = vi.fn();
    t.subscribe(listener);
    t.markAnnounced("a");
    t.markAnnounced("a");
    expect(t.getState().announced).toEqual(["a"]);
    expect(listener).toHaveBeenCalledTimes(1);
    // Announcing is not seeing: the badge still counts it.
    expect(unreadIds(entries, t.getState())).toEqual(["a", "b"]);
  });

  it("shares one tracker per key", () => {
    const a = changelogTracker("k");
    expect(changelogTracker("k")).toBe(a);
    expect(changelogTracker("other")).not.toBe(a);
    const listener = vi.fn();
    a.subscribe(listener);
    changelogTracker("k").markSeen(entries);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("uses the default key", () => {
    changelogTracker().markSeen(entries);
    expect(localStorage.getItem("widgo-changelog")).not.toBeNull();
  });

  it("with a null key keeps state in memory only and never touches storage", () => {
    const getItem = vi.fn();
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem, setItem });
    const t = changelogTracker(null);
    expect(changelogTracker(null)).not.toBe(t);
    expect(t.persistent()).toBe(false);
    expect(t.markSeen(entries)).toEqual(["a", "b"]);
    expect(unreadIds(entries, t.getState())).toEqual([]);
    t.markAnnounced("a");
    expect(t.getState().announced).toEqual(["a"]);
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
    const t = changelogTracker("k");
    expect(t.persistent()).toBe(false);
    expect(t.getState()).toEqual(blank);
    expect(t.markSeen(entries)).toEqual(["a", "b"]);
    expect(unreadIds(entries, t.getState())).toEqual([]);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("falls back to memory when a write fails", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem() {
        throw new Error("quota");
      },
    });
    const t = changelogTracker("k");
    expect(t.persistent()).toBe(true);
    const listener = vi.fn();
    t.subscribe(listener);
    expect(t.markSeen(entries)).toEqual(["a", "b"]);
    expect(t.persistent()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(unreadIds(entries, t.getState())).toEqual([]);
  });

  it("on the server reads nothing, shares nothing and stays blank", () => {
    const win = globalThis.window;
    const getItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem });
    // @ts-expect-error simulating a server without window
    delete globalThis.window;
    try {
      const t = changelogTracker("k");
      expect(changelogTracker("k")).not.toBe(t);
      expect(t.persistent()).toBe(false);
      expect(t.getState()).toEqual(blank);
      expect(unreadIds(entries, t.getState())).toEqual(["a", "b"]);
    } finally {
      globalThis.window = win;
    }
    expect(getItem).not.toHaveBeenCalled();
  });
});
