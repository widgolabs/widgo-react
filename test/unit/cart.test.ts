import { describe, expect, it, vi } from "vitest";
import {
  type CartAnswer,
  type CartHandlers,
  type CartInput,
  type CartPick,
  type CartResult,
  type CartStore,
  createCartCheck,
  left,
} from "../../src/core/cart";
import type { Cart, CartFee, CartLine } from "../../src/core/cart-compare";

const line = (id: string, price: number, quantity = 1, more: Partial<CartLine> = {}): CartLine => ({
  id,
  name: id.toUpperCase(),
  price,
  quantity,
  ...more,
});
const cart = (lines: CartLine[], more: Partial<Cart> = {}): Cart => ({
  currency: "EUR",
  lines,
  ...more,
});
const fee = (id: string, amount: number): CartFee => ({ id, name: id, amount });

/** milk is dearer, bread sold out, eggs fewer, tea cheaper; jam is the same. */
const before = cart(
  [
    line("milk", 200, 2),
    line("bread", 300),
    line("eggs", 50, 6),
    line("tea", 400),
    line("jam", 100),
  ],
  { fees: [fee("delivery", 300)] },
);
const now = cart([line("milk", 250, 2), line("eggs", 50, 4), line("tea", 350), line("jam", 100)], {
  fees: [fee("delivery", 300)],
});
/** The same, with the milk at another price. */
const milkAt = (price: number): Cart => ({
  ...now,
  lines: [line("milk", price, 2), ...now.lines.slice(1)],
});

type Handlers = Partial<CartHandlers>;
function make(input: CartInput = { before, now }, handlers: Handlers = {}) {
  const all: CartHandlers = { onConfirm: vi.fn(), ...handlers };
  const store = createCartCheck(input, () => all);
  store.start();
  return store;
}
const key = (store: CartStore, id: string) =>
  store.getState().rows.find((r) => (r.from ?? r.to)?.id === id)?.key as string;
const pick = (store: CartStore, id: string, p?: CartPick) => store.choose(key(store, id), p);
const picks = (store: CartStore) =>
  Object.fromEntries(
    store.getState().rows.flatMap((r) => {
      const p = store.getState().picks.get(r.key);
      return p ? [[(r.from ?? r.to)?.id, typeof p === "string" ? p : p.id]] : [];
    }),
  );
const ids = (lines: readonly CartLine[]) => lines.map((l) => l.id);
const changed = (store: CartStore) =>
  store.getState().changes.map((r) => [(r.from ?? r.to)?.id, ...r.kinds]);
const news = (store: CartStore) =>
  store
    .getState()
    .rows.filter((r) => store.getState().fresh.includes(r.key))
    .map((r) => (r.from ?? r.to)?.id);
const status = (store: CartStore) => store.getState().status;
const total = (store: CartStore) => store.getState().total;
const answerAll = (store: CartStore) => {
  store.acceptAll();
  pick(store, "bread", "remove");
};
/** Enough turns of the queue for a promise and what the store does with it. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

type Call<A, R> = {
  args: A;
  done: (value: R) => Promise<void>;
  fail: (error?: unknown) => Promise<void>;
};
/** A call the test finishes by hand. */
function slow<A extends unknown[], R>() {
  const calls: Call<A, R>[] = [];
  const fn = vi.fn(
    (...args: A) =>
      new Promise<R>((resolve, reject) => {
        calls.push({
          args,
          done: (value) => {
            resolve(value);
            return settle();
          },
          fail: (error = new Error("offline")) => {
            reject(error);
            return settle();
          },
        });
      }),
  );
  return { fn, calls };
}
const last = <T>(list: T[]): T => list[list.length - 1] as T;
const slowConfirm = () => slow<[CartResult], CartAnswer | undefined>();
const slowTotal = () => slow<[CartResult, { signal: AbortSignal }], number>();
const slowOffers = () => slow<[CartLine, { signal: AbortSignal }], CartLine[]>();

describe("createCartCheck", () => {
  it("is idle until both carts are there, and while they agree", () => {
    for (const input of [{}, { before }, { now }, { before, now: structuredClone(before) }]) {
      const store = make(input);
      expect(status(store)).toBe("idle");
      expect(store.getState().changes).toEqual([]);
    }
  });

  it("opens with every change, and the questions unanswered", () => {
    const store = make();
    expect(status(store)).toBe("open");
    expect(changed(store)).toEqual([
      ["milk", "up"],
      ["bread", "gone"],
      ["eggs", "fewer"],
      ["tea", "down"],
    ]);
    expect(store.getState().picks.size).toBe(0);
    expect(left(store.getState())).toBe(3);
    expect(total(store)).toEqual({ status: "ready", value: 1450, before: 1800, difference: -350 });
  });

  it("does nothing for new objects with the same content", () => {
    const store = make();
    const heard = vi.fn();
    store.subscribe(heard);
    store.update(structuredClone({ before, now }));
    store.update({ before, now, tolerance: undefined });
    expect(heard).not.toHaveBeenCalled();
  });

  it("closes when the carts agree again, or one goes away", () => {
    for (const next of [{ before, now: before }, { before }, {}]) {
      const store = make();
      store.update(next);
      expect(status(store)).toBe("idle");
    }
  });

  it("throws for a cart with a broken price, so it is found while building", () => {
    expect(() => make({ before, now: cart([line("milk", 2.5)]) })).toThrow(/milk/);
  });
});

