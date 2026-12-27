import { vi } from "vitest";
import type { OutboxStorage } from "../../src/core/outbox-turn";

/** A tab's view of a storage that other tabs share. */
export type TabStorage = OutboxStorage & {
  /** Set to throw on every write, or on everything. */
  broken: "" | "full" | "blocked";
  data: Map<string, string>;
};

/**
 * One storage for several tabs. As in a browser, a tab sees its own writes at once and the others'
 * a moment later, with a `storage` event.
 */
export function createDisk(delay: () => number = () => 1): { tab(): TabStorage } {
  const disk = new Map<string, string>();
  const tabs: TabStorage[] = [];
  let arrival = 0;
  const write = (from: TabStorage, key: string, value: string | null) => {
    if (value !== null && from.broken === "full") throw new Error("quota");
    for (const data of [disk, from.data]) {
      if (value === null) data.delete(key);
      else data.set(key, value);
    }
    // News is late, but never overtakes older news.
    arrival = Math.max(arrival, Date.now() + delay());
    for (const tab of tabs) {
      if (tab === from) continue;
      setTimeout(() => {
        // The latest, not this one: whatever the order of arrival, all tabs end up the same.
        const latest = disk.get(key);
        if (latest === undefined) tab.data.delete(key);
        else tab.data.set(key, latest);
        window.dispatchEvent(new StorageEvent("storage", { key, newValue: value }));
      }, arrival - Date.now());
    }
  };
  return {
    tab() {
      const guard = () => {
        if (tab.broken === "blocked") throw new Error("blocked");
      };
      const tab: TabStorage = {
        broken: "",
        data: new Map(disk),
        get length() {
          guard();
          return tab.data.size;
        },
        key: (i) => [...tab.data.keys()][i] ?? null,
        getItem(key) {
          guard();
          return tab.data.get(key) ?? null;
        },
        setItem(key, value) {
          guard();
          write(tab, key, value);
        },
        removeItem(key) {
          guard();
          write(tab, key, null);
        },
      };
      tabs.push(tab);
      return tab;
    },
  };
}

/** Web Locks: one holder per name, first come first served. */
export function stubLocks(): { held(): number; asked(): number; kill(): void } {
  const queues = new Map<string, (() => void)[]>();
  let held = 0;
  let asked = 0;
  let killed: (() => void)[] = [];
  const next = (name: string) => queues.get(name)?.[0]?.();
  setLocks({
    request(name: string, run: () => Promise<void>) {
      asked++;
      return new Promise<void>((resolve) => {
        const queue = queues.get(name) ?? [];
        queues.set(name, queue);
        const turn = async () => {
          held++;
          await Promise.race([
            run(),
            new Promise<void>((die) => {
              killed.push(die);
            }),
          ]);
          held--;
          if (queues.get(name) !== queue) return;
          queue.shift();
          resolve();
          next(name);
        };
        queue.push(() => void turn());
        if (queue.length === 1) Promise.resolve().then(() => next(name));
      });
    },
  });
  return {
    held: () => held,
    asked: () => asked,
    /** The browser has died, with every page that holds or awaits one. */
    kill() {
      queues.clear();
      for (const die of killed) die();
      killed = [];
    },
  };
}

/** Newer Node versions have locks of their own, so tests always say which they mean. */
export function setLocks(value?: { request: (...args: never[]) => Promise<void> }): void {
  Object.defineProperty(navigator, "locks", { value, configurable: true });
}

/** What `navigator.onLine` says, with its event. */
export function setOnline(on: boolean): void {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(on);
  window.dispatchEvent(new Event(on ? "online" : "offline"));
}

/** A promise settled by hand. */
export function slow(): { promise: Promise<void>; done(): void; fail(error?: unknown): void } {
  let done = () => {};
  let fail: (error?: unknown) => void = () => {};
  const promise = new Promise<void>((resolve, reject) => {
    done = resolve;
    fail = reject;
  });
  return { promise, done, fail };
}
