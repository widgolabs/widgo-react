import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AwayOptions,
  type AwayTracker,
  awayItems,
  awayTracker,
  forgetAwayTrackers,
} from "../../src/core/away";

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const T0 = Date.parse("2026-12-24T18:00:00Z");
const blank = { active: null, window: null };

const at = (ms: number) => new Date(ms).toISOString();
const item = (id: string, ms: number, importance?: number) => ({ id, date: at(ms), importance });

let visible: boolean;
const offs: (() => void)[] = [];

beforeEach(() => {
  localStorage.clear();
  forgetAwayTrackers();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  visible = true;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    visible ? "visible" : "hidden",
  );
});

afterEach(() => {
  for (const off of offs.splice(0)) off();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);
const stored = (key = "k") => JSON.parse(localStorage.getItem(key) ?? "null");

/** A page load: a new tracker on the same storage, watched from now on. */
function load(options: AwayOptions = {}, key: string | null = "k"): AwayTracker {
  for (const off of offs.splice(0)) off();
  forgetAwayTrackers();
  return join(options, key);
}

/** Another watcher without unloading the first one. */
function join(options: AwayOptions = {}, key: string | null = "k"): AwayTracker {
  const t = awayTracker(key);
  offs.push(t.watch(() => options));
  return t;
}

/** The tab or its process is gone without any event. */
const crash = () => {
  visible = false;
  for (const off of offs.splice(0)) off();
  visible = true;
};

function show(next: boolean) {
  visible = next;
  document.dispatchEvent(new Event("visibilitychange"));
}
const close = () => {
  window.dispatchEvent(new Event("pagehide"));
  crash();
};
const move = () => window.dispatchEvent(new Event("pointermove"));

describe("awayItems", () => {
  const window = [T0, T0 + 10 * HOUR] as const;

  it("reports nothing without a window or before the items load", () => {
    expect(awayItems([item("a", T0 + HOUR)], null)).toEqual([]);
    expect(awayItems(undefined, window)).toEqual([]);
  });

  it("keeps items after the start, up to and including the end", () => {
    const items = [
      item("before", T0 - 1),
      item("start", T0),
      item("in", T0 + HOUR),
      item("end", T0 + 10 * HOUR),
      item("after", T0 + 10 * HOUR + 1),
      { id: "bad", date: "soon" },
      { id: "date", date: new Date(T0 + 2 * HOUR) },
    ];
    expect(awayItems(items, window).map((i) => i.id)).toEqual(["end", "date", "in"]);
  });

  it("puts importance first, then the newest, and leaves the host's array alone", () => {
    const items = [
      item("old", T0 + 1 * HOUR),
      item("vital-old", T0 + 2 * HOUR, 2),
      item("new", T0 + 9 * HOUR),
      item("vital-new", T0 + 3 * HOUR, 2),
      item("some", T0 + 1 * HOUR, 1),
      item("minor", T0 + 9 * HOUR, -1),
    ];
    const before = items.map((i) => i.id);
    expect(awayItems(items, window).map((i) => i.id)).toEqual([
      "vital-new",
      "vital-old",
      "some",
      "new",
      "old",
      "minor",
    ]);
    expect(items.map((i) => i.id)).toEqual(before);
  });
});

describe("a visit", () => {
  it("is never a return the first time, however long the page stays open", () => {
    const t = load();
    expect(t.getState()).toEqual({ active: T0, window: null });
    pass(HOUR);
    move();
    expect(t.getState()).toEqual({ active: T0 + HOUR, window: null });
  });

  it("opens the window between leaving and coming back", () => {
    load();
    pass(20 * MIN);
    close();
    pass(14 * HOUR);
    const t = load();
    expect(t.getState().window).toEqual([T0 + 20 * MIN, T0 + 20 * MIN + 14 * HOUR]);
  });

  it("is not a return after a quick reload or a short break", () => {
    load();
    close();
    pass(2 * SEC);
    expect(load().getState().window).toBeNull();
    close();
    pass(4 * HOUR - 1);
    expect(load().getState().window).toBeNull();
    close();
    pass(4 * HOUR);
    expect(load().getState().window).not.toBeNull();
  });

  it("takes minAway from the host, but no less than a minute", () => {
    const quick = { minAway: 10 * MIN };
    load(quick);
    close();
    pass(9 * MIN);
    expect(load(quick).getState().window).toBeNull();
    close();
    pass(10 * MIN);
    expect(load(quick).getState().window).not.toBeNull();

    localStorage.clear();
    load({ minAway: 0 });
    close();
    pass(59 * SEC);
    expect(load({ minAway: 0 }).getState().window).toBeNull();
    close();
    pass(MIN);
    expect(load({ minAway: 0 }).getState().window).not.toBeNull();
  });

  it("does not count a page that loads in the background until it is looked at", () => {
    load();
    close();
    pass(9 * HOUR);
    visible = false;
    const t = load();
    expect(t.getState()).toEqual({ active: T0, window: null });
    pass(HOUR);
    show(true);
    expect(t.getState().window).toEqual([T0, T0 + 10 * HOUR]);
  });

  it("does not count closing a tab nobody was looking at", () => {
    load();
    show(false);
    pass(9 * HOUR);
    window.dispatchEvent(new Event("pagehide"));
    expect(stored()).toEqual({ a: T0, w: null });
  });
});

describe("a tab left open", () => {
  it("shows when the visitor comes back to it", () => {
    const t = load();
    show(false);
    pass(10 * HOUR);
    expect(t.getState().window).toBeNull();
    show(true);
    expect(t.getState().window).toEqual([T0, T0 + 10 * HOUR]);
  });

  it("counts when it stayed visible, on the first sign of life", () => {
    const t = load();
    pass(HOUR);
    move();
    pass(10 * HOUR);
    window.dispatchEvent(new Event("keydown"));
    expect(t.getState().window).toEqual([T0 + HOUR, T0 + 11 * HOUR]);
  });

  it("is not a return when the screen turns off in the morning", () => {
    // Visible all night, hidden at 6, looked at again at 9: away since the evening.
    const t = load();
    pass(12 * HOUR);
    show(false);
    expect(t.getState()).toEqual({ active: T0, window: null });
    pass(3 * HOUR);
    show(true);
    expect(t.getState().window).toEqual([T0, T0 + 15 * HOUR]);
  });

  it("comes back from the back-forward cache like any return", () => {
    const t = load();
    window.dispatchEvent(new Event("pagehide"));
    pass(6 * HOUR);
    window.dispatchEvent(new Event("pageshow"));
    expect(t.getState().window).toEqual([T0, T0 + 6 * HOUR]);
  });

  it("stamps input at most every 30 seconds", () => {
    const write = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: write });
    load();
    write.mockClear();
    for (let i = 0; i < 29; i++) {
      pass(SEC);
      move();
    }
    expect(write).not.toHaveBeenCalled();
    pass(SEC);
    move();
    move();
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith("k", `{"a":${T0 + 30 * SEC},"w":null}`);
  });
});

