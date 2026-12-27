/** One kept thing: plain data, because it is stored as JSON. */
export type ShelfEntry = {
  /** Stable; the same id is the same thing. */
  id: string;
  title: string;
  /** `http`, `https`, `blob`, raster data or relative; anything else shows the title's initial. */
  image?: string;
  /** `http`, `https`, `mailto`, `tel` or relative; anything else renders plain text. */
  href?: string;
  /** What the compare view lines up, by the keys of `<Shelf fields>`. */
  fields?: Record<string, string | number>;
};

export type ShelfAdd = "added" | "already" | "full";

/** The last thing that happened, for the shelf to announce; `n` tells repeats apart. */
export type ShelfNotice = {
  readonly kind: ShelfAdd | "removed" | "cleared";
  readonly title: string;
  readonly count: number;
  readonly n: number;
};

export type ShelfState = {
  readonly items: readonly ShelfEntry[];
  readonly max: number;
  readonly notice: ShelfNotice | null;
};

export interface ShelfStore {
  getState(): ShelfState;
  subscribe(listener: () => void): () => void;
  /** Keeps it at the place `at`, or at the end. What is already kept stays where it is. */
  add(entry: ShelfEntry, at?: number): ShelfAdd;
  remove(id: string): void;
  clear(): void;
  /** How many fit; set by the shelf on the page. Items already kept above it stay. */
  setMax(max: number): void;
}

const NONE: readonly ShelfEntry[] = [];

/** An empty shelf; all the server can know. */
export const EMPTY: ShelfState = { items: NONE, max: 4, notice: null };

/** Runs what may throw, such as blocked storage or a bad URL, which yields `fail`. */
export function attempt<T>(fn: () => T, fail: T): T {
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

export const holds = (items: readonly ShelfEntry[], id?: string): boolean =>
  items.some((e) => e.id === id);

const text = (v: unknown): v is string => typeof v === "string";

/** Only the known fields of the right types; null when there's no usable id and title. */
function clean(value: unknown): ShelfEntry | null {
  const v = value as Partial<ShelfEntry> | null;
  if (!v || !text(v.id) || !v.id || !text(v.title)) return null;
  const entry: ShelfEntry = { id: v.id, title: v.title };
  if (text(v.image)) entry.image = v.image;
  if (text(v.href)) entry.href = v.href;
  if (v.fields && typeof v.fields === "object") {
    entry.fields = Object.fromEntries(
      // JSON turns NaN and Infinity into null, which would vanish on reload.
      Object.entries(v.fields).filter(([, f]) => text(f) || Number.isFinite(f)),
    );
  }
  return entry;
}

/** Drops what is malformed item by item, so one bad entry doesn't cost the visitor the rest. */
function parse(raw: string | null): readonly ShelfEntry[] {
  // Throws for whatever isn't a list, `null` included.
  const read = () => JSON.parse(raw as string).map(clean) as (ShelfEntry | null)[];
  return attempt(read, []).filter(
    (e, i, all): e is ShelfEntry => !!e && all.findIndex((o) => o?.id === e.id) === i,
  );
}

function create(key: string | null): ShelfStore {
  const listeners = new Set<() => void>();
  // Read through on every read; once storage turns out to be unusable, the items live here.
  let memory: readonly ShelfEntry[] | null =
    key !== null && works(() => localStorage.getItem(key)) ? null : NONE;
  let raw: string | null = null;
  let state = EMPTY;

  function getState(): ShelfState {
    if (memory) return state;
    const next = attempt(() => localStorage.getItem(key as string), null);
    if (next !== raw) {
      raw = next;
      state = { ...state, items: parse(next) };
    }
    return state;
  }

  const emit = () => {
    for (const l of [...listeners]) l();
  };
  const onStorage = (e: StorageEvent) => {
    // A null key is `localStorage.clear()` in the other tab.
    if (e.key === key || e.key === null) emit();
  };

  function update(kind: ShelfNotice["kind"], title: string, items: readonly ShelfEntry[]) {
    if (items !== getState().items) {
      const value = JSON.stringify(items);
      if (memory || !works(() => localStorage.setItem(key as string, value))) memory = items;
      else raw = value;
    }
    const n = (state.notice?.n ?? 0) + 1;
    state = { ...state, items, notice: { kind, title, count: items.length, n } };
    emit();
  }

  return {
    getState,
    subscribe(listener) {
      if (!listeners.size && !memory) window.addEventListener("storage", onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) window.removeEventListener("storage", onStorage);
      };
    },
    add(entry, at) {
      const { items, max } = getState();
      const result = holds(items, entry.id) ? "already" : items.length >= max ? "full" : "added";
      const next = [...items];
      next.splice(at ?? items.length, 0, clean(entry) ?? entry);
      update(result, entry.title, result === "added" ? next : items);
      return result;
    },
    remove(id) {
      const { items } = getState();
      const gone = items.find((e) => e.id === id);
      const rest = items.filter((e) => e !== gone);
      if (gone) update("removed", gone.title, rest);
    },
    clear() {
      if (getState().items.length) update("cleared", "", NONE);
    },
    setMax(max) {
      if (max === getState().max) return;
      state = { ...state, max };
      emit();
    },
  };
}

const stores = new Map<string | null, ShelfStore>();

/**
 * The shelf for a storage key, shared by everything using it on the page, so items, buttons and
 * the shelf meet without a provider. `null` is one page-wide shelf kept in memory only. The
 * server gets a fresh one each time: a shared one would leak between requests.
 */
export function shelfStore(storageKey: string | null = "widgo-shelf"): ShelfStore {
  if (typeof window === "undefined") return create(null);
  const store = stores.get(storageKey) ?? create(storageKey);
  stores.set(storageKey, store);
  return store;
}

/** Drops the shared stores; for tests. */
export const forgetShelfStores = (): void => stores.clear();

/** `href` with the ids in `param`; ids only, so a link can't put words on the host's page. */
export function shareLink(href: string, param: string, ids: readonly string[]): string {
  const url = new URL(href);
  if (ids.length) url.searchParams.set(param, ids.map(encodeURIComponent).join(","));
  else url.searchParams.delete(param);
  // Commas are legal in a query and read better; an id's own comma is encoded twice, so it stays.
  url.search = url.search.replace(/%2C/g, ",");
  return url.href;
}

/** The ids a link carries, at most `max`, without repeats; an undecodable one is skipped. */
export function sharedIds(href: string, param: string, max: number): string[] {
  const list = new URL(href).searchParams.get(param) ?? "";
  const ids = list.split(",").map((id) => attempt(() => decodeURIComponent(id), ""));
  return [...new Set(ids.filter(Boolean))].slice(0, max);
}

/**
 * How an item leans on the shelf, in degrees: 1 to 3 either way. From its id, so it stands the
 * same on every render, and on the server.
 */
export function lean(id: string): number {
  let hash = 7;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) % 9973;
  return (hash % 2 ? 1 : -1) * (1 + ((hash >> 1) % 9) / 4);
}

/** True when the items don't all have the same value for a field; missing counts as a value. */
export const differs = (items: readonly ShelfEntry[], key: string): boolean =>
  new Set(items.map((e) => String(e.fields?.[key] ?? ""))).size > 1;
