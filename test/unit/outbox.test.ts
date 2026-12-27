import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  conflicted,
  createOutbox,
  EMPTY,
  type Outbox,
  type OutboxItem,
  type OutboxOptions,
  refused,
} from "../../src/core/outbox";
import { createDisk, setLocks, setOnline, slow, stubLocks } from "../helpers/outbox";

type Send = OutboxOptions["send"];

/** Every outbox of a test, so nothing of it outlives the test. */
let made: Outbox[] = [];
const make = (options: Partial<OutboxOptions> & { send: Send }): Outbox => {
  const outbox = createOutbox(options);
  made.push(outbox);
  return outbox;
};
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const labels = (o: Outbox) => o.getState().items.map((i) => i.label);
const statuses = (o: Outbox) => o.getState().items.map((i) => i.status);
const add = (o: Outbox, label: string, key?: string, more = {}) =>
  o.add({ label, payload: label, ...(key !== undefined && { key }), ...more });

/** A `send` whose every call is settled by hand. */
function manual() {
  const calls: { item: OutboxItem; signal: AbortSignal; done(): void; fail(e?: unknown): void }[] =
    [];
  const send: Send = (item, { signal }) => {
    const { promise, done, fail } = slow();
    calls.push({ item, signal, done, fail });
    return promise;
  };
  return { calls, send, sent: () => calls.map((c) => c.item.label) };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-26T10:00:00Z") });
  // No jitter unless a test asks for it.
  vi.spyOn(Math, "random").mockReturnValue(0);
  localStorage.clear();
  setLocks();
});