describe("an open digest", () => {
  const night = () => {
    load();
    close();
    pass(12 * HOUR);
  };

  it("survives reloads and does not stamp the news as seen", () => {
    night();
    const items = [item("a", T0 + HOUR)];
    const first = load({ items });
    const { window } = first.getState();
    expect(awayItems(items, window)).toHaveLength(1);
    close();
    pass(3 * SEC);
    expect(load({ items }).getState().window).toEqual(window);
    close();
    pass(HOUR);
    expect(load({ items }).getState().window).toEqual(window);
  });

  it("survives a crash, and so does the last activity", () => {
    night();
    const { window } = load().getState();
    crash();
    pass(MIN);
    expect(load().getState().window).toEqual(window);

    localStorage.clear();
    load();
    pass(HOUR);
    move();
    crash();
    pass(5 * HOUR);
    expect(load().getState().window?.[0]).toBe(T0 + 12 * HOUR + MIN + HOUR);
  });

  it("waits for items that load late, even across a reload", () => {
    night();
    const { window } = load({ items: undefined }).getState();
    show(false);
    show(true);
    close();
    pass(MIN);
    const options: AwayOptions = {};
    const t = load(options);
    expect(t.getState().window).toEqual(window);
    options.items = [item("late", T0 + 2 * HOUR)];
    expect(awayItems(options.items, t.getState().window)).toHaveLength(1);
    show(false);
    expect(t.getState().window).toEqual(window);
  });

  it("grows over a second absence instead of starting over", () => {
    night();
    const items = [item("a", T0 + HOUR)];
    load({ items });
    pass(HOUR);
    close();
    pass(12 * HOUR);
    expect(load({ items }).getState().window).toEqual([T0, T0 + 25 * HOUR]);
  });

  it("with nothing to report is dropped on leaving, so the next one starts from there", () => {
    night();
    const t = load({ items: [] });
    // Not at once: a cached list may be replaced by the fresh one a moment later.
    expect(t.getState().window).not.toBeNull();
    pass(HOUR);
    close();
    pass(12 * HOUR);
    expect(load({ items: [] }).getState().window).toEqual([T0 + 13 * HOUR, T0 + 25 * HOUR]);
  });

  it("with nothing to report does not stretch the next one in a tab never hidden", () => {
    night();
    const t = load({ items: [item("older", T0 - HOUR)] });
    pass(HOUR);
    move();
    pass(12 * HOUR);
    move();
    expect(t.getState().window).toEqual([T0 + 13 * HOUR, T0 + 25 * HOUR]);
  });

  it("is kept when only the widget unmounts, whatever the items say by then", () => {
    night();
    load({ items: [] });
    pass(MIN);
    for (const off of offs.splice(0)) off();
    expect(stored()).toEqual({ a: T0 + 12 * HOUR + MIN, w: [T0, T0 + 12 * HOUR] });
  });

  it("goes for good when dismissed", () => {
    night();
    const t = load();
    const listener = vi.fn();
    t.subscribe(listener);
    pass(MIN);
    t.dismiss({});
    expect(listener).toHaveBeenCalledTimes(1);
    expect(t.getState()).toEqual({ active: T0 + 12 * HOUR + MIN, window: null });
    close();
    pass(SEC);
    expect(load().getState().window).toBeNull();
  });
});