describe("choosing", () => {
  it("answers, changes the answer and takes it back", () => {
    const store = make();
    pick(store, "milk", "accept");
    expect(picks(store)).toEqual({ milk: "accept" });
    expect(left(store.getState())).toBe(2);
    pick(store, "milk", "remove");
    expect(picks(store)).toEqual({ milk: "remove" });
    expect(total(store).value).toBe(950);
    pick(store, "milk");
    expect(picks(store)).toEqual({});
    expect(total(store).value).toBe(1450);
  });

  it("puts the replacement in the order and in the total", () => {
    const store = make();
    pick(store, "bread", line("rolls", 280, 2));
    expect(total(store)).toMatchObject({ value: 2010, difference: 210 });
    expect(ids(store.result().lines)).toEqual(["milk", "rolls", "eggs", "tea", "jam"]);
    expect(store.result().swapped).toMatchObject([{ from: { id: "bread" }, to: { id: "rolls" } }]);
  });

  it("ignores an answer that doesn't fit the row", () => {
    const store = make({ before, now: { ...now, fees: [fee("delivery", 500)] } });
    pick(store, "bread", "accept");
    pick(store, "milk", "later");
    pick(store, "delivery", "remove");
    pick(store, "delivery", "later");
    pick(store, "delivery", line("other", 1));
    pick(store, "jam", "remove");
    store.choose("no such row", "accept");
    expect(picks(store)).toEqual({});
    pick(store, "delivery", "accept");
    expect(picks(store)).toEqual({ delivery: "accept" });
  });

  it("says nothing when the same answer is given twice", () => {
    const store = make();
    pick(store, "milk", "accept");
    const heard = vi.fn();
    store.subscribe(heard);
    pick(store, "milk", "accept");
    pick(store, "eggs");
    expect(heard).not.toHaveBeenCalled();
  });

  it("accepts every price and quantity at once, and nothing else", () => {
    const store = make({
      before: { ...before, lines: [...before.lines, line("ham", 100)] },
      now: {
        ...now,
        lines: [...now.lines, line("spam", 90, 1, { replaces: "ham" }), line("bag", 10)],
        fees: [fee("delivery", 500)],
      },
    });
    pick(store, "eggs", "remove");
    const heard = vi.fn();
    store.subscribe(heard);
    store.acceptAll();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(picks(store)).toEqual({ milk: "accept", eggs: "remove", delivery: "accept" });
    expect(left(store.getState())).toBe(3);
  });

  it("leaves a told row alone, but lets a host's own interface remove it", () => {
    const store = make();
    store.acceptAll();
    expect(picks(store)).not.toHaveProperty("tea");
    pick(store, "tea", "remove");
    // The bread is sold out and nobody has said a word about it yet.
    expect(ids(store.result().removed)).toEqual(["bread", "tea"]);
  });
});

