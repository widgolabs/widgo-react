import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  differs,
  EMPTY,
  forgetShelfStores,
  lean,
  type ShelfEntry,
  sharedIds,
  shareLink,
  shelfStore,
} from "../../src/core/shelf";

const a: ShelfEntry = { id: "a", title: "Aria", fields: { price: "$999", ram: 16 } };
const b: ShelfEntry = { id: "b", title: "Birch", image: "/b.png", href: "/b" };
const c: ShelfEntry = { id: "c", title: "Cobalt" };
const stored = (key = "k") => JSON.parse(localStorage.getItem(key) as string);

beforeEach(() => {
  localStorage.clear();
  forgetShelfStores();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("shelfStore", () => {
  it("starts empty", () => {
    expect(shelfStore("k").getState()).toEqual(EMPTY);
  });

  it("keeps an item, stores it and notifies once with what happened", () => {
    const s = shelfStore("k");
    const listener = vi.fn();
    s.subscribe(listener);
    expect(s.add(a)).toBe("added");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(s.getState().items).toEqual([a]);
    expect(s.getState().notice).toEqual({ kind: "added", title: "Aria", count: 1, n: 1 });
    expect(stored()).toEqual([a]);
    // A reload: a new store reads what the last one wrote.
    forgetShelfStores();
    expect(shelfStore("k").getState().items).toEqual([a]);
  });

  it("keeps an item at a place, and at the end without one", () => {
    const s = shelfStore("k");
    const ids = () => s.getState().items.map((e) => e.id);
    s.setMax(6);
    s.add(a);
    s.add(b);
    expect(s.add(c, 1)).toBe("added");
    expect(ids()).toEqual(["a", "c", "b"]);
    expect(stored().map((e: ShelfEntry) => e.id)).toEqual(["a", "c", "b"]);
    s.add({ id: "d", title: "Dune" }, 0);
    s.add({ id: "e", title: "Elm" }, 99);
    s.add({ id: "f", title: "Fjord" });
    expect(ids()).toEqual(["d", "a", "c", "b", "e", "f"]);
    // Asking for a place doesn't move what is already there.
    expect(s.add(b, 0)).toBe("already");
    expect(ids()).toEqual(["d", "a", "c", "b", "e", "f"]);
  });

  it("refuses a second one of the same id, and tells repeats apart", () => {
    const s = shelfStore("k");
    s.add(a);
    const { items } = s.getState();
    expect(s.add({ ...a, title: "Other" })).toBe("already");
    expect(s.add(a)).toBe("already");
    expect(s.getState().items).toBe(items);
    expect(s.getState().notice).toMatchObject({ kind: "already", n: 3 });
  });

  it("refuses more than max, and keeps what is already there when max drops", () => {
    const s = shelfStore("k");
    s.setMax(2);
    s.add(a);
    s.add(b);
    expect(s.add(c)).toBe("full");
    expect(s.getState().notice).toMatchObject({ kind: "full", title: "Cobalt", count: 2 });
    s.setMax(1);
    expect(s.getState().items).toHaveLength(2);
  });

  it("notifies about max only when it changes", () => {
    const s = shelfStore("k");
    const listener = vi.fn();
    s.subscribe(listener);
    s.setMax(4);
    expect(listener).not.toHaveBeenCalled();
    s.setMax(6);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("removes one, clears all, and stays quiet when there is nothing to do", () => {
    const s = shelfStore("k");
    s.add(a);
    s.add(b);
    s.remove("a");
    expect(s.getState().items).toEqual([b]);
    expect(s.getState().notice).toMatchObject({ kind: "removed", title: "Aria", count: 1 });
    s.clear();
    expect(s.getState().items).toEqual([]);
    expect(s.getState().notice?.kind).toBe("cleared");
    const listener = vi.fn();
    s.subscribe(listener);
    s.remove("a");
    s.clear();
    expect(listener).not.toHaveBeenCalled();
  });

  it("stores only the known fields, of types JSON can hold", () => {
    const s = shelfStore("k");
    const odd = {
      ...a,
      secret: "x",
      image: 7,
      fields: { price: "$1", n: 2, bad: {}, nan: Number.NaN },
    } as unknown as ShelfEntry;
    s.add(odd);
    const clean = { id: "a", title: "Aria", fields: { price: "$1", n: 2 } };
    expect(s.getState().items).toEqual([clean]);
    expect(stored()).toEqual([clean]);
  });

  it("drops malformed stored items one by one, and repeats", () => {
    localStorage.setItem(
      "k",
      JSON.stringify([
        a,
        null,
        3,
        "x",
        { id: "", title: "No id" },
        { id: "t" },
        { id: 4, title: "Number" },
        { id: "a", title: "Again" },
        { id: "z", title: "Zed", image: 1, href: {}, fields: "no" },
      ]),
    );
    expect(shelfStore("k").getState().items).toEqual([a, { id: "z", title: "Zed" }]);
  });

  it("reads corrupt storage as empty and can still keep things", () => {
    for (const raw of ["{", "null", "{}", '"a"', "7"]) {
      forgetShelfStores();
      localStorage.setItem("k", raw);
      const s = shelfStore("k");
      expect(s.getState().items, raw).toEqual([]);
      s.add(a);
      expect(stored(), raw).toEqual([a]);
    }
  });

  it("falls back to memory when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const s = shelfStore("k");
    expect(s.add(a)).toBe("added");
    expect(s.getState().items).toEqual([a]);
    s.remove("a");
    expect(s.getState().items).toEqual([]);
  });

  it("falls back to memory when storage is full, without losing what was stored", () => {
    let room = true;
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (!room) throw new Error("quota");
        data.set(k, v);
      },
    });
    const s = shelfStore("k");
    s.add(a);
    room = false;
    expect(s.add(b)).toBe("added");
    expect(s.getState().items).toEqual([a, b]);
  });

  it("follows another tab through the storage event, for its own key only", () => {
    const s = shelfStore("k");
    const listener = vi.fn();
    const off = s.subscribe(listener);
    localStorage.setItem("k", JSON.stringify([b]));
    window.dispatchEvent(new StorageEvent("storage", { key: "other" }));
    expect(listener).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent("storage", { key: "k" }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(s.getState().items).toEqual([b]);
    // Nothing happened here, so there is nothing to announce here.
    expect(s.getState().notice).toBeNull();
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(listener).toHaveBeenCalledTimes(2);
    expect(s.getState().items).toEqual([]);
    off();
    window.dispatchEvent(new StorageEvent("storage", { key: "k" }));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("is one store per key, and null is one page-wide shelf that is never stored", () => {
    expect(shelfStore("k")).toBe(shelfStore("k"));
    expect(shelfStore("k")).not.toBe(shelfStore("other"));
    expect(shelfStore()).toBe(shelfStore("widgo-shelf"));
    shelfStore(null).add(a);
    expect(shelfStore(null).getState().items).toEqual([a]);
    expect(shelfStore("k").getState().items).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it("never shares a store between requests on the server", () => {
    vi.stubGlobal("window", undefined);
    shelfStore("k").add(a);
    expect(shelfStore("k").getState().items).toEqual([]);
  });
});

describe("share links", () => {
  const base = "https://shop.test/laptops?sort=price#top";

  it("carries ids only, beside the page's own query and hash", () => {
    const link = shareLink(base, "shelf", ["a", "b"]);
    expect(link).toBe("https://shop.test/laptops?sort=price&shelf=a,b#top");
    expect(sharedIds(link, "shelf", 4)).toEqual(["a", "b"]);
  });

  it("round-trips ids with commas, spaces, percents, ampersands and emoji", () => {
    const ids = ["a,b", "c d", "100%", "x&y=z", "💻", "a+b", "%2C"];
    expect(sharedIds(shareLink(base, "s", ids), "s", 9)).toEqual(ids);
  });

  it("removes the parameter when there are no ids", () => {
    expect(shareLink("https://shop.test/?shelf=a,b&q=1#x", "shelf", [])).toBe(
      "https://shop.test/?q=1#x",
    );
    expect(shareLink("https://shop.test/?shelf=a", "shelf", [])).toBe("https://shop.test/");
  });

  it("takes at most max ids, without repeats, blanks or undecodable ones", () => {
    const at = (q: string, max = 4) => sharedIds(`https://shop.test/?shelf=${q}`, "shelf", max);
    expect(at("a,,b,a,c", 2)).toEqual(["a", "b"]);
    expect(at("%25E0%25A4%25A,b")).toEqual(["b"]);
    expect(at("")).toEqual([]);
    expect(sharedIds("https://shop.test/", "shelf", 4)).toEqual([]);
  });
});

describe("lean", () => {
  it("is 1 to 3 degrees either way, and always the same for an id", () => {
    const ids = ["", "💻", ...Array.from({ length: 60 }, (_, i) => `laptop-${i}`)];
    const all = ids.map(lean);
    for (const degrees of all) {
      expect(Math.abs(degrees)).toBeGreaterThanOrEqual(1);
      expect(Math.abs(degrees)).toBeLessThanOrEqual(3);
    }
    expect(ids.map(lean)).toEqual(all);
    expect(new Set(all).size).toBeGreaterThan(5);
    expect(all.some((d) => d < 0) && all.some((d) => d > 0)).toBe(true);
  });
});

describe("differs", () => {
  it("compares what the visitor reads, and counts missing as a value", () => {
    const item = (fields?: ShelfEntry["fields"]) => ({ id: "x", title: "X", fields });
    expect(differs([item({ ram: 16 }), item({ ram: "16" })], "ram")).toBe(false);
    expect(differs([item({ ram: 16 }), item({ ram: 32 })], "ram")).toBe(true);
    expect(differs([item({ ram: 16 }), item()], "ram")).toBe(true);
    expect(differs([item(), item({})], "ram")).toBe(false);
    expect(differs([item({ ram: 16 })], "ram")).toBe(false);
  });
});