describe("several tabs", () => {
  /** A write by another tab: the storage changes and this tab hears of it. */
  const other = (value: unknown) => {
    localStorage.setItem("k", JSON.stringify(value));
    window.dispatchEvent(new Event("storage"));
  };

  it("being active in one is not being away in the others", () => {
    const t = load();
    show(false);
    pass(10 * HOUR);
    other({ a: T0 + 10 * HOUR - MIN, w: null });
    show(true);
    expect(t.getState().window).toBeNull();
  });

  it("dismissing in one dismisses in all, and they hear of it at once", () => {
    load();
    close();
    pass(8 * HOUR);
    const t = load();
    const listener = vi.fn();
    const off = t.subscribe(listener);
    expect(t.getState().window).not.toBeNull();
    other({ a: Date.now(), w: null });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(t.getState().window).toBeNull();
    move();
    show(false);
    show(true);
    expect(t.getState().window).toBeNull();
    off();
    listener.mockClear();
    other({ a: Date.now(), w: null });
    expect(listener).not.toHaveBeenCalled();
  });

  it("shares one tracker per key within a page", () => {
    const t = load({}, "widgo-away");
    expect(awayTracker()).toBe(t);
    expect(awayTracker("widgo-away")).toBe(t);
    expect(awayTracker("k")).not.toBe(t);
  });
});

describe("clocks", () => {
  it("treats a last activity in the future as now", () => {
    localStorage.setItem("k", JSON.stringify({ a: T0 + 900 * HOUR, w: null }));
    const t = load();
    expect(t.getState()).toEqual({ active: T0, window: null });
    close();
    pass(5 * HOUR);
    expect(load().getState().window).toEqual([T0, T0 + 5 * HOUR]);
  });

  it("cuts an open window at now, and drops one that has not started", () => {
    localStorage.setItem(
      "k",
      JSON.stringify({ a: T0 + 50 * HOUR, w: [T0 - 9 * HOUR, T0 + 50 * HOUR] }),
    );
    expect(load().getState().window).toEqual([T0 - 9 * HOUR, T0]);
    localStorage.setItem(
      "k",
      JSON.stringify({ a: T0 + 50 * HOUR, w: [T0 + 9 * HOUR, T0 + 50 * HOUR] }),
    );
    expect(load().getState().window).toBeNull();
  });

  it("leaves with the current time after the clock was set back", () => {
    const t = load();
    vi.setSystemTime(T0 - 5 * HOUR);
    show(false);
    expect(t.getState()).toEqual({ active: T0 - 5 * HOUR, window: null });
  });

  it("notices input after the clock was set back", () => {
    const t = load();
    vi.setSystemTime(T0 - 5 * HOUR);
    move();
    expect(t.getState().active).toBe(T0 - 5 * HOUR);
  });

  it("reports nothing when a machine wakes up in 1970 and then corrects itself", () => {
    load();
    close();
    vi.setSystemTime(5 * MIN);
    load();
    close();
    vi.setSystemTime(T0 + HOUR);
    expect(load().getState()).toEqual({ active: T0 + HOUR, window: null });
  });
});

