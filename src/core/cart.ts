import {
  type Cart,
  type CartFee,
  type CartLine,
  type CartPair,
  type CartRow,
  checkCart,
  checkLine,
  compareCart,
  feeLines,
  foreign,
  judge,
  keys,
  pairFees,
  stockOf,
  sum,
} from "./cart-compare";
import { createStore } from "./store";

export type CartInput = {
  before?: Cart;
  now?: Cart;
  /** A rise of at most this much on a line, in minor units, is told and not asked. */
  tolerance?: number;
};

/** What was answered on a row. A line is the replacement that was chosen. */
export type CartPick = "accept" | "remove" | "later" | CartLine;

export type CartResult = {
  currency: string;
  /** What to order, as it was agreed to. */
  lines: readonly CartLine[];
  fees: readonly CartFee[];
  /** The total that was on show; missing when it is only known at payment. */
  total?: number;
  /** Left out, by choice or because it is sold out. */
  removed: readonly CartLine[];
  swapped: readonly { from: CartLine; to: CartLine }[];
  /** Left out, and to be told about once it is back. */
  later: readonly CartLine[];
};

/** What `onConfirm` returns when the cart changed once more: the order, priced again. */
export type CartAnswer = { now: Cart };
// biome-ignore lint/suspicious/noConfusingVoidType: a callback that returns nothing is fine
type Answered = CartAnswer | void | Promise<CartAnswer | void>;

/** A replacement; without a quantity it stands in for as many as were wanted. */
export type CartOffer = Omit<CartLine, "quantity"> & { quantity?: number };

export type CartHandlers = {
  onConfirm: (result: CartResult) => Answered;
  /** The way out of an order with nothing left in it. */
  onEmpty?: (result: CartResult) => Answered;
  onNotify?: (lines: readonly CartLine[]) => void;
  getTotal?: (result: CartResult, options: { signal: AbortSignal }) => number | Promise<number>;
  replacements?: (
    line: CartLine,
    options: { signal: AbortSignal },
  ) => readonly CartOffer[] | Promise<readonly CartOffer[]>;
};

export type CartStatus = "idle" | "open" | "saving" | "failed" | "done";

export type CartTotal = {
  /** `unknown` is a total only the host can tell, and doesn't here. */
  status: "ready" | "pending" | "failed" | "unknown";
  /** While pending, the last one. */
  value?: number;
  before?: number;
  difference?: number;
};

export type CartOffers = { status: "loading" | "ready" | "failed"; lines: readonly CartLine[] };

/** While `status` is `idle`, everything else is what is left of the last cart. */
export type CartState = {
  /** Which cart this is, counted from 1. */
  n: number;
  /** How often the shop's side has changed since it opened. */
  round: number;
  status: CartStatus;
  /** The whole order. */
  rows: readonly CartRow[];
  /** The rows to look at. */
  changes: readonly CartRow[];
  picks: ReadonlyMap<string, CartPick>;
  offers: ReadonlyMap<string, CartOffers>;
  /** The changes that came or moved with the last round. */
  fresh: readonly string[];
  currency: string;
  /** The currency it was saved in. */
  was: string;
  total: CartTotal;
  /** Nothing is left to order. */
  empty: boolean;
  error: unknown;
};

export type CartStore = {
  getState(): CartState;
  subscribe(listener: () => void): () => void;
  /** Takes the host's latest input; does nothing unless its content changed. */
  update(input: CartInput): void;
  /** Asks the host for what is missing. Not before this, as a render must not. */
  start(): void;
  /** Drops every request that is out. */
  stop(): void;
  /** Answers a row, or takes the answer back. */
  choose(key: string, pick?: CartPick): void;
  /** Accepts what is only a price or a quantity. */
  acceptAll(): void;
  /** Loads the replacements of a row, unless they are there. */
  offer(key: string): void;
  retryTotal(): void;
  /** The order as chosen so far. */
  result(): CartResult;
  confirm(): Promise<void>;
};

/** The questions without an answer. */
export const left = ({ changes, picks }: Pick<CartState, "changes" | "picks">): number =>
  changes.filter((r) => r.asks && !picks.has(r.key)).length;

/** Only a price or a quantity, and not another product. */
export const plain = (row: CartRow): boolean =>
  row.asks && !row.kinds.some((k) => /gone|replaced|added/.test(k));

const same = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/** What a row puts in the order. */
const keep = (row: CartRow, pick?: CartPick): CartLine | undefined =>
  typeof pick === "object" ? pick : pick && pick !== "accept" ? undefined : row.to;

