import { attempt, createTurn, type OutboxStorage, randomId } from "./outbox-turn";
import { createStore } from "./store";

/** `failed` and `conflict` need somebody; the other two are on their way. */
export type OutboxItemStatus = "waiting" | "sending" | "failed" | "conflict";

export type OutboxItem<P = unknown> = {
  /** Made once and the same on every attempt, so a server can tell a repeat. */
  readonly id: string;
  readonly label: string;
  readonly detail?: string;
  readonly key?: string;
  readonly payload: P;
  readonly status: OutboxItemStatus;
  readonly attempts: number;
  /** Why it needs somebody, in the host's words. */
  readonly reason?: string;
};

export type OutboxChange<P = unknown> = {
  /** What was changed, for a reader. */
  label: string;
  /** What `send` needs. With a `storageKey` it has to be JSON, and never holds a token. */
  payload: P;
  /** Changes with the same key are sent one by one, in the order they were added. */
  key?: string;
  /** A plain sentence under the label. */
  detail?: string;
  /** Takes the place of the last change with this key, unless that one is being sent. */
  replace?: boolean;
};

/** `offline` is what the browser says; `failing` means the last attempt got no answer. */
export type OutboxConnection = "ok" | "offline" | "failing";

/** `waiting`: no way through. `needs`: nothing moves until somebody settles something. */
export type OutboxStatus = "empty" | "sending" | "waiting" | "needs";

export type OutboxState<P = unknown> = {
  /** In the order they were added. */
  readonly items: readonly OutboxItem<P>[];
  readonly status: OutboxStatus;
  /** How many are on their way, the ones being sent included. */
  readonly waiting: number;
  /** How many need somebody. */
  readonly needs: number;
  readonly connection: OutboxConnection;
  /** Every item is in storage, so it is still there after the page is closed. */
  readonly kept: boolean;
  /** How often the last item was sent and nothing was left. */
  readonly allSent: number;
};

export type OutboxOptions<P = unknown> = {
  /**
   * Sends one change. Resolve when the server has it, throw `refused` or `conflicted` when it
   * won't take it, and throw anything else to have it tried again. It can be called more than
   * once for the same item: the server has to use `item.id` to do it only once.
   */
  send: (item: OutboxItem<P>, context: { signal: AbortSignal }) => unknown;
  /** Keeps the items in storage under this name, and shares them between tabs. */
  storageKey?: string;
  /** Default `localStorage`. */
  storage?: OutboxStorage;
  /** How many different keys go at once. Default 3. */
  limit?: number;
  /** Milliseconds until `signal` aborts and the item is tried again. Default 60000. */
  timeout?: number;
  /** Lets the browser ask before the page is left with something that isn't in storage. */
  warnOnLeave?: boolean;
  /** Storage is full or blocked, or a payload isn't JSON. The items are still in memory. */
  onStorageError?: (error: unknown) => void;
  /** Somebody gave a change up; take it back where it is shown. */
  onDiscard?: (item: OutboxItem<P>) => void;
};

export interface Outbox<P = unknown> {
  getState(): OutboxState<P>;
  subscribe(listener: () => void): () => void;
  /** Returns the item's id. */
  add(change: OutboxChange<P>): string;
  /** Tries an item that needs somebody again, or every `failed` one, and all that is waiting. */
  retry(id?: string): void;
  /**
   * Puts settled content in the place of an item that needs somebody, and sends it. Returns its
   * new id, or undefined if there is no such item.
   */
  amend(id: string, payload: P): string | undefined;
  /** Gives a change up, unless it is being sent. */
  discard(id: string): void;
  /** Aborts and removes everything, in storage and in other tabs too. For signing out. */
  clear(): void;
}

type Refusal = "failed" | "conflict";
/** What `send` throws when trying again won't help. The shape counts, not the class. */
export type OutboxError = Error & { outbox: Refusal };

