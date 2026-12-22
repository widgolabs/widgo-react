import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ConsentOptions, createConsent } from "../../src/core/consent";

const categories = [
  { id: "necessary", label: "Necessary", required: true },
  { id: "analytics", label: "Analytics" },
  { id: "marketing", label: "Marketing" },
];

const make = (options: Partial<ConsentOptions> = {}) => createConsent({ categories, ...options });

function memory(initial: string | null = null) {
  let value = initial;
  return {
    get: vi.fn(() => value),
    set: vi.fn((v: string) => {
      value = v;
    }),
    peek: () => value,
  };
}

const record = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    v: "1",
    at: new Date().toISOString(),
    c: { analytics: true, marketing: false },
    ...over,
  });

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("createConsent", () => {
  it("starts undecided: required categories on, optional ones off", () => {
    const consent = make();
    expect(consent.get()).toEqual({
      decided: false,
      categories: { necessary: true, analytics: false, marketing: false },
      at: null,
      open: false,
    });
    expect(consent.getState()).toBe(consent.get());
    expect(consent.has("necessary")).toBe(true);
    expect(consent.has("analytics")).toBe(false);
    expect(consent.has("unknown")).toBe(false);
    expect(consent.record()).toBeNull();
    expect(consent.version).toBe("1");
    expect(consent.categories).toBe(categories);
  });

  it("accepts all, rejects all and notifies", () => {
    const consent = make();
    const listener = vi.fn();
    const off = consent.subscribe(listener);
    consent.acceptAll();
    expect(consent.has("analytics")).toBe(true);
    expect(consent.has("marketing")).toBe(true);
    expect(consent.get().decided).toBe(true);
    expect(typeof consent.get().at).toBe("string");
    consent.rejectAll();
    expect(consent.has("analytics")).toBe(false);
    expect(consent.has("necessary")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    consent.acceptAll();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("saves a partial map, keeps required ones on and drops unknown ids", () => {
    const consent = make();
    consent.save({ analytics: true, necessary: false, bogus: true });
    expect(consent.get().categories).toEqual({
      necessary: true,
      analytics: true,
      marketing: false,
    });
    consent.save({ marketing: true });
    expect(consent.get().categories).toEqual({
      necessary: true,
      analytics: true,
      marketing: true,
    });
  });

  it("returns the record for the host to log", () => {
    vi.useFakeTimers({ now: new Date("2026-12-22T10:00:00.000Z") });
    const consent = make({ version: "2026-12" });
    consent.save({ analytics: true });
    expect(consent.record()).toEqual({
      version: "2026-12",
      at: "2026-12-22T10:00:00.000Z",
      categories: { necessary: true, analytics: true, marketing: false },
    });
  });

  it("closes the preferences on a choice, and opens and closes them on request", () => {
    const consent = make();
    consent.open();
    expect(consent.get().open).toBe(true);
    consent.close();
    expect(consent.get().open).toBe(false);
    consent.open();
    consent.rejectAll();
    expect(consent.get().open).toBe(false);
  });

  describe("local storage", () => {
    it("round-trips the record under the key", () => {
      vi.useFakeTimers({ now: new Date("2026-12-22T10:00:00.000Z") });
      make({ key: "cc" }).save({ analytics: true });
      expect(JSON.parse(localStorage.getItem("cc") as string)).toEqual({
        v: "1",
        at: "2026-12-22T10:00:00.000Z",
        c: { analytics: true, marketing: false },
      });
      const again = make({ key: "cc" });
      expect(again.get().decided).toBe(true);
      expect(again.has("analytics")).toBe(true);
      expect(again.get().at).toBe("2026-12-22T10:00:00.000Z");
    });

    it("uses widgo-consent by default and reset clears it", () => {
      const consent = make();
      consent.acceptAll();
      expect(localStorage.getItem("widgo-consent")).not.toBeNull();
      consent.reset();
      expect(localStorage.getItem("widgo-consent")).toBeNull();
      expect(consent.get().decided).toBe(false);
      expect(consent.has("analytics")).toBe(false);
      expect(make().get().decided).toBe(false);
    });

    it("keeps working in memory when storage throws", () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      const consent = make();
      expect(consent.get().decided).toBe(false);
      consent.acceptAll();
      expect(consent.has("analytics")).toBe(true);
      consent.reset();
      expect(consent.get().decided).toBe(false);
    });
  });

  describe("cookie storage", () => {
    /** A cookie jar that honours Max-Age=0, recording every write. */
    function jar(initial: Record<string, string> = {}) {
      const cookies = new Map(Object.entries(initial));
      const writes: string[] = [];
      vi.spyOn(document, "cookie", "get").mockImplementation(() =>
        [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      );
      vi.spyOn(document, "cookie", "set").mockImplementation((v: string) => {
        writes.push(v);
        const [pair = "", ...attrs] = v.split("; ");
        const name = pair.slice(0, pair.indexOf("="));
        if (attrs.includes("Max-Age=0")) cookies.delete(name);
        else cookies.set(name, pair.slice(name.length + 1));
      });
      return { cookies, writes };
    }

    it("writes the cookie with its attributes and reads it back", () => {
      const { writes } = jar();
      make({ storage: "cookie", maxAgeDays: 30 }).save({ marketing: true });
      expect(writes).toHaveLength(1);
      const [pair, ...attrs] = (writes[0] as string).split("; ");
      expect(pair?.startsWith("widgo-consent=")).toBe(true);
      expect(attrs).toEqual(["Path=/", `Max-Age=${30 * 86400}`, "SameSite=Lax"]);
      const json = JSON.parse(decodeURIComponent((pair as string).slice("widgo-consent=".length)));
      expect(json.c).toEqual({ analytics: false, marketing: true });
      const again = make({ storage: "cookie" });
      expect(again.has("marketing")).toBe(true);
      expect(again.has("analytics")).toBe(false);
      expect(localStorage.length).toBe(0);
    });

    it("finds its cookie among others and reset expires it", () => {
      const { cookies } = jar({ other: "1", cc: encodeURIComponent(record()), last: "2" });
      const consent = make({ storage: "cookie", key: "cc" });
      expect(consent.has("analytics")).toBe(true);
      consent.reset();
      expect([...cookies.keys()]).toEqual(["other", "last"]);
    });

    it("adds Secure on https", () => {
      const { writes } = jar();
      vi.spyOn(window, "location", "get").mockReturnValue({ protocol: "https:" } as Location);
      make({ storage: "cookie" }).acceptAll();
      expect(writes[0]).toMatch(/; SameSite=Lax; Secure$/);
    });

    it("treats a cookie that isn't valid encoding as undecided", () => {
      jar({ "widgo-consent": "%E0%A4%A" });
      expect(make({ storage: "cookie" }).get().decided).toBe(false);
    });
  });

  describe("custom storage", () => {
    it("reads and writes through get and set", () => {
      const store = memory(record());
      const consent = make({ storage: store });
      expect(consent.has("analytics")).toBe(true);
      consent.rejectAll();
      expect(JSON.parse(store.peek() as string).c).toEqual({ analytics: false, marketing: false });
      consent.reset();
      expect(store.peek()).toBe("");
      expect(make({ storage: store }).get().decided).toBe(false);
    });
  });

  describe("an invalid record counts as undecided", () => {
    const cases: [string, string | null][] = [
      ["nothing stored", null],
      ["corrupt JSON", "{nope"],
      ["not an object", "42"],
      ["null", "null"],
      ["another version", record({ v: "0" })],
      ["a missing id", record({ c: { analytics: true } })],
      ["a non-boolean choice", record({ c: { analytics: "yes", marketing: false } })],
      ["no choices", record({ c: null })],
      ["a bad timestamp", record({ at: "yesterday" })],
      ["a missing timestamp", record({ at: 5 })],
      ["an expired decision", record({ at: new Date(Date.now() - 366 * 864e5).toISOString() })],
    ];
    for (const [name, value] of cases) {
      it(name, () => {
        const consent = make({ storage: memory(value) });
        expect(consent.get().decided).toBe(false);
        expect(consent.has("analytics")).toBe(false);
        expect(consent.has("necessary")).toBe(true);
      });
    }

    it("asks again after a version bump", () => {
      const store = memory();
      make({ storage: store, version: "a" }).acceptAll();
      expect(make({ storage: store, version: "a" }).get().decided).toBe(true);
      expect(make({ storage: store, version: "b" }).get().decided).toBe(false);
    });

    it("honours maxAgeDays", () => {
      const old = record({ at: new Date(Date.now() - 10 * 864e5).toISOString() });
      expect(make({ storage: memory(old), maxAgeDays: 30 }).get().decided).toBe(true);
      expect(make({ storage: memory(old), maxAgeDays: 7 }).get().decided).toBe(false);
    });

    it("ignores ids it no longer knows", () => {
      const store = memory(record({ c: { analytics: true, marketing: true, gone: true } }));
      expect(make({ storage: store }).get().categories).toEqual({
        necessary: true,
        analytics: true,
        marketing: true,
      });
    });
  });

  describe("on the server", () => {
    it("never touches storage and grants only required categories", () => {
      const win = globalThis.window;
      const getItem = vi.spyOn(Storage.prototype, "getItem");
      const store = memory(record());
      // @ts-expect-error simulating a server without window
      delete globalThis.window;
      try {
        for (const storage of ["local", "cookie", store] as const) {
          const consent = make({ storage });
          expect(consent.get().decided).toBe(false);
          expect(consent.has("analytics")).toBe(false);
          expect(consent.has("necessary")).toBe(true);
          consent.acceptAll();
          consent.reset();
        }
      } finally {
        globalThis.window = win;
      }
      expect(getItem).not.toHaveBeenCalled();
      expect(store.get).not.toHaveBeenCalled();
      expect(store.set).not.toHaveBeenCalled();
    });
  });
});
