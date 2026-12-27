import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conflicted, createOutbox, type Outbox, refused } from "../../src/core/outbox";
import { createDisk, setLocks, setOnline, stubLocks } from "../helpers/outbox";

/** Mulberry32: the same seed gives the same run, so a failure can be looked at again. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Page = { outbox: Outbox; alive: boolean; end(): void };
type Change = { n: number; key?: string };

/**
 * One random life of a queue: changes, a bad connection, refusals, retries, tabs and crashes.
 * Checks on the way that no item is on its way twice, and at the end that every change has
 * arrived, was discarded or was replaced, and that each key arrived in order.
 */
async function live(seed: number, tabs: number, locks?: ReturnType<typeof stubLocks>) {
  const random = seeded(seed);
  const pick = (n: number) => Math.floor(random() * n);
  vi.spyOn(Math, "random").mockImplementation(random);
  setOnline(true);

  const disk = createDisk(() => 1 + pick(8));
  /** What the server has done, by id: a repeat changes nothing, as the docs ask. */
  const applied = new Map<string, Change>();
  const added = new Map<string, Change>();
  const gone = new Set<string>();
  const inFlight = new Set<string>();
  let calm = false;
  let count = 0;

  const open = (): Page => {
    const storage = disk.tab();
    const page: Page = {
      alive: true,
      end() {
        page.alive = false;
        storage.broken = "blocked";
        // Only its memory: nothing it does reaches the storage any more.
        page.outbox.clear();
        stop();
      },
      outbox: createOutbox({
        ...(tabs && { storageKey: "k", storage }),
        limit: 1 + pick(4),
        timeout: 3_000,
        async send(item, { signal }) {
          if (!page.alive) return new Promise(() => {});
          expect(inFlight.has(item.id), `seed ${seed}: ${item.id} is on its way twice`).toBe(false);
          expect(gone.has(item.id), `seed ${seed}: sent after it was given up`).toBe(false);
          inFlight.add(item.id);
          await new Promise((done) => {
            setTimeout(done, pick(calm ? 100 : 4_000));
            // Some hosts listen to the signal, some don't.
            if (random() < 0.5) signal.addEventListener("abort", done);
          });
          if (!page.alive) return;
          inFlight.delete(item.id);
          const luck = calm ? 1 : random();
          if (luck < 0.2) throw new TypeError("Failed to fetch");
          if (luck < 0.3) throw refused("No.");
          if (luck < 0.35) throw conflicted();
          if (!applied.has(item.id)) applied.set(item.id, item.payload as Change);
          // The server has it, and the answer gets lost.
          if (luck < 0.45) throw new TypeError("Failed to fetch");
        },
      }),
    };
    const stop = page.outbox.subscribe(() => {});
    return page;
  };

  let pages = Array.from({ length: tabs || 1 }, open);
  const give = (id: string) => {
    if (!added.has(id)) return;
    gone.add(id);
  };

  for (let step = 0; step < 14; step++) {
    const { outbox } = pages[pick(pages.length)] as Page;
    const { items } = outbox.getState();
    const parked = items.filter((i) => i.status === "failed" || i.status === "conflict");
    const what = random();
    if (what < 0.6) {
      const key = [undefined, "a", "b", "__proto__"][pick(4)];
      const change: Change = { n: ++count, ...(key !== undefined && { key }) };
      const replace = random() < 0.2;
      const before = new Set(items.map((i) => i.id));
      const id = outbox.add({ label: `${count}`, payload: change, ...change, replace });
      added.set(id, change);
      const after = new Set(outbox.getState().items.map((i) => i.id));
      for (const old of before) if (!after.has(old) && !applied.has(old)) give(old);
    } else if (what < 0.7) setOnline(random() < 0.5);
    else if (what < 0.8) outbox.retry();
    else if (what < 0.85 && parked[0]) {
      const { id, payload } = parked[0];
      const next = outbox.amend(id, payload) as string;
      added.set(next, payload as Change);
      give(id);
    } else if (what < 0.9 && parked[0]) {
      outbox.discard(parked[0].id);
      give(parked[0].id);
    } else if (what < 0.95 && tabs) {
      for (const page of pages) page.end();
      locks?.kill();
      inFlight.clear();
      pages = pages.map(open);
    }
    // Long enough for the other tab to have heard: before that, neither change is the later one.
    await vi.advanceTimersByTimeAsync(10 + pick(3_000));
  }

  // The connection is good again, and somebody settles what is left.
  calm = true;
  setOnline(true);
  for (let i = 0; i < 60; i++) {
    const { outbox } = pages[i % pages.length] as Page;
    if (pages.every((p) => p.outbox.getState().status === "empty")) break;
    for (const item of outbox.getState().items) outbox.retry(item.id);
    outbox.retry();
    await vi.advanceTimersByTimeAsync(2_000);
  }

  for (const page of pages) expect(page.outbox.getState().items, `seed ${seed}`).toEqual([]);
  for (const [id, change] of added) {
    const settled = applied.has(id) || gone.has(id);
    expect(settled, `seed ${seed}: change ${change.n} is lost`).toBe(true);
  }
  const last = new Map<string | undefined, number>();
  for (const { key, n } of applied.values()) {
    if (key === undefined) continue;
    // Not less, rather than more: an amended change is applied again under a new id.
    expect(n, `seed ${seed}: out of order`).toBeGreaterThanOrEqual(last.get(key) ?? 0);
    last.set(key, n);
  }
  for (const page of pages) page.end();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(vi.getTimerCount(), `seed ${seed}: a timer is left`).toBe(0);
  return applied.size;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-26T10:00:00Z") });
  setLocks();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("whatever happens, nothing is lost, doubled or out of order", () => {
  it("in memory, 2000 times", { timeout: 60_000 }, async () => {
    let applied = 0;
    for (let seed = 1; seed <= 2_000; seed++) applied += await live(seed, 0);
    // The runs did something.
    expect(applied).toBeGreaterThan(8_000);
  });

  it("in two tabs with Web Locks that crash now and then, 500 times", {
    timeout: 60_000,
  }, async () => {
    for (let seed = 1; seed <= 500; seed++) await live(seed, 2, stubLocks());
  });

  it("in two tabs without Web Locks that crash now and then, 500 times", {
    timeout: 60_000,
  }, async () => {
    for (let seed = 1; seed <= 500; seed++) await live(seed, 2);
  });
});