const error = (outbox: Refusal, reason?: string): OutboxError =>
  Object.assign(new Error(reason), { outbox });

/** The server won't take it as it is; the reason is shown to the person. */
export const refused = (reason?: string): OutboxError => error("failed", reason);

/** Somebody else changed the same thing; the item waits for the person to settle it. */
export const conflicted = (reason?: string): OutboxError => error("conflict", reason);

/** An outbox with nothing in it; all the server can know. */
export const EMPTY: OutboxState<never> = {
  items: [],
  status: "empty",
  waiting: 0,
  needs: 0,
  connection: "ok",
  kept: true,
  allSent: 0,
};

/** The format of a stored item. */
const VERSION = 1;
const MAX_DELAY = 60_000;
/** Storage and locks reach the next tab on different ways; this long lets storage win. */
const LINGER = 100;
const STATUSES = ["waiting", "sending", "failed", "conflict"];

type Entry<P> = {
  item: OutboxItem<P>;
  /** Its place: the time it was added, or later if that is taken. */
  n: number;
  /** Not to be tried before. */
  due: number;
  /** The text in storage, or null. */
  raw: string | null;
};

type Flight = { abort: AbortController; until: number };

export const needsSomebody = (item: OutboxItem): boolean =>
  item.status === "failed" || item.status === "conflict";

/** Doubles from one second to a minute; up to half is cut at random, so clients spread out. */
const backoff = (tries: number): number =>
  Math.min(MAX_DELAY, 500 * 2 ** tries) * (1 - Math.random() / 2);

const text = (v: unknown): v is string => typeof v === "string";

/** Null for whatever isn't a whole item in this format. */
function parse<P>(id: string, raw: string): Entry<P> | null {
  const r = attempt(() => JSON.parse(raw), null);
  if (r?.v !== VERSION || r.id !== id || !text(r.label) || !STATUSES.includes(r.status))
    return null;
  if (!Number.isFinite(r.n)) return null;
  const { label, payload, status } = r;
  return {
    item: {
      id,
      label,
      payload,
      status,
      attempts: Number(r.attempts) || 0,
      ...(text(r.key) && { key: r.key }),
      ...(text(r.detail) && { detail: r.detail }),
      ...(text(r.reason) && { reason: r.reason }),
    },
    n: r.n,
    due: Number(r.due) || 0,
    raw,
  };
}

/** Adds and removes a listener as it is needed. */
function toggle(target: EventTarget, type: string, fn: (e: never) => void) {
  let on = false;
  return (want: boolean): void => {
    if (want === on) return;
    on = want;
    if (on) target.addEventListener(type, fn as EventListener);
    else target.removeEventListener(type, fn as EventListener);
  };
}

/**
 * A framework-free outbox: keeps changes until `send` has got them through. It sends at least
 * once, never exactly once: an answer can be lost after the server has done the work.
 */
