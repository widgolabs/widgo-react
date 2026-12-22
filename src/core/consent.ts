import { createStore } from "./store";

export type ConsentCategory = {
  id: string;
  label: string;
  description?: string;
  /** Always granted; shown as "Always on" with no switch. */
  required?: boolean;
};

/** Where the decision lives: `localStorage`, a first-party cookie, or the host's own. */
export type ConsentStorage =
  "local" | "cookie" | { get(): string | null; set(value: string): void };

export type ConsentOptions = {
  categories: ConsentCategory[];
  /** Change it to ask everyone again. Default `"1"`. */
  version?: string;
  /** Default `"local"`. */
  storage?: ConsentStorage;
  /** The storage key and cookie name. Default `"widgo-consent"`. */
  key?: string;
  /** An older decision counts as none. Default 365. */
  maxAgeDays?: number;
};

export type ConsentState = {
  /** A valid choice is stored under the current version. */
  decided: boolean;
  /** Every category: required ones true, optional ones as chosen (false until then). */
  categories: Record<string, boolean>;
  /** ISO timestamp of the decision, or null. */
  at: string | null;
  /** The preferences are showing. */
  open: boolean;
};

/** What `onChange` hands the host, to log if it wants to. */
export type ConsentRecord = {
  version: string;
  at: string;
  categories: Record<string, boolean>;
};

export interface Consent {
  readonly categories: readonly ConsentCategory[];
  readonly version: string;
  get(): ConsentState;
  /** The same as `get`, so the store has the chat store's shape. */
  getState(): ConsentState;
  subscribe(listener: () => void): () => void;
  /** Required categories are always true; optional ones only after an explicit grant. */
  has(id: string): boolean;
  /** The current decision, or null while undecided. */
  record(): ConsentRecord | null;
  acceptAll(): void;
  /** Turns every optional category off. */
  rejectAll(): void;
  /** A partial map; ids not in it keep their value and required ones stay on. */
  save(choices: Record<string, boolean>): void;
  /** Clears the stored decision, so the banner asks again. */
  reset(): void;
  /** Shows the preferences, for a footer link. */
  open(): void;
  close(): void;
}

type Adapter = { get(): string | null; set(value: string): void; remove(): void };

const DAY = 864e5;

function cookieAdapter(key: string, maxAgeDays: number): Adapter {
  const write = (value: string, age: number) => {
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is async, and the banner must know at once
    document.cookie = `${key}=${value}; Path=/; Max-Age=${age}; SameSite=Lax${
      location.protocol === "https:" ? "; Secure" : ""
    }`;
  };
  return {
    get() {
      for (const part of document.cookie.split("; ")) {
        if (part.startsWith(`${key}=`)) return decodeURIComponent(part.slice(key.length + 1));
      }
      return null;
    },
    set: (value) => write(encodeURIComponent(value), Math.round(maxAgeDays * 86400)),
    remove: () => write("", 0),
  };
}

function storageAdapter(storage: ConsentStorage, key: string, maxAgeDays: number): Adapter {
  if (storage === "cookie") return cookieAdapter(key, maxAgeDays);
  if (storage === "local") {
    return {
      get: () => localStorage.getItem(key),
      set: (value) => localStorage.setItem(key, value),
      remove: () => localStorage.removeItem(key),
    };
  }
  // The host's storage has no remove: an empty value reads back as no decision.
  return {
    get: () => storage.get(),
    set: (value) => storage.set(value),
    remove: () => storage.set(""),
  };
}

/** Runs a storage call; blocked storage or a bad cookie leaves the decision in memory only. */
function attempt<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

/** A framework-free consent store: what was chosen, stored where the host says. */
export function createConsent(options: ConsentOptions): Consent {
  const { categories, version = "1", storage = "local", key = "widgo-consent" } = options;
  const maxAgeDays = options.maxAgeDays ?? 365;
  const optional = categories.filter((c) => !c.required).map((c) => c.id);
  // The server has no storage of its own, and must answer the same for every visitor.
  const client = typeof window !== "undefined";
  const adapter = storageAdapter(storage, key, maxAgeDays);

  const map = (choices: Record<string, boolean> = {}) =>
    Object.fromEntries(categories.map((c) => [c.id, !!c.required || choices[c.id] === true]));
  const blank = (): Omit<ConsentState, "open"> => ({ decided: false, categories: map(), at: null });

  function load(): Omit<ConsentState, "open"> {
    const raw = client ? attempt(adapter.get) : null;
    const parsed = raw ? attempt(() => JSON.parse(raw)) : null;
    const c = parsed?.c;
    const time = typeof parsed?.at === "string" ? Date.parse(parsed.at) : Number.NaN;
    const valid =
      parsed?.v === version &&
      Date.now() - time <= maxAgeDays * DAY &&
      typeof c === "object" &&
      c !== null &&
      optional.every((id) => typeof c[id] === "boolean");
    return valid ? { decided: true, categories: map(c), at: parsed.at } : blank();
  }

  const store = createStore<ConsentState>({ ...load(), open: false });

  function decide(choices: Record<string, boolean>) {
    const at = new Date().toISOString();
    const next = map(choices);
    const c = Object.fromEntries(optional.map((id) => [id, next[id] as boolean]));
    if (client) attempt(() => adapter.set(JSON.stringify({ v: version, at, c })));
    store.set({ decided: true, categories: next, at, open: false });
  }

  const all = (on: boolean) => Object.fromEntries(optional.map((id) => [id, on]));

  return {
    categories,
    version,
    get: store.get,
    getState: store.get,
    subscribe: store.subscribe,
    has: (id) => store.get().categories[id] === true,
    record() {
      const s = store.get();
      return s.at ? { version, at: s.at, categories: s.categories } : null;
    },
    acceptAll: () => decide(all(true)),
    rejectAll: () => decide(all(false)),
    save: (choices) => decide({ ...store.get().categories, ...choices }),
    reset() {
      if (client) attempt(adapter.remove);
      store.set(blank());
    },
    open: () => store.set({ open: true }),
    close: () => store.set({ open: false }),
  };
}
