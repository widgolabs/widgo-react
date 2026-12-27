/** What the outbox needs from a storage; `localStorage` and `sessionStorage` fit as they are. */
export type OutboxStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

/** Whose turn it is to send, among the tabs that share a storage key. */
export interface Turn {
  mine(): boolean;
  /** `begin` is called once it is this tab's. */
  ask(): void;
  /** Only once it is this tab's: a lock that was asked for still comes. */
  give(): void;
  /** When `look` has to be called next; `Infinity` for never. */
  at(): number;
  /** `freed`: another tab has just given it back. */
  look(freed?: boolean): void;
}

/** How long a turn in storage lasts unless it is renewed. */
const LEASE = 10_000;
/** How long after a claim another tab's claim may still turn up. */
const SETTLE = 100;

/** Runs a storage call; blocked storage or bad JSON yields `fail`. */
export function attempt<T>(fn: () => T, fail: T): T {
  try {
    return fn();
  } catch {
    return fail;
  }
}

/** 128 random bits. Not `randomUUID`, which plain http lacks: two tabs must never agree on one. */
export const randomId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

/**
 * A Web Lock, which the browser hands on when a tab closes. Without Web Locks, an entry in
 * storage that runs out: that makes two at once unlikely, not impossible.
 */
export function createTurn(
  name: string,
  storage: OutboxStorage,
  begin: () => void,
  /** `at` has changed outside a call. */
  moved: () => void,
): Turn {
  const tab = randomId();
  let locks: LockManager | undefined = navigator.locks;
  let state: "none" | "asked" | "claimed" | "mine" = "none";
  let at = Number.POSITIVE_INFINITY;
  let release = () => {};

  const holder = (): { tab?: string; until?: number } =>
    attempt(() => JSON.parse(storage.getItem(name) as string), null) ?? {};
  const write = (): boolean =>
    attempt(() => {
      storage.setItem(name, JSON.stringify({ tab, until: Date.now() + LEASE }));
      return true;
    }, false);

  function claim() {
    const now = Date.now();
    const { until = 0 } = holder();
    // An end further away than a lease can last is a clock that was changed.
    if (until > now && until <= now + LEASE) {
      state = "asked";
      at = until;
    } else if (write()) {
      state = "claimed";
      at = now + SETTLE;
    } else {
      // Full storage: the items can't be shared either, and waiting would hold them for ever.
      own();
    }
  }

  function own() {
    const fresh = state !== "mine";
    state = "mine";
    at = Date.now() + LEASE / 3;
    if (fresh) begin();
  }

  return {
    mine: () => state === "mine",
    at: () => at,
    ask() {
      if (state !== "none") return;
      state = "asked";
      if (!locks) return claim();
      locks
        .request(
          name,
          () =>
            new Promise<void>((done) => {
              release = done;
              state = "mine";
              begin();
            }),
        )
        // Refused, as in a sandboxed frame.
        .catch(() => {
          locks = undefined;
          claim();
          moved();
        });
    },
    give() {
      if (!locks && holder().tab === tab) attempt(() => storage.removeItem(name), undefined);
      state = "none";
      at = Number.POSITIVE_INFINITY;
      release();
    },
    look(freed) {
      if (locks || state === "none" || (freed ? state !== "asked" : Date.now() < at)) return;
      if (state === "asked" || holder().tab !== tab) return claim();
      write();
      own();
    },
  };
}