export function createOutbox<P = unknown>(options: OutboxOptions<P>): Outbox<P> {
  const { send, storageKey, limit = 3, timeout = 60_000 } = options;
  const client = typeof window !== "undefined";
  const prefix = `${storageKey}:`;
  const store = createStore<OutboxState<P>>(EMPTY);

  let list: Entry<P>[] = [];
  const flights = new Map<string, Flight>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Attempts without an answer since the last one with. */
  let fails = 0;
  /** Nothing is tried before this. */
  let lull = 0;
  /** When the turn goes back, or 0. */
  let giving = 0;
  let allSent = 0;
  let subscribers = 0;
  let reported = false;

  function report(e: unknown) {
    if (!reported) options.onStorageError?.(e);
    reported = true;
  }

  let storage: OutboxStorage | null = null;
  if (client && storageKey !== undefined) {
    try {
      storage = options.storage ?? localStorage;
      storage.getItem(prefix);
    } catch (e) {
      storage = null;
      report(e);
    }
  }
  const turn = storage && createTurn(`${prefix}turn`, storage, begin, pump);

  const online = () => navigator.onLine !== false;
  const find = (id: string) => list.find((e) => e.item.id === id);
  const sort = () => list.sort((a, b) => a.n - b.n || (a.item.id < b.item.id ? -1 : 1));

  // ---- Storage ----

  function save(entry: Entry<P>) {
    if (!storage) return;
    const { item, n, due } = entry;
    try {
      const raw = JSON.stringify({ v: VERSION, n, due, ...item });
      storage.setItem(prefix + item.id, raw);
      entry.raw = raw;
    } catch (e) {
      report(e);
    }
  }

  function patch(entry: Entry<P>, change: Partial<OutboxItem<P>>) {
    const { reason: _, ...rest } = entry.item;
    entry.item = { ...rest, ...change };
    save(entry);
  }

  const forget = (id: string) => attempt(() => storage?.removeItem(prefix + id), undefined);

  function drop(entry: Entry<P>, sent?: boolean) {
    const { id } = entry.item;
    list = list.filter((e) => e !== entry);
    flights.get(id)?.abort.abort();
    flights.delete(id);
    if (sent && !list.length) allSent++;
  }

  /** Takes over what storage says about an item. What this tab is sending it knows better. */
  function refresh(id: string) {
    const raw = attempt(() => (storage as OutboxStorage).getItem(prefix + id), undefined);
    const old = find(id);
    const ours = flights.has(id);
    if (raw === null) {
      // Only what was being sent can have been sent.
      if (old?.raw) drop(old, !ours && old.item.status === "sending");
    } else if (raw && !ours && old?.raw !== raw) {
      const entry = parse<P>(id, raw);
      if (!entry) return;
      if (old) Object.assign(old, entry);
      else list.push(entry);
      sort();
    }
  }

  const stored = (): string[] =>
    attempt(() => {
      const s = storage as OutboxStorage;
      const keys = Array.from({ length: s.length }, (_, i) => s.key(i) ?? "");
      return keys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
    }, []);

  function sync() {
    if (storage)
      for (const id of new Set([...list.map((e) => e.item.id), ...stored()])) refresh(id);
  }

  function wipe() {
    for (const entry of [...list]) {
      // Also when another tab did the clearing: this one may have saved something since.
      forget(entry.item.id);
      drop(entry);
    }
    fails = lull = 0;
  }

  // ---- What the browser says ----

  const onStorage = (e: StorageEvent) => {
    // A frame's `sessionStorage.clear()` has a null key as well.
    if (storage instanceof Storage && e.storageArea !== storage) return;
    const { key } = e;
    // A null key is `localStorage.clear()` in the other tab.
    if (key === null || (key === `${prefix}clear` && e.newValue !== null)) wipe();
    else if (key === `${prefix}turn`) turn?.look(true);
    else if (key.startsWith(prefix)) refresh(key.slice(prefix.length));
    else return;
    pump();
  };
  const onOnline = () => {
    fails = 0;
    wake();
  };
  const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    // A page that comes back from the browser's cache has missed what others did.
    sync();
    wake();
  };
  const onLeave = (e: BeforeUnloadEvent) => {
    e.preventDefault();
    // Older browsers ask only for this.
    e.returnValue = true;
  };
  const listeners = client && {
    storage: toggle(window, "storage", onStorage),
    busy: [
      toggle(window, "online", onOnline),
      toggle(window, "offline", pump),
      toggle(document, "visibilitychange", onVisible),
    ],
    leave: toggle(window, "beforeunload", onLeave),
  };

  // ---- Sending ----

  /** The first of each key, if it is waiting; the longest untried first. */
  function heads(): Entry<P>[] {
    const seen = new Set<string>();
    return list
      .filter(({ item: { key, status } }) => {
        const first = key === undefined || !seen.has(key);
        if (key !== undefined) seen.add(key);
        return first && status === "waiting";
      })
      .sort((a, b) => a.due - b.due);
  }

  /** This tab has the turn, so nobody else is sending: what says so was cut off. */
  function begin() {
    sync();
    for (const entry of list) {
      if (entry.item.status !== "sending" || flights.has(entry.item.id)) continue;
      entry.due = 0;
      patch(entry, { status: "waiting" });
    }
    pump();
  }

  /** Sends what is due, and sets the one timer for whatever comes next. */
  function pump() {
    if (!client) return commit();
    turn?.look();
    clearTimeout(timer);
    const now = Date.now();
    let next = Number.POSITIVE_INFINITY;
    for (const flight of flights.values()) {
      if (flight.until > now) {
        next = Math.min(next, flight.until);
        continue;
      }
      // `send` still has to settle: until it has, the item could be on its way twice.
      flight.until = Number.POSITIVE_INFINITY;
      flight.abort.abort();
    }

    const mine = !turn || turn.mine();
    const queue = online() ? heads() : [];
    const dueAt = () => (queue[0] ? Math.max(queue[0].due, lull) : Number.POSITIVE_INFINITY);
    const free = () => flights.size < (fails ? 1 : limit);
    while (mine && free() && dueAt() <= now) {
      next = Math.min(next, now + timeout);
      start(queue.shift() as Entry<P>);
    }
    // With no place free it is the next answer that goes on, not the clock.
    if (free() && dueAt() > now) next = Math.min(next, dueAt());

    if (turn) {
      const orphans = list.some(({ item }) => item.status === "sending" && !flights.has(item.id));
      if (!mine) {
        giving = 0;
        if (orphans || dueAt() <= now) turn.ask();
        // It came at once, and everything was done with it.
        if (turn.mine()) return;
      } else if (flights.size) giving = 0;
      else if (!giving) giving = now + LINGER;
      else if (giving <= now) {
        giving = 0;
        turn.give();
      }
      next = Math.min(next, giving || next, turn.at());
    }
    if (next < Number.POSITIVE_INFINITY) {
      // A longer delay would overflow and fire at once.
      timer = setTimeout(pump, Math.min(next - now, 2 ** 31 - 1));
    }
    commit();
  }

  function start(entry: Entry<P>) {
    const flight = { abort: new AbortController(), until: Date.now() + timeout };
    const { signal } = flight.abort;
    flights.set(entry.item.id, flight);
    patch(entry, { status: "sending", attempts: entry.item.attempts + 1 });
    const { item } = entry;
    const settle = (e?: unknown, thrown?: boolean) => {
      // Gone since, or already another outbox after `clear()`: too late to matter.
      if (flights.get(item.id) !== flight) return;
      flights.delete(item.id);
      const { outbox, message } = (thrown && (e as Partial<OutboxError>)) || {};
      const refusal = outbox === "failed" || outbox === "conflict";
      if (thrown && !refusal) {
        const now = Date.now();
        lull = now + backoff(++fails);
        entry.due = now + backoff(item.attempts);
        patch(entry, { status: "waiting" });
      } else {
        // Any answer means that the way is clear.
        fails = lull = 0;
        if (refusal) patch(entry, { status: outbox, ...(message && { reason: message }) });
        else {
          forget(item.id);
          drop(entry, true);
        }
      }
      pump();
    };
    // Not called from in here, so a `send` that adds or clears finds the outbox in order.
    Promise.resolve()
      .then(() => (signal.aborted ? undefined : send(item, { signal })))
      .then(
        () => settle(),
        (e) => settle(e, true),
      );
  }

  function wake() {
    for (const entry of list) entry.due = 0;
    lull = 0;
    pump();
  }

  // ---- State ----

  function commit() {
    // Every change is another chance for what didn't fit before.
    for (const entry of list) if (!entry.raw) save(entry);
    const { items: before } = store.get();
    const items = list.map((e) => e.item);
    const same = items.length === before.length && items.every((item, i) => item === before[i]);
    const kept = list.every((e) => e.raw);
    const needs = items.filter(needsSomebody).length;
    const held = heldKeys(items);
    const moving = items.some((i) => !needsSomebody(i) && !held.has(i.key));
    const connection =
      !items.length || !client ? "ok" : !online() ? "offline" : fails ? "failing" : "ok";
    if (kept) reported = false;
    if (listeners) {
      const busy = items.length > 0;
      listeners.storage(!!storage && (busy || subscribers > 0));
      for (const listen of listeners.busy) listen(busy);
      listeners.leave(!!options.warnOnLeave && !kept);
    }
    store.set({
      items: same ? before : items,
      status: !items.length
        ? "empty"
        : !moving
          ? "needs"
          : connection === "ok"
            ? "sending"
            : "waiting",
      waiting: items.length - needs,
      needs,
      connection,
      kept,
      allSent,
    });
  }

  function place(
    item: Pick<OutboxItem<P>, "label" | "payload" | "key" | "detail">,
    old?: Entry<P>,
  ) {
    const { label, payload, key, detail } = item;
    const entry: Entry<P> = {
      item: {
        id: randomId(),
        label,
        payload,
        status: "waiting",
        attempts: 0,
        ...(key !== undefined && { key }),
        ...(detail !== undefined && { detail }),
      },
      n: old?.n ?? Math.max(Date.now(), (list.at(-1)?.n ?? 0) + 1),
      due: 0,
      raw: null,
    };
    list.push(entry);
    // Before the item, or another tab could see it with nobody's turn and send it as well.
    if (online()) turn?.ask();
    save(entry);
    // In this order, so that there is no moment with neither in storage.
    if (old) {
      forget(old.item.id);
      drop(old);
    }
    sort();
    pump();
    return entry.item.id;
  }

  if (client) {
    sync();
    // A new page is as good a reason to try as Retry.
    for (const entry of list) entry.due = 0;
    commit();
    // Later, so `send` can use what its module sets up after this.
    queueMicrotask(pump);
  }

  return {
    getState: store.get,
    subscribe(listener) {
      if (!subscribers++ && !list.length) {
        sync();
        pump();
      }
      const stop = store.subscribe(listener);
      let on = true;
      return () => {
        if (!on) return;
        on = false;
        stop();
        subscribers--;
        commit();
      };
    },
    add(change) {
      const { key, replace } = change;
      const last =
        replace && key !== undefined ? list.filter((e) => e.item.key === key).pop() : undefined;
      return place(change, last?.item.status === "sending" ? undefined : last);
    },
    retry(id) {
      for (const entry of list) {
        const { item } = entry;
        const chosen = id === undefined ? item.status === "failed" : item.id === id;
        if (chosen && needsSomebody(item)) patch(entry, { status: "waiting" });
      }
      wake();
    },
    amend(id, payload) {
      const old = find(id);
      if (old && needsSomebody(old.item)) return place({ ...old.item, payload }, old);
    },
    discard(id) {
      const entry = find(id);
      if (!entry || entry.item.status === "sending") return;
      forget(id);
      drop(entry);
      pump();
      options.onDiscard?.(entry.item);
    },
    clear() {
      if (storage) {
        // Other tabs hear this before the rest, and drop what is only in their memory too.
        attempt(() => storage.setItem(`${prefix}clear`, "1"), undefined);
        // An outbox named "a:b" isn't part of "a".
        for (const id of stored()) if (!id.includes(":")) forget(id);
      }
      wipe();
      pump();
    },
  };
}

/** The keys that wait for somebody. */
export function heldKeys(items: readonly OutboxItem[]): Set<string | undefined> {
  const keys = new Set(items.filter(needsSomebody).map((i) => i.key));
  // No key, no order.
  keys.delete(undefined);
  return keys;
}