/** Whether `line` is what was agreed to, or better. */
const agreed = (line?: CartLine, was?: CartLine): boolean =>
  !!line && line.id === was?.id && line.quantity === was.quantity && line.price <= was.price;

/** A pair to judge again, with the replacement that still stands. */
type Next = CartPair & { swap?: CartLine };
type Both = CartInput & { before: Cart; now: Cart };

export function createCartCheck(first: CartInput, handlers: () => CartHandlers): CartStore {
  const { get, set, subscribe } = createStore<CartState>({
    n: 0,
    round: 0,
    status: "idle",
    rows: [],
    changes: [],
    picks: new Map(),
    offers: new Map(),
    fresh: [],
    currency: "",
    was: "",
    total: { status: "unknown" },
    empty: false,
    error: undefined,
  });
  /** What the host passed last, and what the rows on show were made from. */
  let given = first;
  let current: Both | undefined;
  let held: CartInput | undefined;
  /** Every line in the shop's cart, also as the object a row had before. */
  let theirs = new Set<CartLine>();
  let live = false;
  // Goes up when a confirm starts or a cart ends; a late answer to an older one is dropped.
  let run = 0;
  /** The order the total was asked for, and the request. */
  let asked: readonly CartLine[] | undefined;
  let request: AbortController | undefined;
  const loads = new Map<string, AbortController>();

  const settling = () => /open|failed/.test(get().status);
  /** The change on `key`, while it can be answered. */
  const open = (key: string) => (settling() ? get().changes.find((r) => r.key === key) : undefined);

  function order({ rows, picks, currency, total }: CartState): CartResult {
    const lines: CartLine[] = [];
    const removed: CartLine[] = [];
    const later: CartLine[] = [];
    const swapped: { from: CartLine; to: CartLine }[] = [];
    for (const row of rows) {
      const pick = picks.get(row.key);
      const line = keep(row, pick);
      const from = (row.from ?? row.to) as CartLine;
      if (row.fee) continue;
      if (line) lines.push(line);
      else (pick === "later" ? later : removed).push(from);
      if (typeof pick === "object") swapped.push({ from, to: pick });
    }
    return {
      currency,
      lines,
      fees: current?.now.fees ?? [],
      total: total.status === "ready" ? total.value : undefined,
      removed,
      swapped,
      later,
    };
  }

  function unask(): void {
    request?.abort();
    asked = undefined;
  }

  /** The total of `next`: the host's where there is one, and only otherwise a sum. */
  function price(next: CartState): Pick<CartState, "total" | "empty"> {
    const { before, now } = current as Both;
    const { getTotal } = handlers();
    const kept = next.rows.flatMap((r) => keep(r, next.picks.get(r.key)) ?? []);
    const { lines } = order(next);
    const old =
      now.total !== undefined || getTotal
        ? before.total
        : before.total === undefined
          ? sum([...before.lines, ...feeLines(before.fees)])
          : undefined;
    const make = (status: CartTotal["status"], value?: number): CartTotal => ({
      status,
      value,
      before: old,
      // Two totals can only be compared in one currency, and from one source.
      difference:
        status !== "ready" || value === undefined || old === undefined || foreign(before, now)
          ? undefined
          : value - old,
    });
    const land = (value: unknown) =>
      Number.isSafeInteger(value) ? make("ready", value as number) : make("failed");

    if (!lines.length) {
      unask();
      return { empty: true, total: make("unknown") };
    }
    const done = (total: CartTotal) => ({ empty: false, total });
    const untouched =
      lines.length === now.lines.filter((l) => l.quantity > 0).length &&
      lines.every((l) => theirs.has(l));
    if (!getTotal || (untouched && now.total !== undefined)) {
      unask();
      if (now.total === undefined) return done(make("ready", sum(kept)));
      return done(untouched ? make("ready", now.total) : make("unknown"));
    }
    if (asked?.length === kept.length && kept.every((l, i) => l === asked?.[i])) {
      return done(next.total);
    }
    unask();
    const wait = make("pending", next.total.value);
    if (!live) return done(wait);
    asked = kept;
    request = new AbortController();
    const { signal } = request;
    try {
      const value = getTotal({ ...order(next), total: undefined }, { signal });
      if (typeof value === "number") return done(land(value));
      Promise.resolve(value)
        .catch(() => undefined)
        .then((v) => {
          if (!signal.aborted) set({ total: land(v) });
        });
      return done(wait);
    } catch {
      return done(make("failed"));
    }
  }

  const put = (patch: Partial<CartState>) => set({ ...patch, ...price({ ...get(), ...patch }) });

  /** Drops the replacements of these rows, and the requests for them. */
  function forget(drop: (key: string) => boolean): Map<string, CartOffers> {
    for (const [key, load] of loads) {
      if (!drop(key)) continue;
      load.abort();
      loads.delete(key);
    }
    const { offers } = get();
    return [...offers.keys()].some(drop)
      ? new Map([...offers].filter(([key]) => !drop(key)))
      : (offers as Map<string, CartOffers>);
  }

  function close(): void {
    run++;
    held = undefined;
    unask();
    // The rest stays, for a panel that is still closing.
    set({ status: "idle", offers: forget(() => true) });
  }

  /** A row on show as a pair, with its replacement. */
  const pair = (row: CartRow): Next => {
    const pick = get().picks.get(row.key);
    return {
      ...row,
      replaced: row.kinds.includes("replaced"),
      swap: typeof pick === "object" ? pick : undefined,
    };
  };

  /** Puts the pairs up, with every answer that still holds. */
  function show(input: Both, pairs: readonly Next[], how: "first" | "round" | "same"): void {
    const was = get();
    const { before, now, tolerance } = input;
    const moved = foreign(before, now);
    const converted = !!current && foreign(current.now, now);
    const old = new Map(how === "first" ? [] : was.rows.map((r) => [r.key, r]));
    const picks = new Map<string, CartPick>();
    const changes: CartRow[] = [];
    const fresh: string[] = [];
    if (how !== "same") theirs = new Set(now.lines);
    const rows = pairs.map((p) => {
      const last = old.get(p.key);
      const judged = judge(p, moved, tolerance);
      // The same object where nothing moved, so that nothing is drawn again.
      const row = last && same(last, judged) ? last : judged;
      if (row.to && judged.to && theirs.has(judged.to)) theirs.add(row.to);
      const had = last && was.picks.get(p.key);
      let pick = had;
      if (typeof had === "object") pick = converted ? undefined : p.swap;
      else if (had === "later" && row.to) pick = undefined;
      else if (had === "accept" && (converted || !row.kinds.length || !agreed(row.to, last?.to))) {
        pick = undefined;
      }
      if (pick) picks.set(p.key, pick);
      // A line that was left out or swapped stays in sight, whatever became of it.
      if (row.kinds.length || (had && had !== "accept")) {
        changes.push(row);
        if (had ? !pick : row !== last) fresh.push(p.key);
      }
      return row;
    });
    current = input;
    if (!changes.length) {
      close();
      return;
    }
    if (how !== "same") unask();
    const failed = how === "same" && was.status === "failed";
    put({
      n: was.n + +(how === "first"),
      round: how === "first" ? 0 : was.round + +(how === "round"),
      status: failed ? "failed" : "open",
      rows,
      changes,
      picks,
      offers:
        how === "same"
          ? was.offers
          : forget((k) => how === "first" || converted || !old.has(k) || fresh.includes(k)),
      fresh: how === "first" ? [] : how === "round" ? fresh : was.fresh,
      currency: now.currency,
      was: before.currency,
      // The last total stays while the next is on its way, but not in another currency.
      total: how === "first" || converted ? { status: "unknown" } : was.total,
      error: failed ? was.error : undefined,
    });
  }

  /** The rows of the order that was sent, found again in what came back for it. */
  function priced(before: Cart, now: Cart): Next[] {
    const { rows, picks } = get();
    const lines = rows.filter((r) => !r.fee);
    const kept = (r: CartRow) => keep(r, picks.get(r.key));
    const stock = stockOf(
      now,
      lines.flatMap((r) => [r.from, r.to, kept(r)].filter((l) => l !== undefined)),
    );
    // What was sent comes first: a line that was left out only gets what remains.
    const hits = new Map(lines.map((r) => [r, stock.take(kept(r)?.id ?? "").to]));
    const key = keys(lines.map((r) => r.key));
    // An amount that didn't come with the answer is in the old currency.
    const converted = foreign((current as Both).now, now);
    return [
      ...lines.flatMap((row): Next[] => {
        const { from } = row;
        const { swap } = pair(row);
        const own = (from ?? row.to)?.id;
        const hit = hits.get(row);
        if (swap && hit && agreed(hit, swap)) return [{ ...pair(row), swap: hit }];
        const to = hit?.quantity ? hit : stock.take(own ?? "").to;
        if (to?.quantity) return [{ key: row.key, from, to, replaced: !!from && to.id !== own }];
        // Nothing was expected of a line that was left out; it is as it was.
        const old = converted || (kept(row) && !swap) ? undefined : row.to;
        return from || old ? [{ ...pair(row), to: old, swap: undefined }] : [];
      }),
      ...stock.rest().map((to) => ({ key: key(to.id, "new"), to })),
      ...pairFees(before, now),
    ];
  }

  function load({ before, now, tolerance }: CartInput, how: "first" | "round"): void {
    if (!before || !now) close();
    else {
      const { rows } = compareCart(before, now, { tolerance });
      show({ before, now, tolerance }, rows.map(pair), how);
    }
  }

  function update(next: CartInput): void {
    const other = !same(next.before, given.before);
    // The host may pass on what `onConfirm` returned, which is on show already.
    const moved = !same(next.now, given.now) && !same(next.now, current?.now);
    if (!other && !moved && Object.is(next.tolerance, given.tolerance)) {
      given = next;
      held = undefined;
      return;
    }
    const { status } = get();
    if (status === "saving" && next.before && next.now) {
      held = next;
      return;
    }
    given = next;
    // The host may save what was agreed to before it asks the shop again.
    if (status === "done" && !moved) return;
    const again = !/idle|done/.test(status);
    if (other || !again || !next.now) load(next, "first");
    else if (moved) load(next, "round");
    else show({ ...(current as Both), tolerance: next.tolerance }, get().rows.map(pair), "same");
  }

  function choose(key: string, pick?: CartPick): void {
    const row = open(key);
    const picks = new Map(get().picks);
    if (!row || picks.get(key) === pick) return;
    if (!pick) picks.delete(key);
    else {
      if (pick === "accept" ? !row.to : row.fee || (pick === "later" && row.to)) return;
      if (typeof pick === "object") checkLine(pick);
      picks.set(key, pick);
    }
    put({ picks });
  }

  function offer(key: string): void {
    const row = open(key);
    const { replacements } = handlers();
    const { offers } = get();
    if (!row || row.fee || !replacements || /loading|ready/.test(offers.get(key)?.status ?? "")) {
      return;
    }
    const wanted = (row.from ?? row.to) as CartLine;
    const load = new AbortController();
    loads.set(key, load);
    const land = (status: CartOffers["status"], lines: readonly CartLine[] = []) => {
      if (!load.signal.aborted) set({ offers: new Map(get().offers).set(key, { status, lines }) });
    };
    const ready = (list: readonly CartOffer[]) => {
      const lines = list.map((l) => ({ ...l, quantity: l.quantity ?? wanted.quantity }));
      lines.forEach(checkLine);
      // One that is sold out itself is no replacement.
      land(
        "ready",
        lines.filter((l) => l.quantity > 0),
      );
    };
    try {
      const list = replacements(wanted, { signal: load.signal });
      if (Array.isArray(list)) ready(list);
      else {
        land("loading");
        Promise.resolve(list)
          .then(ready)
          .catch(() => land("failed"));
      }
    } catch {
      land("failed");
    }
  }

  async function confirm(): Promise<void> {
    const state = get();
    const { onConfirm, onEmpty } = handlers();
    const send = state.empty ? onEmpty : onConfirm;
    const waiting = left(state) > 0 || /pending|failed/.test(state.total.status);
    if (!settling() || !send || (waiting && !state.empty)) return;
    const id = ++run;
    const sent = order(state);
    set({ status: "saving", error: undefined });
    try {
      const answer = await send(sent);
      if (id !== run) return;
      if (answer?.now) {
        const { now } = answer;
        checkCart(now);
        const { before = (current as Both).before, tolerance } = held ?? given;
        const other = !same(before, current?.before);
        given = held ?? given;
        held = undefined;
        if (other) load({ before, now, tolerance }, "first");
        else show({ before, now, tolerance }, priced(before, now), "round");
        return;
      }
    } catch (error) {
      if (id !== run) return;
      const next = held;
      held = undefined;
      set({ status: "failed", error });
      if (next) update(next);
      return;
    }
    given = held ?? given;
    held = undefined;
    set({ status: "done" });
    if (sent.later.length) handlers().onNotify?.(sent.later);
  }

  load(first, "first");
  return {
    getState: get,
    subscribe,
    update,
    start() {
      live = true;
      if (settling() && get().total.status === "pending") put({});
    },
    stop() {
      live = false;
      unask();
      const { offers } = get();
      set({ offers: forget((key) => offers.get(key)?.status === "loading") });
    },
    choose,
    acceptAll() {
      const { changes, picks } = get();
      const rows = settling() ? changes.filter((r) => plain(r) && !picks.has(r.key)) : [];
      if (rows.length)
        put({ picks: new Map([...picks, ...rows.map((r) => [r.key, "accept"] as const)]) });
    },
    offer,
    retryTotal() {
      if (get().total.status !== "failed" || !settling()) return;
      unask();
      put({});
    },
    result: () => order(get()),
    confirm,
  };
}
