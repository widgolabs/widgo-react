/** What progress needs from a step. */
export type ChecklistItem = { done: boolean; optional?: boolean };

export type ChecklistCount = {
  /** Counted steps that are done. */
  done: number;
  /** Counted steps: every step that isn't optional. */
  total: number;
  /** At least one counted step, and all of them done. */
  complete: boolean;
};

/** What a visitor did with the checklist, as stored. */
export type ChecklistRecord = {
  readonly dismissed: boolean;
  /** `onComplete` already fired for this key. */
  readonly completed: boolean;
};

export interface ChecklistTracker {
  getState(): ChecklistRecord;
  subscribe(listener: () => void): () => void;
  dismiss(): void;
  /** Records completion; true only the first time for this key. */
  complete(): boolean;
}

/** Progress straight from the host's flags: optional steps never count, either way. */
export function checklistProgress(steps: readonly ChecklistItem[]): ChecklistCount {
  const counted = steps.filter((s) => !s.optional);
  const done = counted.filter((s) => s.done).length;
  return { done, total: counted.length, complete: done > 0 && done === counted.length };
}

/** A first visit; the server can't know better. */
export const BLANK: ChecklistRecord = { dismissed: false, completed: false };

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

function parse(raw: string | null): ChecklistRecord {
  const p = raw ? attempt(() => JSON.parse(raw), null) : null;
  return p && typeof p.d === "boolean" && typeof p.c === "boolean"
    ? { dismissed: p.d, completed: p.c }
    : BLANK;
}

function create(key: string | null): ChecklistTracker {
  const listeners = new Set<() => void>();
  // Read through on every read, so a reset elsewhere shows at once; once storage turns out to
  // be unusable, state lives here instead.
  let memory: ChecklistRecord | null =
    key !== null && typeof window !== "undefined" && works(() => localStorage.getItem(key))
      ? null
      : BLANK;
  let raw: string | null = null;
  let last = BLANK;

  function getState(): ChecklistRecord {
    if (memory) return memory;
    const next = attempt(() => localStorage.getItem(key as string), null);
    if (next !== raw) {
      raw = next;
      last = parse(next);
    }
    return last;
  }

  function write(patch: Partial<ChecklistRecord>) {
    const next = { ...getState(), ...patch };
    const value = JSON.stringify({ d: next.dismissed, c: next.completed });
    if (memory || !works(() => localStorage.setItem(key as string, value))) {
      memory = next;
    }
    for (const l of [...listeners]) l();
  }

  return {
    getState,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dismiss() {
      if (!getState().dismissed) write({ dismissed: true });
    },
    complete() {
      if (getState().completed) return false;
      write({ completed: true });
      return true;
    },
  };
}

const trackers = new Map<string, ChecklistTracker>();

/**
 * The tracker for a storage key, shared by every checklist using it on the page. `null` keeps
 * state in memory for this caller only; the server never shares or reads storage.
 */
export function checklistTracker(storageKey: string | null = "widgo-checklist"): ChecklistTracker {
  if (storageKey === null || typeof window === "undefined") return create(null);
  const tracker = trackers.get(storageKey) ?? create(storageKey);
  trackers.set(storageKey, tracker);
  return tracker;
}

/** Drops the shared trackers; for tests. */
export const forgetChecklistTrackers = (): void => trackers.clear();