describe("storage", () => {
  it("reads bad data as a first visit", () => {
    for (const raw of [
      "{",
      "null",
      "[]",
      "7",
      "{}",
      '{"a":"x","w":null}',
      '{"a":null,"w":null}',
      `{"a":${T0},"w":[1,2]}`,
      `{"a":${T0},"w":[${T0},${T0 - 1}]}`,
      `{"a":${T0},"w":"x"}`,
      `{"a":${T0}}`,
      '{"a":5,"w":null}',
    ]) {
      localStorage.setItem("k", raw);
      forgetAwayTrackers();
      expect(awayTracker("k").getState(), raw).toEqual(blank);
    }
    localStorage.setItem("k", "{");
    expect(load().getState()).toEqual({ active: T0, window: null });
  });

  it("starts over when the host clears it", () => {
    const t = load();
    localStorage.clear();
    expect(t.getState()).toEqual(blank);
    expect(t.getState()).toBe(t.getState());
    show(false);
    expect(t.getState()).toEqual({ active: T0, window: null });
  });

  it("with a null key touches no storage, and still notices a tab left open", () => {
    const getItem = vi.fn();
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem, setItem });
    const t = load({}, null);
    expect(awayTracker(null)).not.toBe(t);
    show(false);
    pass(9 * HOUR);
    show(true);
    expect(t.getState().window).toEqual([T0, T0 + 9 * HOUR]);
    t.dismiss({});
    expect(t.getState().window).toBeNull();
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("keeps working in memory when it can't be read", () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("blocked");
      },
    });
    const t = load();
    show(false);
    pass(9 * HOUR);
    show(true);
    expect(t.getState().window).toEqual([T0, T0 + 9 * HOUR]);
  });

  it("removes a value it can no longer update, or every load would show the same digest", () => {
    let value: string | null = JSON.stringify({ a: T0 - 9 * HOUR, w: null });
    vi.stubGlobal("localStorage", {
      getItem: () => value,
      setItem() {
        throw new Error("quota");
      },
      removeItem() {
        value = null;
      },
    });
    const t = load();
    expect(t.getState().window).toEqual([T0 - 9 * HOUR, T0]);
    expect(value).toBeNull();
    t.dismiss({});
    expect(t.getState().window).toBeNull();
    close();
    expect(load().getState().window).toBeNull();
  });

  it("on the server reads nothing, shares nothing and stays blank", () => {
    const win = globalThis.window;
    // @ts-expect-error simulating a server without window
    delete globalThis.window;
    try {
      const t = awayTracker("k");
      expect(awayTracker("k")).not.toBe(t);
      expect(t.getState()).toEqual(blank);
    } finally {
      globalThis.window = win;
    }
  });
});

describe("the host's record", () => {
  const saves: number[] = [];
  const save = (d: Date) => {
    saves.push(d.getTime());
  };
  /** A load with the server's value in hand. */
  const host = (lastSeen: number | null, options: AwayOptions = {}) => {
    for (const off of offs.splice(0)) off();
    const t = awayTracker(null);
    if (lastSeen !== null) t.seed(lastSeen);
    offs.push(t.watch(() => ({ save, ...options })));
    return t;
  };
  beforeEach(() => {
    saves.length = 0;
  });

  it("opens the window from it, and does not save while the digest is open", () => {
    const t = host(T0 - 12 * HOUR);
    expect(t.getState().window).toEqual([T0 - 12 * HOUR, T0]);
    pass(HOUR);
    move();
    show(false);
    show(true);
    expect(saves).toEqual([]);
    t.dismiss({ save });
    expect(saves).toEqual([T0 + HOUR]);
  });

  it("saves a first visit, then every five minutes of activity, then on leaving", () => {
    const t = host(null);
    expect(t.getState().window).toBeNull();
    expect(saves).toEqual([T0]);
    pass(4 * MIN);
    move();
    expect(saves).toHaveLength(1);
    pass(MIN);
    move();
    expect(saves).toEqual([T0, T0 + 5 * MIN]);
    pass(MIN);
    show(false);
    expect(saves[2]).toBe(T0 + 6 * MIN);
    // Leaving fires two events; one save is enough.
    visible = true;
    window.dispatchEvent(new Event("pagehide"));
    expect(saves).toHaveLength(3);
  });

  it("saves on leaving once there was nothing to report", () => {
    host(T0 - 12 * HOUR, { items: [] });
    expect(saves).toEqual([]);
    pass(MIN);
    show(false);
    expect(saves).toEqual([T0 + MIN]);
  });

  it("saves when they were last there, not when the screen went dark", () => {
    host(T0 - MIN);
    pass(9 * HOUR);
    show(false);
    expect(saves).toEqual([T0]);
  });

  it("closes when another tab or device moved on, and ignores late echoes", () => {
    const t = host(T0 - 12 * HOUR);
    t.seed(T0 - 12 * HOUR);
    t.seed(T0 - 13 * HOUR);
    expect(t.getState().window).toEqual([T0 - 12 * HOUR, T0]);
    t.seed(T0 - MIN);
    expect(t.getState()).toEqual({ active: T0 - MIN, window: null });
  });

  it("reads a value that is no time as a first visit", () => {
    const t = host(Number.NaN);
    expect(t.getState()).toEqual({ active: T0, window: null });
  });
});
