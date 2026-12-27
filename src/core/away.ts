/** What the last-seen logic needs from an item. */
export type AwayItem = { date: string | Date; importance?: number };

/** An absence not dismissed yet, in ms: when the visitor was last here, and their return. */
export type AwayWindow = readonly [from: number, to: number];

/** What is known about a visitor, as stored. */
export type AwayRecord = {
  /** When they were last active here; null before the first visit. */
  readonly active: number | null;
  readonly window: AwayWindow | null;
};

export type AwayOptions = {
  /** The shortest absence worth reporting, in ms; at least a minute. Default 4 hours. */
  minAway?: number;
  /** Undefined while loading, which keeps a window that has nothing to report yet. */
  items?: readonly AwayItem[];
  /** Hands a last-seen time to the host; never called while a digest is open. */
  save?: (at: Date) => void;
};

export interface AwayTracker {
  getState(): AwayRecord;
  /** Also hears of changes made by other tabs. */
  subscribe(listener: () => void): () => void;
  /** The visitor is here now: opens a window if they were gone long enough. */
  visit(options: AwayOptions): void;
  dismiss(options: AwayOptions): void;
  /** The host's own last-seen time. It only moves forward. */
  seed(at: number): void;
  /** Follows the page and its input until the returned cancel, which stamps the last activity. */
  watch(read: () => AwayOptions): () => void;
}

const MINUTE = 6e4;
// Longer than lunch or a meeting, shorter than a night: past it, people forget where they were.
const MIN_AWAY = 240 * MINUTE;
const STAMP_EVERY = MINUTE / 2;
const SAVE_EVERY = 5 * MINUTE;
// No visit is older than this. A machine that booted in 1970 must not report everything since.
const FLOOR = Date.UTC(2020);
const INPUT = ["pointermove", "pointerdown", "keydown", "wheel"];

/** Nothing known; also the server's view. */
export const BLANK: AwayRecord = { active: null, window: null };

export const timeOf = (date: string | Date): number =>
  typeof date === "string" ? Date.parse(date) : date.getTime();

/** The items dated within the window: the most important first, then the newest. A copy. */
export function awayItems<T extends AwayItem>(
  items: readonly T[] | undefined,
  window: AwayWindow | null,
): T[] {
  if (!items || !window) return [];
  return items
    .filter((i) => timeOf(i.date) > window[0] && timeOf(i.date) <= window[1])
    .sort((a, b) => (b.importance || 0) - (a.importance || 0) || timeOf(b.date) - timeOf(a.date));
}

/** Runs a storage call; blocked storage or bad JSON yields `fail`. */
function attempt<T>(fn: () => T, fail: T): T {
  try {
    return fn();
  } catch {
    return fail;
  }
}

const works = (fn: () => unknown): boolean =>
  attempt(() => {
    fn();
    return true;
  }, false);

const sane = (v: unknown): v is number => typeof v === "number" && v > FLOOR;

function parse(raw: string | null): AwayRecord {
  const p = raw ? attempt(() => JSON.parse(raw), null) : null;
  const w = p?.w;
  return p && sane(p.a) && (w === null || (Array.isArray(w) && sane(w[0]) && w[1] > w[0]))
    ? { active: p.a, window: w }
    : BLANK;
}

function create(key: string | null): AwayTracker {
  const listeners = new Set<() => void>();
  // Read through on every read, so another tab's activity counts; once storage turns out to be
  // unusable, the value lives here instead.
  let memory: string | null | undefined =
    key !== null && typeof window !== "undefined" && works(() => localStorage.getItem(key))
      ? undefined
      : null;
  let raw: string | null = null;
  let last = BLANK;
  let saved = 0;

  function getState(): AwayRecord {
    const next =
      memory === undefined ? attempt(() => localStorage.getItem(key as string), null) : memory;
    if (next !== raw) {
      raw = next;
      last = parse(next);
    }
    return last;
  }

  function write(active: number, window: AwayWindow | null) {
    const value = JSON.stringify({ a: active, w: window });
    if (memory !== undefined || !works(() => localStorage.setItem(key as string, value))) {
      // A stored value that can't be updated would open the same digest on every load.
      if (memory === undefined) works(() => localStorage.removeItem(key as string));
      memory = value;
    }
    for (const l of [...listeners]) l();
  }

  /** Stamps the record, now or on `leaving`, and saves it to the host if nothing is pending. */
  function stamp({ minAway = MIN_AWAY, items, save }: AwayOptions, leaving: boolean) {
    const now = Date.now();
    const { active, window } = getState();
    const away = active !== null && now - active >= Math.max(minAway, MINUTE);
    // A window with nothing in it must not stretch into the next absence. It isn't dropped while
    // the visitor is still here: the host may be about to replace a cached list.
    const idle = (away || leaving) && items && !awayItems(items, window).length;
    let next = idle ? null : window;
    // The clock may have been set back since.
    if (next) next = next[0] < now ? [next[0], Math.min(next[1], now)] : null;
    if (away && !leaving) next = [next ? next[0] : active, now];
    // Leaving after a long silence: nobody was here to leave, so the silence isn't over.
    const at = away && leaving ? active : now;
    write(at, next);
    if (save && !next && Math.abs(at - saved) >= (leaving ? 1e3 : SAVE_EVERY)) {
      saved = at;
      save(new Date(at));
    }
  }

  return {
    getState,
    subscribe(listener) {
      listeners.add(listener);
      window.addEventListener("storage", listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
    visit: (options) => stamp(options, false),
    dismiss({ save }) {
      const now = Date.now();
      write(now, null);
      saved = now;
      save?.(new Date(now));
    },
    seed(at) {
      const { active, window } = getState();
      // An earlier time is the late echo of an older save.
      if (at > (window ? window[0] : (active ?? 0))) {
        saved = at;
        write(at, null);
      }
    },
    watch(read) {
      // Checked here first, so moving the pointer doesn't read storage on every event.
      let seen = 0;
      const visible = () => document.visibilityState === "visible";
      const visit = () => {
        if (!visible()) return;
        seen = Date.now();
        stamp(read(), false);
      };
      const onInput = () => {
        if (Math.abs(Date.now() - seen) >= STAMP_EVERY) visit();
      };
      const onVisibility = () => (visible() ? visit() : stamp(read(), true));
      // A tab closed in the background was left when it was hidden.
      const onHide = () => {
        if (visible()) stamp(read(), true);
      };
      const listen = (method: "addEventListener" | "removeEventListener") => {
        for (const type of INPUT) window[method](type, onInput, { capture: true, passive: true });
        window[method]("pageshow", visit);
        window[method]("pagehide", onHide);
        document[method]("visibilitychange", onVisibility);
      };
      listen("addEventListener");
      visit();
      return () => {
        listen("removeEventListener");
        // Without the items: the visitor is still in the app, and strict mode is about to return.
        if (visible()) stamp({ ...read(), items: undefined }, true);
      };
    },
  };
}

const trackers = new Map<string, AwayTracker>();

/**
 * The tracker for a storage key, shared by every widget and hook using it on the page. `null`
 * keeps state in memory for this caller only; the server never shares or reads storage.
 */
export function awayTracker(storageKey: string | null = "widgo-away"): AwayTracker {
  if (storageKey === null || typeof window === "undefined") return create(null);
  const tracker = trackers.get(storageKey) ?? create(storageKey);
  trackers.set(storageKey, tracker);
  return tracker;
}

/** Drops the shared trackers; for tests. */
export const forgetAwayTrackers = (): void => trackers.clear();