describe("total", () => {
  it("adds up what is kept, with fees and discounts", () => {
    const store = make({
      before: cart([line("a", 1000)], { fees: [fee("delivery", 300)] }),
      now: cart([line("a", 1100)], { fees: [fee("delivery", 300), fee("voucher", -500)] }),
    });
    expect(total(store)).toMatchObject({ value: 900, before: 1300, difference: -400 });
  });

  it("has no difference between two currencies", () => {
    const store = make({ before, now: { ...now, currency: "USD" } });
    expect(store.getState()).toMatchObject({ currency: "USD", was: "EUR" });
    expect(total(store)).toEqual({ status: "ready", value: 1450, before: 1800 });
  });

  it("shows the host's total for the order as the host has it", () => {
    const store = make({ before: { ...before, total: 2000 }, now: { ...now, total: 1700 } });
    expect(total(store)).toEqual({ status: "ready", value: 1700, before: 2000, difference: -300 });
    // Taking a price or a sold-out line as it is changes nothing about that order.
    answerAll(store);
    expect(total(store)).toMatchObject({ status: "ready", value: 1700 });
  });

  it("never puts its own sum in place of the host's", () => {
    const store = make({ before: { ...before, total: 2000 }, now: { ...now, total: 1700 } });
    pick(store, "milk", "remove");
    expect(total(store)).toEqual({ status: "unknown", before: 2000 });
    pick(store, "milk", "accept");
    expect(total(store)).toMatchObject({ status: "ready", value: 1700 });
  });

  it("doesn't take the host's total for a quantity the host didn't have", () => {
    const store = make({
      before: cart([line("a", 100, 3)], { total: 300 }),
      now: cart([line("a", 100, 3, { rule: { step: 2 } })], { total: 300 }),
    });
    expect(total(store).status).toBe("unknown");
  });

  it("asks the host when the order changes, and keeps the last total meanwhile", async () => {
    const { fn, calls } = slowTotal();
    const store = make(
      { before: { ...before, total: 2000 }, now: { ...now, total: 1700 } },
      { getTotal: fn },
    );
    expect(fn).not.toHaveBeenCalled();
    store.acceptAll();
    expect(fn).not.toHaveBeenCalled();
    pick(store, "milk", "remove");
    expect(total(store)).toEqual({ status: "pending", value: 1700, before: 2000 });
    expect(ids(last(calls).args[0].lines)).toEqual(["eggs", "tea", "jam"]);
    await last(calls).done(1190);
    expect(total(store)).toEqual({ status: "ready", value: 1190, before: 2000, difference: -810 });
    expect(store.result().total).toBe(1190);
  });

  it("asks from the start when the host has only the function", async () => {
    const { fn, calls } = slowTotal();
    const store = createCartCheck({ before, now }, () => ({ onConfirm: vi.fn(), getTotal: fn }));
    // Not while a component renders: only once it is there.
    expect(fn).not.toHaveBeenCalled();
    expect(total(store).status).toBe("pending");
    store.start();
    expect(fn).toHaveBeenCalledTimes(1);
    await last(calls).done(1500);
    // The old sum is ours and the new total theirs, so they aren't compared.
    expect(total(store)).toEqual({ status: "ready", value: 1500 });
  });

  it("takes a total that is there at once without a wait", () => {
    const store = make({ before, now }, { getTotal: (r) => r.lines.length * 100 });
    const seen: string[] = [];
    store.subscribe(() => seen.push(total(store).status));
    pick(store, "milk", "remove");
    expect(total(store)).toMatchObject({ status: "ready", value: 300 });
    expect(seen).toEqual(["ready"]);
  });

  it("drops a late total for an older order", async () => {
    const { fn, calls } = slowTotal();
    const store = make({ before, now }, { getTotal: fn });
    pick(store, "milk", "remove");
    pick(store, "eggs", "remove");
    const [first, second, third] = calls;
    expect(first?.args[1].signal.aborted).toBe(true);
    expect(second?.args[1].signal.aborted).toBe(true);
    await third?.done(3);
    await second?.done(2);
    await first?.fail();
    expect(total(store)).toMatchObject({ status: "ready", value: 3 });
  });

  it("drops a request when the order is back to one it knows", async () => {
    const { fn, calls } = slowTotal();
    const store = make({ before, now: { ...now, total: 1700 } }, { getTotal: fn });
    pick(store, "milk", "remove");
    pick(store, "milk");
    expect(total(store)).toMatchObject({ status: "ready", value: 1700 });
    expect(last(calls).args[1].signal.aborted).toBe(true);
    await last(calls).done(1);
    expect(total(store)).toMatchObject({ status: "ready", value: 1700 });
  });

  it("can try a failed total again, and takes a broken one for a failure", async () => {
    const { fn, calls } = slowTotal();
    const store = make({ before, now }, { getTotal: fn });
    await last(calls).fail();
    expect(total(store).status).toBe("failed");
    store.retryTotal();
    expect(total(store).status).toBe("pending");
    await last(calls).done(12.5);
    expect(total(store).status).toBe("failed");
    store.retryTotal();
    await last(calls).done(12);
    expect(total(store)).toMatchObject({ status: "ready", value: 12 });
    store.retryTotal();
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("takes a getTotal that throws for a failure", () => {
    const getTotal = () => {
      throw new Error("no");
    };
    expect(total(make({ before, now }, { getTotal })).status).toBe("failed");
  });

  it("stops asking when it is unmounted, and asks again when it is back", async () => {
    const { fn, calls } = slowTotal();
    const store = make({ before, now }, { getTotal: fn });
    store.stop();
    expect(calls[0]?.args[1].signal.aborted).toBe(true);
    await calls[0]?.done(1);
    expect(total(store).status).toBe("pending");
    store.start();
    expect(fn).toHaveBeenCalledTimes(2);
    await calls[1]?.done(2);
    expect(total(store).value).toBe(2);
  });
});

describe("replacements", () => {
  const offers = (store: CartStore, id: string) => store.getState().offers.get(key(store, id));

  it("loads them once, with the line as it was wanted", async () => {
    const { fn, calls } = slowOffers();
    const store = make({ before, now }, { replacements: fn });
    store.offer(key(store, "eggs"));
    store.offer(key(store, "eggs"));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(last(calls).args[0]).toMatchObject({ id: "eggs", quantity: 6 });
    expect(offers(store, "eggs")).toEqual({ status: "loading", lines: [] });
    await last(calls).done([line("quail", 90), line("duck", 80, 0)]);
    // One that is sold out itself is no replacement.
    expect(offers(store, "eggs")).toMatchObject({ status: "ready", lines: [{ id: "quail" }] });
    store.offer(key(store, "eggs"));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("takes ready ones at once, and the wanted quantity where none is given", () => {
    const store = make({ before, now }, { replacements: () => [{ id: "q", name: "Q", price: 9 }] });
    store.offer(key(store, "eggs"));
    expect(offers(store, "eggs")).toEqual({
      status: "ready",
      lines: [{ id: "q", name: "Q", price: 9, quantity: 6 }],
    });
  });

  it("asks nobody for a fee, an unknown row or without a function", () => {
    const replacements = vi.fn(() => []);
    const store = make({ before, now: { ...now, fees: [fee("delivery", 900)] } }, { replacements });
    store.offer(key(store, "delivery"));
    store.offer("nothing");
    expect(replacements).not.toHaveBeenCalled();
    const bare = make();
    bare.offer(key(bare, "eggs"));
    expect(bare.getState().offers.size).toBe(0);
  });

  it("can try again after a failure or a broken price", async () => {
    const { fn, calls } = slowOffers();
    const store = make({ before, now }, { replacements: fn });
    store.offer(key(store, "eggs"));
    await last(calls).fail();
    expect(offers(store, "eggs")).toEqual({ status: "failed", lines: [] });
    store.offer(key(store, "eggs"));
    expect(offers(store, "eggs")?.status).toBe("loading");
    await last(calls).done([line("quail", 0.5)]);
    expect(offers(store, "eggs")?.status).toBe("failed");
  });

  it("keeps rows apart, whichever answers first", async () => {
    const { fn, calls } = slowOffers();
    const store = make({ before, now }, { replacements: fn });
    store.offer(key(store, "eggs"));
    store.offer(key(store, "bread"));
    await calls[1]?.done([line("rolls", 1)]);
    await calls[0]?.done([line("quail", 1)]);
    expect(offers(store, "eggs")?.lines[0]?.id).toBe("quail");
    expect(offers(store, "bread")?.lines[0]?.id).toBe("rolls");
  });

  it("aborts on unmount, and loads again when it is back", async () => {
    const { fn, calls } = slowOffers();
    const store = make({ before, now }, { replacements: fn });
    store.offer(key(store, "eggs"));
    store.stop();
    expect(calls[0]?.args[1].signal.aborted).toBe(true);
    store.start();
    store.offer(key(store, "eggs"));
    expect(fn).toHaveBeenCalledTimes(2);
    await calls[0]?.done([line("late", 1)]);
    expect(offers(store, "eggs")?.status).toBe("loading");
    await calls[1]?.done([line("quail", 1)]);
    expect(offers(store, "eggs")?.lines[0]?.id).toBe("quail");
  });
});

describe("confirm", () => {
  it("waits for every question", async () => {
    const onConfirm = vi.fn();
    const store = make({ before, now }, { onConfirm });
    await store.confirm();
    store.acceptAll();
    await store.confirm();
    expect(onConfirm).not.toHaveBeenCalled();
    pick(store, "bread", "remove");
    await store.confirm();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(status(store)).toBe("done");
  });

  it("hands over the order as it was agreed to", async () => {
    const onConfirm = vi.fn();
    const store = make({ before, now }, { onConfirm });
    answerAll(store);
    await store.confirm();
    expect(onConfirm).toHaveBeenCalledWith({
      currency: "EUR",
      lines: now.lines,
      fees: before.fees,
      total: 1450,
      removed: [before.lines[1]],
      swapped: [],
      later: [],
    });
  });

  it("confirms once, however often it is pressed", async () => {
    const { fn, calls } = slowConfirm();
    const store = make({ before, now }, { onConfirm: fn });
    answerAll(store);
    void store.confirm();
    void store.confirm();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(status(store)).toBe("saving");
    // Nothing can change under an order that is on its way.
    pick(store, "milk", "remove");
    pick(store, "milk");
    store.acceptAll();
    expect(picks(store).milk).toBe("accept");
    await last(calls).done(undefined);
    void store.confirm();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("keeps every choice when it fails, and can try again", async () => {
    const { fn, calls } = slowConfirm();
    const store = make({ before, now }, { onConfirm: fn });
    answerAll(store);
    void store.confirm();
    const error = new Error("offline");
    await last(calls).fail(error);
    expect(store.getState()).toMatchObject({ status: "failed", error });
    expect(picks(store)).toEqual({ milk: "accept", eggs: "accept", bread: "remove" });
    pick(store, "milk", "remove");
    void store.confirm();
    await last(calls).done(undefined);
    expect(status(store)).toBe("done");
  });

  it("takes an onConfirm that throws for a failure", async () => {
    const onConfirm = () => {
      throw new Error("no");
    };
    const store = make({ before, now }, { onConfirm });
    answerAll(store);
    await store.confirm();
    expect(status(store)).toBe("failed");
  });

  it("waits for a total that is pending or failed", async () => {
    const { fn, calls } = slowTotal();
    const onConfirm = vi.fn();
    const store = make({ before, now }, { getTotal: fn, onConfirm });
    answerAll(store);
    await store.confirm();
    await last(calls).fail();
    await store.confirm();
    expect(onConfirm).not.toHaveBeenCalled();
    store.retryTotal();
    await last(calls).done(5);
    await store.confirm();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("goes ahead with a total that is only shown at payment, and hands over none", async () => {
    const onConfirm = vi.fn();
    const store = make({ before, now: { ...now, total: 1 } }, { onConfirm });
    answerAll(store);
    pick(store, "milk", "remove");
    await store.confirm();
    expect(onConfirm.mock.calls[0]?.[0].total).toBeUndefined();
    expect(status(store)).toBe("done");
  });

  it("tells the host what to watch for, once the order went through", async () => {
    const { fn, calls } = slowConfirm();
    const onNotify = vi.fn();
    const store = make({ before, now }, { onConfirm: fn, onNotify });
    store.acceptAll();
    pick(store, "bread", "later");
    void store.confirm();
    expect(ids(fn.mock.calls[0]?.[0].later ?? [])).toEqual(["bread"]);
    expect(fn.mock.calls[0]?.[0].removed).toEqual([]);
    await last(calls).fail();
    expect(onNotify).not.toHaveBeenCalled();
    void store.confirm();
    await last(calls).done(undefined);
    expect(onNotify).toHaveBeenCalledTimes(1);
    expect(onNotify).toHaveBeenCalledWith([before.lines[1]]);
  });

  it("drops an answer that comes after the carts went away", async () => {
    const { fn, calls } = slowConfirm();
    const store = make({ before, now }, { onConfirm: fn });
    answerAll(store);
    void store.confirm();
    store.update({});
    await last(calls).fail();
    expect(status(store)).toBe("idle");
  });

  it("only opens again for another cart from the shop", async () => {
    const store = make();
    answerAll(store);
    await store.confirm();
    // The host saves what was agreed to before it asks the shop again.
    store.update({ before: cart([line("milk", 250, 2)]), now });
    expect(status(store)).toBe("done");
    store.update({ before, now: { ...now, lines: [] } });
    expect(status(store)).toBe("open");
    expect(store.getState().picks.size).toBe(0);
    expect(store.getState().n).toBe(2);
  });
});

describe("nothing left", () => {
  const gone = { before: cart([line("a", 100), line("b", 100)]), now: cart([]) };

  it("is empty as soon as nothing can be ordered, without a total to pay", () => {
    const store = make({ ...gone, now: cart([], { fees: [fee("delivery", 300)] }) });
    expect(store.getState().empty).toBe(true);
    expect(total(store)).toEqual({ status: "unknown", before: 200 });
    expect(store.result().total).toBeUndefined();
    pick(store, "a", line("x", 100));
    expect(store.getState().empty).toBe(false);
    expect(total(store).value).toBe(400);
  });

  it("goes to onEmpty instead of onConfirm, without answering every row", async () => {
    const onConfirm = vi.fn();
    const onEmpty = vi.fn();
    const onNotify = vi.fn();
    const store = make(gone, { onConfirm, onEmpty, onNotify });
    pick(store, "a", "later");
    await store.confirm();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onEmpty.mock.calls[0]?.[0]).toMatchObject({
      lines: [],
      later: [{ id: "a" }],
      removed: [{ id: "b" }],
    });
    expect(onNotify).toHaveBeenCalledTimes(1);
    expect(status(store)).toBe("done");
  });

  it("stays where it is without an onEmpty", async () => {
    const onConfirm = vi.fn();
    const store = make(gone, { onConfirm });
    await store.confirm();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(status(store)).toBe("open");
  });

  it("asks nobody for the total of nothing", () => {
    const getTotal = vi.fn(() => 1);
    make(gone, { getTotal });
    expect(getTotal).not.toHaveBeenCalled();
  });
});

describe("changed again", () => {
  /** Answers everything, confirms, and gets `next` back. */
  async function again(next: Cart, prepare: (store: CartStore) => void = answerAll) {
    const { fn, calls } = slowConfirm();
    const store = make({ before, now }, { onConfirm: fn });
    prepare(store);
    void store.confirm();
    const sent = last(calls).args[0];
    await last(calls).done({ now: next });
    return { store, sent, calls };
  }
  const withRolls = (s: CartStore) => {
    s.acceptAll();
    pick(s, "bread", line("rolls", 280));
  };

  it("keeps each choice that still applies, and says what is new", async () => {
    const lines = [line("milk", 270, 2), line("eggs", 50, 4), line("tea", 350), line("jam", 120)];
    const { store } = await again({ ...now, lines });
    expect(status(store)).toBe("open");
    expect(store.getState().round).toBe(1);
    expect(picks(store)).toEqual({ eggs: "accept", bread: "remove" });
    expect(news(store)).toEqual(["milk", "jam"]);
    expect(total(store)).toMatchObject({ value: 1510, before: 1800 });
  });

  it("keeps an accepted price that turned out lower", async () => {
    const { store } = await again(milkAt(240));
    expect(picks(store)).toEqual({ milk: "accept", eggs: "accept", bread: "remove" });
    expect(news(store)).toEqual([]);
    expect(left(store.getState())).toBe(0);
  });

  it("asks again for another quantity", async () => {
    const lines = [line("milk", 250, 2), line("eggs", 50, 2), line("tea", 350), line("jam", 100)];
    const { store } = await again({ ...now, lines });
    expect(news(store)).toEqual(["eggs"]);
    expect(picks(store)).not.toHaveProperty("eggs");
  });

  it("doesn't expect a removed line back, and doesn't call it sold out", async () => {
    const lines = [line("eggs", 50, 4), line("tea", 350), line("jam", 120)];
    const { store, sent } = await again({ ...now, lines }, (s) => {
      answerAll(s);
      pick(s, "milk", "remove");
    });
    expect(ids(sent.lines)).toEqual(["eggs", "tea", "jam"]);
    expect(picks(store)).toMatchObject({ milk: "remove", bread: "remove" });
    expect(changed(store)).toContainEqual(["milk", "up"]);
    expect(news(store)).toEqual(["jam"]);
    pick(store, "milk");
    expect(ids(store.result().lines)).toContain("milk");
  });

  it("keeps a removed line in sight and removed, though it is back to normal", async () => {
    const lines = [line("milk", 200, 2), line("jam", 90)];
    const { store } = await again({ ...now, lines }, (s) => {
      answerAll(s);
      pick(s, "milk", "remove");
    });
    expect(changed(store)).toContainEqual(["milk"]);
    expect(picks(store)).toMatchObject({ milk: "remove" });
    pick(store, "milk");
    expect(changed(store)).toContainEqual(["milk"]);
    expect(ids(store.result().lines)).toContain("milk");
  });

  it("keeps a swap at the same or a better price, with the new price", async () => {
    const { store } = await again({ ...now, lines: [...now.lines, line("rolls", 260)] }, withRolls);
    expect(picks(store)).toMatchObject({ bread: "rolls" });
    // It isn't a line the shop added.
    expect(changed(store)).toHaveLength(4);
    expect(total(store).value).toBe(1450 + 260);
  });

  it("asks again about a swap that got dearer, as the shop's version", async () => {
    const { store } = await again({ ...now, lines: [...now.lines, line("rolls", 310)] }, withRolls);
    expect(picks(store)).not.toHaveProperty("bread");
    expect(changed(store)).toContainEqual(["bread", "replaced", "up"]);
    expect(news(store)).toEqual(["bread"]);
  });

  it("asks again about a swap that is sold out too", async () => {
    for (const lines of [now.lines, [...now.lines, line("rolls", 280, 0)]]) {
      const { store } = await again({ ...now, lines }, withRolls);
      expect(picks(store)).not.toHaveProperty("bread");
      expect(changed(store)).toContainEqual(["bread", "gone"]);
      expect(news(store)).toEqual(["bread"]);
    }
  });

  it("tells two lines with one id apart when the first was removed", async () => {
    const two = (price: number) =>
      cart([line("a", price, 1, { variant: "S" }), line("a", price, 1, { variant: "M" })]);
    const { fn, calls } = slowConfirm();
    const store = make({ before: two(100), now: two(120) }, { onConfirm: fn });
    const [first, second] = store.getState().rows.map((r) => r.key) as [string, string];
    store.choose(first, "remove");
    store.choose(second, "accept");
    void store.confirm();
    await last(calls).done({ now: cart([line("a", 130, 1, { variant: "M" })]) });
    expect(store.getState().rows.map((r) => r.to?.price)).toEqual([120, 130]);
    expect([...store.getState().picks]).toEqual([[first, "remove"]]);
  });

  it("shows what the shop added or charges on top now", async () => {
    const { store } = await again({
      ...now,
      lines: [...now.lines, line("bag", 10)],
      fees: [fee("delivery", 400), fee("service", 50)],
    });
    expect(news(store)).toEqual(["bag", "delivery", "service"]);
    expect(left(store.getState())).toBe(3);
  });

  it("asks everything but removals again in another currency", async () => {
    const { store } = await again({ ...now, currency: "USD" });
    expect(picks(store)).toEqual({ bread: "remove" });
    expect(store.getState().currency).toBe("USD");
  });

  it("offers no line at a price from another currency", async () => {
    // Left out, so not in the answer: what the milk costs in dollars isn't known.
    const { store } = await again({ ...now, currency: "USD", lines: now.lines.slice(1) }, (s) => {
      answerAll(s);
      pick(s, "milk", "remove");
    });
    expect(picks(store)).toMatchObject({ milk: "remove" });
    expect(store.getState().rows[0]).toMatchObject({ kinds: ["gone"], to: undefined });
  });

  it("shows no old total in a new currency while the new one is on its way", () => {
    const { fn } = slowTotal();
    const store = make(
      { before: { ...before, total: 2000 }, now: { ...now, total: 1700 } },
      { getTotal: fn },
    );
    store.update({ before: { ...before, total: 2000 }, now: { ...now, currency: "USD" } });
    expect(total(store)).toEqual({ status: "pending", before: 2000 });
  });

  it("uses the total that came with the answer", async () => {
    const { fn, calls } = slowConfirm();
    const getTotal = vi.fn(() => 7);
    const store = make({ before, now }, { onConfirm: fn, getTotal });
    answerAll(store);
    pick(store, "milk", "remove");
    void store.confirm();
    getTotal.mockClear();
    const lines = [line("eggs", 50, 4), line("tea", 350), line("jam", 120)];
    await last(calls).done({ now: { ...now, lines, total: 999 } });
    expect(total(store)).toMatchObject({ status: "ready", value: 999 });
    expect(getTotal).not.toHaveBeenCalled();
    pick(store, "milk");
    expect(getTotal).toHaveBeenCalledTimes(1);
  });

  it("is over when the answer is the saved cart", async () => {
    const { store } = await again(before, (s) => {
      s.acceptAll();
      pick(s, "bread", line("rolls", 280));
      s.choose(key(s, "bread"), "later");
      pick(s, "bread", "remove");
    });
    // The bread is back, but it was removed, and that stands.
    expect(changed(store)).toEqual([["bread"]]);
    expect(status(store)).toBe("open");
    const plain = make({ before, now: milkAt(250) }, { onConfirm: () => ({ now: before }) });
    pick(plain, "milk", "accept");
    pick(plain, "eggs", "accept");
    pick(plain, "bread", line("rolls", 1));
    await plain.confirm();
    expect(status(plain)).toBe("open");
    const milk = cart([line("milk", 200)]);
    const one = make(
      { before: milk, now: cart([line("milk", 250)]) },
      { onConfirm: () => ({ now: milk }) },
    );
    one.acceptAll();
    await one.confirm();
    expect(status(one)).toBe("idle");
  });

  it("takes an answer with a broken cart for a failure, with every choice kept", async () => {
    const { store } = await again(cart([line("milk", 0.5)]));
    expect(status(store)).toBe("failed");
    expect(picks(store)).toEqual({ milk: "accept", eggs: "accept", bread: "remove" });
  });

  it("isn't undone by the host's props, which are behind the answer", async () => {
    const { store } = await again(milkAt(270));
    store.update({ before, now: structuredClone(now) });
    expect(store.getState().rows[0]?.to?.price).toBe(270);
    store.update({ before, now: structuredClone(now), tolerance: 1 });
    expect(store.getState().rows[0]?.to?.price).toBe(270);
    store.update({ before, now: milkAt(260), tolerance: 1 });
    expect(store.getState().rows[0]?.to?.price).toBe(260);
  });

  it("can go around more than once", async () => {
    const { store, calls } = await again(milkAt(270));
    pick(store, "milk", "accept");
    void store.confirm();
    await last(calls).done({ now: milkAt(280) });
    expect(store.getState().round).toBe(2);
    expect(news(store)).toEqual(["milk"]);
    pick(store, "milk", "accept");
    void store.confirm();
    await last(calls).done(undefined);
    expect(status(store)).toBe("done");
  });

  it("forgets the replacements of a row that is new, and keeps the others", async () => {
    const { fn, calls } = slowConfirm();
    const store = make({ before, now }, { onConfirm: fn, replacements: () => [line("x", 1)] });
    store.offer(key(store, "milk"));
    store.offer(key(store, "eggs"));
    answerAll(store);
    void store.confirm();
    await last(calls).done({ now: milkAt(270) });
    expect([...store.getState().offers.keys()]).toEqual([key(store, "eggs")]);
  });
});

describe("a new cart from the host", () => {
  it("compares again and keeps each choice that still applies", () => {
    const store = make();
    answerAll(store);
    store.update({ before, now: milkAt(270) });
    expect(picks(store)).toEqual({ eggs: "accept", bread: "remove" });
    expect(news(store)).toEqual(["milk"]);
    expect(store.getState()).toMatchObject({ n: 1, round: 1 });
  });

  it("keeps a swap the shop says nothing about", () => {
    const store = make();
    pick(store, "bread", line("rolls", 280));
    store.update({ before, now: milkAt(270) });
    expect(picks(store)).toEqual({ bread: "rolls" });
  });

  it("sees a line that sold out, and one that came back", () => {
    const store = make();
    pick(store, "milk", "accept");
    store.update({ before, now: { ...now, lines: [line("bread", 300), ...now.lines.slice(1)] } });
    expect(changed(store)).toEqual([
      ["milk", "gone"],
      ["eggs", "fewer"],
      ["tea", "down"],
    ]);
    expect(picks(store)).toEqual({});
    expect(news(store)).toEqual(["milk"]);
  });

  it("starts over for another saved cart", () => {
    const store = make();
    answerAll(store);
    store.update({ before: { ...before, lines: before.lines.slice(0, 2) }, now });
    expect(store.getState().picks.size).toBe(0);
    expect(store.getState()).toMatchObject({ n: 2, round: 0, fresh: [] });
  });

  it("asks again when the tolerance shrinks", () => {
    const store = make({ before, now, tolerance: 100 });
    expect(left(store.getState())).toBe(2);
    store.update({ before, now, tolerance: 0 });
    expect(left(store.getState())).toBe(3);
  });

  it("waits while an order is on its way", async () => {
    const { fn, calls } = slowConfirm();
    const store = make({ before, now }, { onConfirm: fn });
    answerAll(store);
    void store.confirm();
    store.update({ before, now: milkAt(270) });
    expect(store.getState().rows[0]?.to?.price).toBe(250);
    await last(calls).fail();
    expect(status(store)).toBe("open");
    expect(store.getState().rows[0]?.to?.price).toBe(270);
  });

  it("forgets what it held when the host takes it back meanwhile", async () => {
    const { fn, calls } = slowConfirm();
    const store = make({ before, now }, { onConfirm: fn });
    answerAll(store);
    void store.confirm();
    store.update({ before, now: milkAt(270) });
    store.update({ before, now });
    await last(calls).fail();
    expect(status(store)).toBe("failed");
    expect(store.getState().rows[0]?.to?.price).toBe(250);
  });

  it("knows the answer again when the host passes it on as the new cart", async () => {
    const lines = [line("eggs", 50, 4), line("tea", 350), line("jam", 120), line("rolls", 280)];
    const answer = { ...now, lines };
    const store = make({ before, now }, { onConfirm: () => ({ now: answer }) });
    answerAll(store);
    pick(store, "milk", "remove");
    pick(store, "bread", line("rolls", 280));
    await store.confirm();
    const heard = vi.fn();
    store.subscribe(heard);
    store.update({ before, now: structuredClone(answer) });
    expect(heard).not.toHaveBeenCalled();
    expect(picks(store)).toMatchObject({ milk: "remove", bread: "rolls" });
  });

  it("lets a failure stand when nothing about the cart moved", async () => {
    const store = make({ before, now }, { onConfirm: () => Promise.reject(new Error("no")) });
    answerAll(store);
    await store.confirm();
    store.update({ before: structuredClone(before), now: structuredClone(now), tolerance: 1 });
    expect(status(store)).toBe("failed");
  });
});

describe("any order of events", () => {
  /** A small seeded generator, so a failure can be run again. */
  const random = (seed: number) => {
    let state = seed;
    return () => {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;
    };
  };

  it("always shows the sum of the kept lines when the host gives no total", async () => {
    for (let seed = 1; seed <= 150; seed++) {
      const next = random(seed);
      const int = (n: number) => Math.floor(next() * n);
      const some = <T>(list: readonly T[]) => list[int(list.length)] as T;
      const lines = (n: number) =>
        Array.from({ length: n }, () =>
          line(some(["a", "b", "c", "d", "e", "__proto__"]), int(900), int(4), {
            replaces: int(5) ? undefined : some(["a", "b", "x"]),
            rule: int(5) ? undefined : { step: 1 + int(3), min: 1 + int(2) },
          }),
        );
      const fees = () =>
        Array.from({ length: int(3) }, () => fee(some(["f", "g"]), int(400) - 200));
      const saved = cart(lines(1 + int(6)), { fees: fees() });
      let answer: CartAnswer | undefined;
      const store = make(
        { before: saved, now: cart(lines(int(7)), { fees: fees() }) },
        { onConfirm: () => answer },
      );
      for (let turn = 0; turn < 25; turn++) {
        const act = int(8);
        const row = some(store.getState().changes);
        if (act === 0) {
          store.update({ before: saved, now: cart(lines(int(7)), { fees: fees() }) });
        } else if (act === 1) {
          store.acceptAll();
        } else if (act === 2) {
          const priced = [...store.result().lines.slice(int(2)), ...lines(int(2))];
          answer = int(2) ? { now: cart(priced) } : undefined;
          await store.confirm();
        } else if (row) {
          const swap = line(some(["s", "t", "a"]), int(500), 1 + int(3));
          store.choose(row.key, some(["accept", "remove", "later", swap, undefined]));
        }
        const state = store.getState();
        if (state.status === "idle") continue;
        const where = `seed ${seed}, turn ${turn}`;
        // Counted again here, from the rows and the answers alone.
        let expected = 0;
        let kept = 0;
        for (const r of state.rows) {
          const p = state.picks.get(r.key);
          const l = p === "remove" || p === "later" ? undefined : typeof p === "object" ? p : r.to;
          expected += l ? l.price * l.quantity : 0;
          if (!r.fee) kept += l?.quantity ?? 0;
        }
        expect(state.empty, where).toBe(kept === 0);
        expect(state.total.value, where).toBe(kept ? expected : undefined);
        const sent = store.result();
        const sum =
          sent.lines.reduce((n, l) => n + l.price * l.quantity, 0) +
          sent.fees.reduce((n, f) => n + f.amount, 0);
        expect(sent.total, where).toBe(kept ? sum : undefined);
        expect(new Set(state.rows.map((r) => r.key)).size, where).toBe(state.rows.length);
      }
    }
  });
});