afterEach(async () => {
  for (const outbox of made) outbox.clear();
  made = [];
  await tick(20_000);
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("adding and sending", () => {
  it("starts empty", () => {
    expect(make({ send: vi.fn() }).getState()).toEqual(EMPTY);
  });

  it("sends a change with its payload, a stable id and a signal", async () => {
    const send = vi.fn<Send>();
    const o = make({ send });
    const id = o.add({ label: "Renamed", payload: { title: "x" }, detail: "Board" });
    expect(o.getState()).toMatchObject({ status: "sending", waiting: 1, needs: 0, kept: false });
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    const [item, { signal }] = send.mock.calls[0] as Parameters<Send>;
    expect(item).toMatchObject({ id, label: "Renamed", detail: "Board", payload: { title: "x" } });
    expect(item.attempts).toBe(1);
    expect(signal.aborted).toBe(false);
    expect(o.getState()).toMatchObject({ items: [], status: "empty", allSent: 1, kept: true });
  });

  it("gives every change its own id", () => {
    const o = make({ send: vi.fn() });
    const ids = Array.from({ length: 200 }, (_, i) => add(o, `${i}`));
    expect(new Set(ids).size).toBe(200);
    expect(ids.every((id) => /^[0-9a-f]{32}$/.test(id))).toBe(true);
  });

  it("sends one key in order, one at a time, and other keys beside it up to the limit", async () => {
    const { calls, send, sent } = manual();
    const o = make({ send, limit: 2 });
    add(o, "a1", "a");
    add(o, "a2", "a");
    add(o, "b1", "b");
    add(o, "c1", "c");
    await tick();
    expect(sent()).toEqual(["a1", "b1"]);
    calls[1]?.done();
    await tick();
    expect(sent()).toEqual(["a1", "b1", "a2" /* never before a1 */].slice(0, 2).concat("c1"));
    calls[0]?.done();
    await tick();
    expect(sent()).toEqual(["a1", "b1", "c1", "a2"]);
  });

  it("treats items without a key as independent", async () => {
    const { send, sent } = manual();
    const o = make({ send, limit: 9 });
    add(o, "1");
    add(o, "2");
    add(o, "3");
    await tick();
    expect(sent()).toEqual(["1", "2", "3"]);
  });

  it("takes prototype names as keys like any other", async () => {
    const { calls, send, sent } = manual();
    const o = make({ send, limit: 9 });
    for (const key of ["__proto__", "constructor", "toString", ""]) {
      add(o, `${key}1`, key);
      add(o, `${key}2`, key);
    }
    await tick();
    expect(sent()).toEqual(["__proto__1", "constructor1", "toString1", "1"]);
    for (const c of [...calls]) c.done();
    await tick();
    expect(sent().slice(4)).toEqual(["__proto__2", "constructor2", "toString2", "2"]);
  });

  it("copes with a send that throws at once, and one that isn't async", async () => {
    let first = true;
    const o = make({
      send() {
        if (first) {
          first = false;
          throw refused("No.");
        }
      },
    });
    const id = add(o, "a");
    await tick();
    expect(o.getState().items[0]).toMatchObject({ status: "failed", reason: "No." });
    o.retry(id);
    await tick();
    expect(o.getState().status).toBe("empty");
  });

  it("lets send add and discard without upsetting the order", async () => {
    const seen: string[] = [];
    const o: Outbox = make({
      send(item) {
        seen.push(item.label);
        if (item.label === "a") add(o, "from a", "k");
      },
    });
    add(o, "a", "k");
    add(o, "b", "k");
    await tick();
    expect(seen).toEqual(["a", "b", "from a"]);
  });

  it("carries a huge queue through", async () => {
    const seen: string[] = [];
    const o = make({ send: (i) => void seen.push(i.label), limit: 5 });
    setOnline(false);
    for (let i = 0; i < 500; i++) add(o, `${i}`, `k${i % 7}`);
    expect(o.getState().waiting).toBe(500);
    setOnline(true);
    await tick();
    expect(seen).toHaveLength(500);
    expect(o.getState().status).toBe("empty");
  });

  it("notifies once per change, and not at all when nothing changed", async () => {
    const { send } = manual();
    const o = make({ send });
    const listener = vi.fn();
    const off = o.subscribe(listener);
    add(o, "a", "k");
    expect(listener).toHaveBeenCalledTimes(1);
    o.discard("nobody");
    o.retry("nobody");
    window.dispatchEvent(new Event("online"));
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    off();
    add(o, "b", "k");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the identity of items that didn't change", async () => {
    const { calls, send } = manual();
    const o = make({ send, limit: 1 });
    add(o, "a");
    add(o, "b");
    await tick();
    const [, b] = o.getState().items;
    calls[0]?.fail(refused());
    await tick();
    expect(o.getState().items[1]).not.toBe(b);
    const [a] = o.getState().items;
    calls[1]?.fail(refused());
    await tick();
    expect(o.getState().items[0]).toBe(a);
  });
});

describe("replace", () => {
  it("takes the place of the last waiting change with the same key, under a new id", async () => {
    const { calls, send, sent } = manual();
    const o = make({ send, limit: 1 });
    add(o, "sending", "k");
    await tick();
    const old = add(o, "draft 1", "k");
    add(o, "other", "z");
    const id = add(o, "draft 2", "k", { replace: true });
    expect(id).not.toBe(old);
    expect(labels(o)).toEqual(["sending", "draft 2", "other"]);
    calls[0]?.done();
    await tick();
    calls[1]?.done();
    await tick();
    expect(sent()).toEqual(["sending", "draft 2", "other"]);
  });

  it("never replaces one being sent", async () => {
    const { calls, send, sent } = manual();
    const o = make({ send });
    add(o, "1", "k");
    await tick();
    add(o, "2", "k", { replace: true });
    expect(labels(o)).toEqual(["1", "2"]);
    expect(calls[0]?.signal.aborted).toBe(false);
    calls[0]?.done();
    await tick();
    expect(sent()).toEqual(["1", "2"]);
  });

  it("replaces a refused one, which would hold it back otherwise", async () => {
    const seen: string[] = [];
    const o = make({
      send(item) {
        seen.push(item.label);
        if (item.label === "too long") throw refused("Too long.");
      },
    });
    add(o, "too long", "k");
    await tick();
    add(o, "short", "k", { replace: true });
    await tick();
    expect(seen).toEqual(["too long", "short"]);
    expect(o.getState().status).toBe("empty");
  });

  it("only touches the last one, and does nothing without a key", () => {
    const o = make({ send: manual().send });
    setOnline(false);
    add(o, "1", "k");
    add(o, "2", "k");
    add(o, "3", "k", { replace: true });
    add(o, "4");
    add(o, "5", undefined, { replace: true });
    expect(labels(o)).toEqual(["1", "3", "4", "5"]);
  });
});

describe("refusals", () => {
  it("parks a refused item with its reason and holds back only its own key", async () => {
    const { calls, send, sent } = manual();
    const o = make({ send });
    add(o, "a1", "a");
    add(o, "a2", "a");
    await tick();
    calls[0]?.fail(refused("The title is too long."));
    await tick(120_000);
    add(o, "b1", "b");
    await tick();
    expect(sent()).toEqual(["a1", "b1"]);
    expect(o.getState().items[0]).toMatchObject({
      status: "failed",
      reason: "The title is too long.",
    });
    calls[1]?.done();
    await tick();
    expect(o.getState()).toMatchObject({ status: "needs", needs: 1, waiting: 1, allSent: 0 });
  });

  it("parks a conflict, and takes any error with the shape", async () => {
    class Refusal extends Error {
      outbox = "conflict" as const;
    }
    const errors: unknown[] = [conflicted("Changed by Mara."), new Refusal(), { outbox: "failed" }];
    const o = make({ send: () => Promise.reject(errors.shift()) });
    add(o, "a");
    add(o, "b");
    add(o, "c");
    await tick();
    expect(o.getState().items.map(({ status, reason }) => [status, reason])).toEqual([
      ["conflict", "Changed by Mara."],
      ["conflict", undefined],
      ["failed", undefined],
    ]);
  });

  it("takes an unknown shape, a string and nothing at all for the network", async () => {
    const errors = [{ outbox: "__proto__" }, "no", undefined, null, 0];
    const send = vi.fn<Send>(() => (errors.length ? Promise.reject(errors.shift()) : undefined));
    const o = make({ send });
    add(o, "a");
    await tick(200_000);
    expect(send).toHaveBeenCalledTimes(6);
    expect(o.getState().status).toBe("empty");
  });

  it("retries one with the same id, and drops the old reason", async () => {
    const { calls, send } = manual();
    const o = make({ send });
    const a = add(o, "a");
    const b = add(o, "b");
    await tick();
    calls[0]?.fail(refused("no"));
    calls[1]?.fail(refused("no"));
    await tick();
    o.retry(a);
    await tick();
    expect(calls).toHaveLength(3);
    expect(calls[2]?.item).toMatchObject({ id: a, attempts: 2 });
    expect(o.getState().items[0]).not.toHaveProperty("reason");
    expect(o.getState().items[1]).toMatchObject({ id: b, status: "failed" });
  });

  it("retries all that were refused, but no conflicts", async () => {
    const errors = [refused(), conflicted(), refused()];
    const o = make({
      send: () => (errors.length ? Promise.reject(errors.shift()) : slow().promise),
    });
    for (const l of ["a", "b", "c"]) add(o, l);
    await tick();
    o.retry();
    await tick();
    expect(statuses(o)).toEqual(["sending", "conflict", "sending"]);
  });

  it("doesn't send twice when Retry is pressed twice", async () => {
    const { calls, send } = manual();
    const o = make({ send });
    const a = add(o, "a");
    await tick();
    calls[0]?.fail(refused());
    await tick();
    o.retry(a);
    o.retry(a);
    o.retry();
    await tick();
    o.retry(a);
    await tick();
    expect(calls).toHaveLength(2);
  });

  it("amends a parked item in its place, before later changes to the same key", async () => {
    const { calls, send, sent } = manual();
    const o = make({ send });
    const a = o.add({ label: "a", detail: "d", payload: 1, key: "k" });
    add(o, "later", "k");
    await tick();
    calls[0]?.fail(conflicted("Changed."));
    await tick();
    const id = o.amend(a, 2) as string;
    expect(id).not.toBe(a);
    await tick();
    expect(calls[1]?.item).toEqual({
      id,
      label: "a",
      detail: "d",
      key: "k",
      payload: 2,
      attempts: 1,
      status: "sending",
    });
    expect(o.amend(id, 3)).toBeUndefined();
    expect(o.amend("nobody", 3)).toBeUndefined();
    calls[1]?.done();
    await tick();
    expect(sent()).toEqual(["a", "a", "later"]);
  });

  it("discards what isn't being sent, and tells the host", async () => {
    const { calls, send, sent } = manual();
    const onDiscard = vi.fn();
    const o = make({ send, onDiscard });
    const a = add(o, "a", "k");
    const b = add(o, "b", "k");
    await tick();
    o.discard(a);
    expect(labels(o)).toEqual(["a", "b"]);
    calls[0]?.fail(refused());
    await tick();
    o.discard(a);
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onDiscard.mock.calls[0]?.[0]).toMatchObject({ id: a });
    await tick();
    expect(sent()).toEqual(["a", "b"]);
    calls[1]?.fail(refused());
    await tick();
    o.discard(b);
    o.discard(b);
    expect(onDiscard).toHaveBeenCalledTimes(2);
    // Given up, not sent.
    expect(o.getState()).toMatchObject({ status: "empty", allSent: 0 });
  });
});

describe("the connection", () => {
  it("doesn't try while the browser says offline, and does once it is back", async () => {
    setOnline(false);
    const send = vi.fn<Send>();
    const o = make({ send });
    add(o, "a");
    await tick(600_000);
    expect(send).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(o.getState()).toMatchObject({ status: "waiting", connection: "offline" });
    setOnline(true);
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("shows that it went offline while something was waiting", async () => {
    const { send } = manual();
    const o = make({ send });
    add(o, "a");
    await tick();
    setOnline(false);
    expect(o.getState()).toMatchObject({ connection: "offline", status: "waiting" });
    setOnline(true);
    expect(o.getState()).toMatchObject({ connection: "ok", status: "sending" });
  });

  it("backs off from one second to a minute", async () => {
    const at: number[] = [];
    const start = Date.now();
    const o = make({
      send() {
        at.push((Date.now() - start) / 1000);
        return Promise.reject(new TypeError("Failed to fetch"));
      },
    });
    add(o, "a");
    await tick();
    expect(o.getState()).toMatchObject({ connection: "failing", status: "waiting" });
    expect(statuses(o)).toEqual(["waiting"]);
    await tick(250_000);
    expect(at).toEqual([0, 1, 3, 7, 15, 31, 63, 123, 183, 243]);
  });

  it("cuts up to half of the wait at random", async () => {
    vi.mocked(Math.random).mockReturnValue(0.999);
    const send = vi.fn<Send>(() => Promise.reject(new Error()));
    const o = make({ send });
    add(o, "a");
    await tick(499);
    expect(send).toHaveBeenCalledTimes(1);
    await tick(3);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("knocks with one at a time while nothing gets through", async () => {
    let up = false;
    const seen: string[] = [];
    const o = make({
      send(item) {
        seen.push(item.label);
        return up ? undefined : Promise.reject(new Error());
      },
    });
    for (let i = 0; i < 50; i++) add(o, `${i}`);
    await tick();
    // The first three were already on their way.
    expect(seen).toHaveLength(3);
    await tick(60_000);
    expect(seen.length).toBeLessThan(10);
    // Not the same one each time.
    expect(new Set(seen).size).toBe(seen.length);
    up = true;
    await tick(60_000);
    expect(o.getState().status).toBe("empty");
  });

  it("doesn't let one bad item stand in the way of the others", async () => {
    const seen: string[] = [];
    const o = make({
      limit: 1,
      send(item) {
        if (item.label === "bad") return Promise.reject(new Error("500"));
        seen.push(item.label);
      },
    });
    add(o, "bad");
    for (let i = 0; i < 20; i++) add(o, `${i}`);
    await tick(5_000);
    expect(seen).toHaveLength(20);
    expect(labels(o)).toEqual(["bad"]);
  });

  it("tries at once on Retry, when it comes back, and when the page is seen again", async () => {
    const send = vi.fn<Send>(() => Promise.reject(new Error()));
    const o = make({ send });
    add(o, "a");
    await tick(8_000);
    let calls = send.mock.calls.length;
    const again = async (act: () => void) => {
      act();
      await tick();
      expect(send).toHaveBeenCalledTimes(++calls);
    };
    await again(() => o.retry());
    await again(() => window.dispatchEvent(new Event("online")));
    await again(() => document.dispatchEvent(new Event("visibilitychange")));
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await tick();
    expect(send).toHaveBeenCalledTimes(calls);
  });

  it("aborts a send that hangs, waits for it to settle and tries again", async () => {
    const { calls, send } = manual();
    const o = make({ send, timeout: 5_000 });
    add(o, "a");
    await tick(4_999);
    expect(calls[0]?.signal.aborted).toBe(false);
    await tick(1);
    expect(calls[0]?.signal.aborted).toBe(true);
    // A host that ignores the signal: a second send would overlap the first.
    await tick(300_000);
    expect(calls).toHaveLength(1);
    calls[0]?.fail(new DOMException("Aborted", "AbortError"));
    await tick(1_000);
    expect(calls).toHaveLength(2);
    // Late, but through.
    await tick(5_000);
    calls[1]?.done();
    await tick();
    expect(o.getState().status).toBe("empty");
  });

  it("takes no timeout for an answer", async () => {
    const { calls, send } = manual();
    const o = make({ send, timeout: Number.POSITIVE_INFINITY });
    add(o, "a");
    await tick();
    expect(vi.getTimerCount()).toBe(0);
    calls[0]?.done();
    await tick();
    expect(o.getState().status).toBe("empty");
  });
});

describe("idle", () => {
  it("has one timer at most, and nothing attached when there is nothing to do", async () => {
    const on = [vi.spyOn(window, "addEventListener"), vi.spyOn(document, "addEventListener")];
    const off = [
      vi.spyOn(window, "removeEventListener"),
      vi.spyOn(document, "removeEventListener"),
    ];
    const count = (spies: { mock: { calls: unknown[][] } }[]) =>
      spies.flatMap((s) => s.mock.calls).length;
    const o = make({ send: () => Promise.reject(new Error()), warnOnLeave: true });
    await tick();
    expect(count(on)).toBe(0);
    for (let i = 0; i < 9; i++) add(o, `${i}`);
    for (let i = 0; i < 40; i++) {
      await tick(700);
      expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
    }
    expect(count(on)).toBe(4);
    o.clear();
    expect(count(off)).toBe(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("drops an answer that comes after clear, and aborts the request", async () => {
    const { calls, send } = manual();
    const o = make({ send });
    add(o, "a", "k");
    await tick();
    o.clear();
    expect(calls[0]?.signal.aborted).toBe(true);
    const b = add(o, "b", "k");
    calls[0]?.fail(refused("late"));
    await tick();
    expect(o.getState().items).toMatchObject([{ id: b, status: "sending" }]);
    expect(o.getState().allSent).toBe(0);
  });

  it("doesn't call send at all when it is cleared at once", async () => {
    const send = vi.fn<Send>();
    const o = make({ send });
    add(o, "a");
    o.clear();
    await tick();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("leaving the page", () => {
  const leave = () => {
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };

  it("asks only when told to, and only while something isn't stored", async () => {
    const { calls, send } = manual();
    const quiet = make({ send });
    add(quiet, "a");
    expect(leave()).toBe(false);
    const o = make({ send, warnOnLeave: true });
    expect(leave()).toBe(false);
    add(o, "a");
    expect(leave()).toBe(true);
    await tick();
    for (const c of calls) c.done();
    await tick();
    expect(leave()).toBe(false);
  });

  it("doesn't ask about what is stored, but does when it couldn't be", () => {
    const tab = createDisk().tab();
    const o = make({
      send: manual().send,
      warnOnLeave: true,
      storageKey: "k",
      storage: tab,
    });
    add(o, "a");
    expect(leave()).toBe(false);
    tab.broken = "full";
    add(o, "b");
    expect(leave()).toBe(true);
  });
});

describe("storage", () => {
  const stored = () =>
    Object.keys(localStorage)
      .filter((k) => /^k:[0-9a-f]{32}$/.test(k))
      .map((k) => JSON.parse(localStorage.getItem(k) as string));

  it("writes nothing without a storageKey", async () => {
    const o = make({ send: manual().send });
    add(o, "a");
    await tick();
    expect(localStorage.length).toBe(0);
    expect(o.getState().kept).toBe(false);
  });

  it("stores each item as it changes, and removes it once it is sent", async () => {
    const { calls, send } = manual();
    const o = make({ send, storageKey: "k" });
    o.add({ label: "a", payload: { n: [1, null] }, key: "x", detail: "d" });
    expect(o.getState().kept).toBe(true);
    expect(stored()).toMatchObject([{ v: 1, label: "a", payload: { n: [1, null] }, key: "x" }]);
    await tick(100);
    expect(stored()).toMatchObject([{ status: "sending", attempts: 1 }]);
    calls[0]?.fail(refused("no"));
    await tick();
    expect(stored()).toMatchObject([{ status: "failed", reason: "no" }]);
    o.retry();
    await tick(100);
    calls[1]?.done();
    await tick(200);
    expect(localStorage.length).toBe(0);
  });

  it("brings everything back on load, in order, and sends it", async () => {
    setOnline(false);
    const seen: string[] = [];
    const send: Send = (i) => void seen.push(i.id);
    const first = make({ send, storageKey: "k" });
    for (const l of ["c", "a", "b"]) add(first, l, "key");
    const { items } = first.getState();
    const o = make({ send, storageKey: "k" });
    expect(o.getState().items).toEqual(items);
    expect(o.getState().kept).toBe(true);
    setOnline(true);
    await tick(100);
    expect(seen).toEqual(items.map((i) => i.id));
  });

  it("keeps what needs somebody as it was", async () => {
    const first = make({ send: () => Promise.reject(refused("Too long.")), storageKey: "k" });
    add(first, "a");
    await tick(100);
    const send = vi.fn<Send>();
    const o = make({ send, storageKey: "k" });
    await tick(20_000);
    expect(o.getState()).toMatchObject({
      status: "needs",
      items: [{ status: "failed", reason: "Too long." }],
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("ignores what it can't read, and leaves it alone", () => {
    const good = {
      v: 1,
      id: "good",
      n: 1,
      label: "Good",
      payload: 1,
      status: "waiting",
      attempts: "x",
      due: "y",
      key: 4,
      detail: {},
      reason: [],
      __proto__: { polluted: true },
    };
    const bad: Record<string, string> = {
      "k:json": "{",
      "k:null": "null",
      "k:number": "7",
      "k:empty": "",
      "k:version": JSON.stringify({ ...good, id: "version", v: 2 }),
      "k:other": JSON.stringify(good),
      "k:label": JSON.stringify({ ...good, id: "label", label: 3 }),
      "k:status": JSON.stringify({ ...good, id: "status", status: "constructor" }),
      "k:place": JSON.stringify({ ...good, id: "place", n: null }),
      "k:nested:deep": JSON.stringify({ ...good, id: "deep" }),
      elsewhere: "x",
    };
    for (const [k, v] of Object.entries({ ...bad, "k:good": JSON.stringify(good) })) {
      localStorage.setItem(k, v);
    }
    setOnline(false);
    const onStorageError = vi.fn();
    const o = make({ send: vi.fn(), storageKey: "k", onStorageError });
    expect(o.getState().items).toEqual([
      { id: "good", label: "Good", payload: 1, status: "waiting", attempts: 0 },
    ]);
    for (const [k, v] of Object.entries(bad)) expect(localStorage.getItem(k), k).toBe(v);
    expect(onStorageError).not.toHaveBeenCalled();
  });

  it("keeps the item in memory when storage is full, says so once, and tries again", async () => {
    setOnline(false);
    const tab = createDisk().tab();
    const onStorageError = vi.fn();
    const o = make({ send: vi.fn(), storageKey: "k", storage: tab, onStorageError });
    add(o, "a");
    tab.broken = "full";
    add(o, "b");
    add(o, "c");
    expect(labels(o)).toEqual(["a", "b", "c"]);
    expect(o.getState().kept).toBe(false);
    expect(onStorageError).toHaveBeenCalledTimes(1);
    expect(tab.data.size).toBe(1);
    tab.broken = "";
    add(o, "d");
    expect(o.getState().kept).toBe(true);
    expect(tab.data.size).toBe(4);
    tab.broken = "full";
    add(o, "e");
    expect(onStorageError).toHaveBeenCalledTimes(2);
  });

  it("sends from memory when storage is full or blocked", async () => {
    for (const broken of ["full", "blocked"] as const) {
      const tab = createDisk().tab();
      tab.broken = broken;
      const send = vi.fn<Send>();
      const onStorageError = vi.fn();
      const o = make({ send, storageKey: "k", storage: tab, onStorageError });
      add(o, "a");
      await tick(20_000);
      expect(send, broken).toHaveBeenCalledTimes(1);
      expect(o.getState().status, broken).toBe("empty");
      expect(onStorageError, broken).toHaveBeenCalledTimes(1);
    }
  });

  it("loses nothing when storage gets blocked later", async () => {
    setOnline(false);
    const tab = createDisk().tab();
    const send = vi.fn<Send>();
    const o = make({ send, storageKey: "k", storage: tab });
    add(o, "a");
    add(o, "b");
    tab.broken = "blocked";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(labels(o)).toEqual(["a", "b"]);
    setOnline(true);
    await tick(20_000);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("survives access to localStorage being refused outright", () => {
    vi.stubGlobal(
      "localStorage",
      new Proxy(
        {},
        {
          get() {
            throw new DOMException("Denied", "SecurityError");
          },
        },
      ),
    );
    const onStorageError = vi.fn();
    const o = make({ send: manual().send, storageKey: "k", onStorageError });
    add(o, "a");
    expect(o.getState()).toMatchObject({ kept: false, waiting: 1 });
    expect(onStorageError).toHaveBeenCalledTimes(1);
  });

  it("keeps a payload that isn't JSON in memory, and reports it", async () => {
    const onStorageError = vi.fn();
    const { calls, send } = manual();
    const o = make({ send, storageKey: "k", onStorageError });
    const loop: { self?: unknown } = {};
    loop.self = loop;
    o.add({ label: "loop", payload: loop });
    expect(o.getState().kept).toBe(false);
    expect(onStorageError).toHaveBeenCalledTimes(1);
    await tick(100);
    expect(calls[0]?.item.payload).toBe(loop);
  });

  it("leaves nothing behind after clear, unreadable entries included", async () => {
    localStorage.setItem("k:old", "{");
    localStorage.setItem("k:b:id", "another outbox");
    localStorage.setItem("theme", "dark");
    setOnline(false);
    const o = make({ send: vi.fn(), storageKey: "k" });
    add(o, "a");
    add(o, "b");
    o.clear();
    expect(Object.keys(localStorage).sort()).toEqual(["k:b:id", "theme"]);
    expect(o.getState()).toMatchObject({ status: "empty", allSent: 0 });
  });

  it("doesn't take another storage's event for its own", () => {
    setOnline(false);
    const o = make({ send: vi.fn(), storageKey: "k" });
    add(o, "a");
    const clear = (storageArea: Storage) =>
      window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea }));
    clear(sessionStorage);
    expect(labels(o)).toEqual(["a"]);
    clear(localStorage);
    expect(labels(o)).toEqual([]);
  });

  it("neither stores nor sends on a server", async () => {
    vi.stubGlobal("window", undefined);
    const send = vi.fn<Send>();
    const o = make({ send, storageKey: "k", warnOnLeave: true });
    add(o, "a");
    await tick(5_000);
    expect(send).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(labels(o)).toEqual(["a"]);
  });
});

for (const kind of ["Web Locks", "the fallback"] as const) {
  describe(`several tabs, with ${kind}`, () => {
    let locks: ReturnType<typeof stubLocks> | undefined;
    beforeEach(() => {
      locks = kind === "Web Locks" ? stubLocks() : undefined;
    });

    it("sends an item from one tab only, and shows it in both", async () => {
      const disk = createDisk();
      const { calls, send } = manual();
      const a = make({ send, storageKey: "k", storage: disk.tab() });
      const b = make({ send, storageKey: "k", storage: disk.tab() });
      b.subscribe(() => {});
      add(a, "one");
      await tick(5);
      expect(labels(b)).toEqual(["one"]);
      await tick(5_000);
      expect(calls).toHaveLength(1);
      expect(statuses(a)).toEqual(["sending"]);
      expect(statuses(b)).toEqual(["sending"]);
      calls[0]?.done();
      await tick(30_000);
      expect(calls).toHaveLength(1);
      for (const o of [a, b]) expect(o.getState()).toMatchObject({ status: "empty", allSent: 1 });
    });

    it("keeps the order of a key across tabs", async () => {
      const disk = createDisk();
      const { calls, send, sent } = manual();
      const a = make({ send, storageKey: "k", storage: disk.tab() });
      const b = make({ send, storageKey: "k", storage: disk.tab() });
      add(a, "1", "x");
      await tick(200);
      b.subscribe(() => {});
      add(b, "2", "x");
      await tick(200);
      add(a, "3", "x");
      for (let i = 0; i < 3; i++) {
        await tick(12_000);
        expect(calls).toHaveLength(i + 1);
        calls[i]?.done();
      }
      await tick(12_000);
      expect(sent()).toEqual(["1", "2", "3"]);
      expect(a.getState().status).toBe("empty");
    });

    it("doesn't replace or discard what another tab is sending", async () => {
      const disk = createDisk();
      const { calls, send, sent } = manual();
      const a = make({ send, storageKey: "k", storage: disk.tab() });
      const b = make({ send, storageKey: "k", storage: disk.tab() });
      b.subscribe(() => {});
      const id = add(a, "1", "x");
      await tick(200);
      b.discard(id);
      add(b, "2", "x", { replace: true });
      expect(labels(b)).toEqual(["1", "2"]);
      calls[0]?.done();
      await tick(12_000);
      expect(sent()).toEqual(["1", "2"]);
    });

    it("carries a refusal, a retry and a discard over to the other tab", async () => {
      const disk = createDisk();
      const answers: unknown[] = [refused("Too long."), refused("Still too long.")];
      const send = vi.fn<Send>(() => Promise.reject(answers.shift()));
      const a = make({ send, storageKey: "k", storage: disk.tab() });
      const b = make({ send, storageKey: "k", storage: disk.tab() });
      b.subscribe(() => {});
      const id = add(a, "1");
      await tick(12_000);
      expect(b.getState().items).toMatchObject([{ status: "failed", reason: "Too long." }]);
      b.retry(id);
      await tick(12_000);
      expect(send).toHaveBeenCalledTimes(2);
      expect(a.getState().items).toMatchObject([{ reason: "Still too long.", attempts: 2 }]);
      b.discard(id);
      await tick(5);
      expect(a.getState()).toMatchObject({ status: "empty", allSent: 0 });
    });

    it("clears every tab, what is only in memory and what is being sent included", async () => {
      const disk = createDisk();
      const { calls, send } = manual();
      const tab = disk.tab();
      const a = make({ send, storageKey: "k", storage: tab });
      const b = make({ send, storageKey: "k", storage: disk.tab() });
      b.subscribe(() => {});
      add(a, "sending");
      await tick(100);
      tab.broken = "full";
      add(a, "in memory", "z");
      tab.broken = "";
      b.clear();
      await tick(5);
      expect(a.getState()).toMatchObject({ status: "empty", allSent: 0 });
      expect(calls[0]?.signal.aborted).toBe(true);
      calls[0]?.done();
      await tick(20_000);
      expect([...tab.data]).toEqual([]);
    });

    it("waits again on load for what was being sent when the page died, and sends it", async () => {
      const disk = createDisk();
      const tab = disk.tab();
      const before = manual();
      const dead = make({ send: before.send, storageKey: "k", storage: tab });
      const id = add(dead, "cut off");
      await tick(100);
      expect(before.calls).toHaveLength(1);
      tab.broken = "blocked";
      locks?.kill();

      setOnline(false);
      const after = manual();
      const o = make({ send: after.send, storageKey: "k", storage: disk.tab() });
      // Without locks it takes until the dead page's turn has run out.
      await tick(kind === "Web Locks" ? 1 : 10_300);
      expect(o.getState().items).toMatchObject([{ id, status: "waiting" }]);
      setOnline(true);
      await tick(200);
      expect(after.calls).toHaveLength(1);
      expect(after.calls[0]?.item.id).toBe(id);
    });

    it("doesn't send again what the other tab has just sent, however late storage tells", async () => {
      // The next tab sees the item for 80 ms longer.
      const disk = createDisk(() => 80);
      const { calls, send } = manual();
      const a = make({ send, storageKey: "k", storage: disk.tab() });
      const b = make({ send, storageKey: "k", storage: disk.tab() });
      b.subscribe(() => {});
      add(a, "one");
      await tick(1_000);
      // It asks for its turn, and gets it as soon as the first tab is done.
      b.retry();
      calls[0]?.done();
      await tick(30_000);
      expect(calls).toHaveLength(1);
    });

    it("finds out what happened while the page was in the browser's cache", async () => {
      setOnline(false);
      const disk = createDisk();
      const tab = disk.tab();
      const send = vi.fn<Send>();
      const o = make({ send, storageKey: "k", storage: tab });
      add(o, "sent elsewhere");
      tab.data.clear();
      setOnline(true);
      await tick(12_000);
      expect(send).not.toHaveBeenCalled();
      expect(o.getState().status).toBe("empty");
    });

    it("has given its turn back once there is nothing to send", async () => {
      const disk = createDisk();
      const tab = disk.tab();
      const o = make({ send: () => {}, storageKey: "k", storage: tab });
      add(o, "a");
      await tick(1_000);
      expect(vi.getTimerCount()).toBe(0);
      expect(locks?.held() ?? 0).toBe(0);
      expect(tab.data.size).toBe(0);
    });
  });
}

describe("the turn", () => {
  it("falls back to storage when a lock is refused", async () => {
    setLocks({ request: () => Promise.reject(new DOMException("No", "SecurityError")) });
    const tab = createDisk().tab();
    const send = vi.fn<Send>();
    const o = make({ send, storageKey: "k", storage: tab });
    add(o, "a");
    await tick();
    expect(tab.data.has("k:turn")).toBe(true);
    await tick(110);
    expect(send).toHaveBeenCalledTimes(1);
    expect(o.getState().status).toBe("empty");
  });

  it("isn't asked for while there is nothing to send", async () => {
    const locks = stubLocks();
    setOnline(false);
    const o = make({ send: vi.fn(), storageKey: "k" });
    add(o, "a");
    await tick(5_000);
    expect(locks.asked()).toBe(0);
  });

  it("is renewed for as long as a send takes", async () => {
    const disk = createDisk();
    const { calls, send } = manual();
    const a = make({ send, storageKey: "k", storage: disk.tab() });
    const b = make({ send, storageKey: "k", storage: disk.tab() });
    b.subscribe(() => {});
    add(a, "slow");
    await tick(45_000);
    expect(calls).toHaveLength(1);
  });

  it("isn't held up by a turn that ends impossibly late", async () => {
    const tab = createDisk().tab();
    tab.data.set("k:turn", JSON.stringify({ tab: "x", until: Date.now() + 1e9 }));
    const send = vi.fn<Send>();
    const o = make({ send, storageKey: "k", storage: tab });
    add(o, "a");
    await tick(110);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("asks again when another tab took it over", async () => {
    const disk = createDisk();
    const tab = disk.tab();
    const { calls, send } = manual();
    const o = make({ send, storageKey: "k", storage: tab });
    add(o, "a");
    await tick(110);
    expect(calls).toHaveLength(1);
    // This page was frozen, and somebody else went on.
    tab.data.set("k:turn", JSON.stringify({ tab: "x", until: Date.now() + 9_000 }));
    await tick(4_000);
    calls[0]?.done();
    add(o, "b");
    await tick(1_000);
    expect(calls).toHaveLength(1);
    await tick(9_000);
    expect(calls).toHaveLength(2);
  });
});
