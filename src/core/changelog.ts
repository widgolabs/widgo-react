/** What the unread logic needs from an entry. */
export type ChangelogItem = { id: string; date: string | Date };

/** What a visitor has seen, as stored. */
export type ChangelogRecord = {
  /** Ids seen, pruned to those not older than `newest` (and ids no longer listed). */
  readonly seen: readonly string[];
  /** The newest entry date seen, in ms; null before the first open. */
  readonly newest: number | null;
  /** Ids already shown as a toast or spotlight. */
  readonly announced: readonly string[];
};

export interface ChangelogTracker {
  /** Storage works on this client, so seen and announced ids outlive the page. */
  persistent(): boolean;
  getState(): ChangelogRecord;
  subscribe(listener: () => void): () => void;
  /** Marks every entry seen; returns the ids that were unread, and writes only if any were. */
  markSeen(entries: readonly ChangelogItem[], unreadDays?: number): string[];
  markAnnounced(id: string): void;
}

const DAY = 864e5;
// Caps keep the stored value small however long the changelog grows.
const MAX_IDS = 100;
/** A first visit: nothing seen or announced; also the server snapshot. */
export const BLANK: ChangelogRecord = { seen: [], newest: null, announced: [] };

export const timeOf = (date: string | Date): number =>
  typeof date === "string" ? Date.parse(date) : date.getTime();

/**
 * Entries never seen and dated at or after the newest one seen, or, before the first open,
 * within the last `unreadDays` days. At or after, so an entry added later on the same day as
 * the newest seen one still counts; `seen` holds the ones that were seen on that day.
 */
export function unreadIds(
  entries: readonly ChangelogItem[],
  record: ChangelogRecord,
  unreadDays = 30,
  now: number = Date.now(),
): string[] {
  const seen = new Set(record.seen);
  const since = record.newest ?? now - unreadDays * DAY;
  return entries.filter((e) => !seen.has(e.id) && timeOf(e.date) >= since).map((e) => e.id);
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

const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

function parse(raw: string | null): ChangelogRecord {
  const p = raw ? attempt(() => JSON.parse(raw), null) : null;
  return p && strings(p.s) && strings(p.a) && (p.d === null || typeof p.d === "number")
    ? { seen: p.s, newest: p.d, announced: p.a }
    : BLANK;
}

function create(key: string | null): ChangelogTracker {
  const listeners = new Set<() => void>();
  // Storage is read through on every read, so a reset elsewhere shows at once; once storage
  // turns out to be unusable, state lives here instead.
  let memory: ChangelogRecord | null =
    key !== null && typeof window !== "undefined" && works(() => localStorage.getItem(key))
      ? null
      : BLANK;
  let raw: string | null = null;
  let last = BLANK;

  function getState(): ChangelogRecord {
    if (memory) return memory;
    const next = attempt(() => localStorage.getItem(key as string), null);
    if (next !== raw) {
      raw = next;
      last = parse(next);
    }
    return last;
  }

  function write(next: ChangelogRecord) {
    const value = JSON.stringify({ s: next.seen, d: next.newest, a: next.announced });
    if (memory || !works(() => localStorage.setItem(key as string, value))) {
      memory = next;
    }
    for (const l of [...listeners]) l();
  }

  return {
    persistent: () => !memory,
    getState,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    markSeen(entries, unreadDays) {
      const record = getState();
      const fresh = unreadIds(entries, record, unreadDays);
      if (!fresh.length) return fresh;
      const times = new Map(entries.map((e) => [e.id, timeOf(e.date)]));
      let newest = record.newest ?? Number.NEGATIVE_INFINITY;
      for (const t of times.values()) if (t > newest) newest = t;
      // Ids older than `newest` read as seen anyway; unlisted ones may come back.
      const seen = [...new Set([...record.seen, ...times.keys()])].filter(
        (id) => !((times.get(id) as number) < newest),
      );
      write({ ...record, seen: seen.slice(-MAX_IDS), newest });
      return fresh;
    },
    markAnnounced(id) {
      const record = getState();
      if (record.announced.includes(id)) return;
      write({ ...record, announced: [...record.announced, id].slice(-MAX_IDS) });
    },
  };
}

const trackers = new Map<string, ChangelogTracker>();

/**
 * The tracker for a storage key, shared by every widget and hook using it on the page. `null`
 * keeps state in memory for this caller only; the server never shares or reads storage.
 */
export function changelogTracker(storageKey: string | null = "widgo-changelog"): ChangelogTracker {
  if (storageKey === null || typeof window === "undefined") return create(null);
  const tracker = trackers.get(storageKey) ?? create(storageKey);
  trackers.set(storageKey, tracker);
  return tracker;
}

/** Drops the shared trackers; for tests. */
export const forgetChangelogTrackers = (): void => trackers.clear();
