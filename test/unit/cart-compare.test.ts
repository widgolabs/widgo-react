import { describe, expect, it } from "vitest";
import {
  type Cart,
  type CartFee,
  type CartKind,
  type CartLine,
  type CartRow,
  compareCart,
  formatMoney,
} from "../../src/core/cart-compare";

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
/** Spaces in money are no-break ones, which differ between ICU versions. */
const plain = (s: string) => s.replace(/\s/g, " ");
const only = (rows: readonly CartRow[]) => {
  expect(rows).toHaveLength(1);
  return rows[0] as CartRow;
};
const one = (before: CartLine | null, now: CartLine | null, tolerance?: number) =>
  only(compareCart(cart(before ? [before] : []), cart(now ? [now] : []), { tolerance }).rows);
const said = ({ kinds, asks }: CartRow): [CartKind[], boolean] => [[...kinds], asks];

describe("formatMoney", () => {
  it.each([
    [1240, "EUR", "€12.40"],
    [5, "USD", "$0.05"],
    [0, "USD", "$0.00"],
    [1240, "JPY", "¥1,240"],
    [1240, "KWD", "KWD 1.240"],
    [7, "BHD", "BHD 0.007"],
    [12345, "UYW", "UYW 1.2345"],
    [-5, "EUR", "-€0.05"],
    [-1240, "KWD", "-KWD 1.240"],
    // Engines disagree about these; payment providers count two digits.
    [1250000, "HUF", "HUF 12,500.00"],
    [1250000, "IDR", "IDR 12,500.00"],
  ])("writes %i %s as %s", (amount, currency, text) => {
    expect(plain(formatMoney(amount, currency, "en-US"))).toBe(text);
  });

  it("keeps every digit of a very large amount", () => {
    expect(formatMoney(Number.MAX_SAFE_INTEGER, "EUR", "en-US")).toBe("€90,071,992,547,409.91");
    expect(plain(formatMoney(-Number.MAX_SAFE_INTEGER, "KWD", "en-US"))).toBe(
      "-KWD 9,007,199,254,740.991",
    );
  });

  it("follows the locale", () => {
    expect(plain(formatMoney(123456, "EUR", "de-DE"))).toBe("1.234,56 €");
  });

  it("takes a currency in small letters", () => {
    expect(formatMoney(1240, "jpy", "en-US")).toBe("¥1,240");
  });
});

describe("compareCart", () => {
  it("finds nothing between equal carts", () => {
    const before = cart([line("a", 100, 2), line("b", 50)], { fees: [fee("delivery", 499)] });
    const result = compareCart(before, structuredClone(before));
    expect(result.changes).toEqual([]);
    expect(result.rows).toHaveLength(3);
    expect(result).toMatchObject({ before: 749, now: 749, difference: 0 });
  });

  it("finds nothing in empty carts", () => {
    expect(compareCart(cart([]), cart([]))).toEqual({
      rows: [],
      changes: [],
      before: 0,
      now: 0,
      difference: 0,
    });
  });

  it("doesn't change what it is given", () => {
    const before = cart([line("a", 100, 3)]);
    const now = cart([line("a", 90, 3, { rule: { step: 2 } })]);
    const copies = structuredClone([before, now]);
    compareCart(before, now);
    expect([before, now]).toEqual(copies);
  });

  it.each<[string, CartLine | null, CartLine | null, CartKind[], boolean]>([
    ["dearer", line("a", 100), line("a", 120), ["up"], true],
    ["cheaper", line("a", 100), line("a", 80), ["down"], false],
    ["fewer", line("a", 100, 3), line("a", 100, 1), ["fewer"], true],
    ["missing", line("a", 100), null, ["gone"], true],
    ["there with none left", line("a", 100), line("a", 100, 0), ["gone"], true],
    ["replaced", line("a", 100), line("b", 100, 1, { replaces: "a" }), ["replaced"], true],
    [
      "replaced by a dearer one",
      line("a", 100),
      line("b", 130, 1, { replaces: "a" }),
      ["replaced", "up"],
      true,
    ],
    [
      "replaced by fewer, cheaper ones",
      line("a", 100, 3),
      line("b", 90, 2, { replaces: "a" }),
      ["replaced", "down", "fewer"],
      true,
    ],
    ["added", null, line("a", 100), ["added"], true],
    ["added for nothing", null, line("a", 0), ["added"], false],
    ["dearer and fewer", line("a", 100, 3), line("a", 120, 2), ["up", "fewer"], true],
    ["cheaper and fewer", line("a", 100, 3), line("a", 80, 2), ["down", "fewer"], true],
    ["moved up by the shop", line("a", 100), line("a", 100, 2), ["rule"], true],
    [
      "raised to a minimum",
      line("a", 100),
      line("a", 100, 1, { rule: { min: 2 } }),
      ["rule"],
      true,
    ],
    [
      "held to a maximum",
      line("a", 100, 5),
      line("a", 100, 5, { rule: { max: 3 } }),
      ["rule"],
      true,
    ],
    [
      "sold in packs and dearer",
      line("a", 100, 5),
      line("a", 110, 5, { rule: { step: 2 } }),
      ["up", "rule"],
      true,
    ],
    [
      "short beyond its rule",
      line("a", 100, 5),
      line("a", 100, 3, { rule: { step: 2 } }),
      ["fewer"],
      true,
    ],
    [
      "under a rule it keeps",
      line("a", 100, 4),
      line("a", 100, 4, { rule: { step: 2, min: 2, max: 8 } }),
      [],
      false,
    ],
  ])("says what a line is that is %s", (_, before, now, kinds, asks) => {
    expect(said(one(before, now))).toEqual([kinds, asks]);
  });

  it("proposes the nearest quantity the rule allows", () => {
    const propose = (wanted: number, rule: CartLine["rule"]) =>
      one(line("a", 1, wanted), line("a", 1, wanted, { rule })).to?.quantity;
    expect(propose(5, { step: 2 })).toBe(4);
    expect(propose(1, { step: 6 })).toBe(6);
    expect(propose(8, { min: 3, step: 4 })).toBe(7);
    expect(propose(1, { min: 3 })).toBe(3);
    expect(propose(9, { min: 2, step: 2, max: 7 })).toBe(6);
    // More than the most: it can't be ordered at all.
    expect(one(line("a", 1), line("a", 1, 1, { rule: { min: 5, max: 4 } })).kinds).toEqual([
      "gone",
    ]);
  });

  it("only tells about a rise within the tolerance of the line", () => {
    expect(one(line("a", 100, 2), line("a", 105, 2), 10)).toMatchObject({
      kinds: ["up"],
      asks: false,
    });
    expect(one(line("a", 100, 3), line("a", 105, 3), 10).asks).toBe(true);
    expect(one(line("a", 100), line("a", 101)).asks).toBe(true);
    // It doesn't cover a new line, whatever that costs, nor what else happened to this one.
    expect(one(null, line("a", 5), 10).asks).toBe(true);
    expect(one(line("a", 100, 3), line("a", 101, 2), 10).asks).toBe(true);
    expect(one(line("a", 100), line("a", 101), Number.NaN).asks).toBe(true);
  });

  it("tells and asks about fees as lines of the order", () => {
    const { rows, difference } = compareCart(
      cart([line("a", 1000)], {
        fees: [fee("delivery", 300), fee("service", 100), fee("voucher", -500), fee("bag", 10)],
      }),
      cart([line("a", 1000)], {
        fees: [fee("delivery", 450), fee("service", 50), fee("bag", 10), fee("heavy", 200)],
      }),
    );
    expect(rows.map((r) => [r.from?.id ?? r.to?.id, r.fee, ...said(r)])).toEqual([
      ["a", false, [], false],
      ["delivery", true, ["up"], true],
      ["service", true, ["down"], false],
      // A discount that went makes the order dearer.
      ["voucher", true, ["up"], true],
      ["bag", true, [], false],
      ["heavy", true, ["up"], true],
    ]);
    expect(rows[3]?.to).toMatchObject({ price: 0 });
    expect(difference).toBe(800);
  });

  it("only tells about a new discount, and says nothing of a fee of nothing", () => {
    const { changes } = compareCart(
      cart([]),
      cart([], { fees: [fee("voucher", -500), fee("delivery", 0)] }),
    );
    expect(changes.map(said)).toEqual([[["down"], false]]);
  });

  it("covers a fee with the tolerance too", () => {
    const { rows } = compareCart(
      cart([], { fees: [fee("delivery", 300)] }),
      cart([], { fees: [fee("delivery", 310)] }),
      { tolerance: 10 },
    );
    expect(only(rows).asks).toBe(false);
  });

  it("does no arithmetic between two currencies", () => {
    const result = compareCart(
      cart([line("a", 100), line("b", 100, 2)], { fees: [fee("delivery", 5)] }),
      cart([line("a", 90), line("b", 90, 1)], { currency: "USD", fees: [fee("delivery", 5)] }),
      { tolerance: 1e6 },
    );
    expect(result.rows.map(said)).toEqual([
      [["currency"], true],
      [["currency", "fewer"], true],
      [["currency"], true],
    ]);
    expect(result).toMatchObject({ before: 305, now: 185, difference: undefined });
  });

  it("knows a currency in small letters", () => {
    expect(
      compareCart(cart([line("a", 1)]), cart([line("a", 1)], { currency: "eur" })).changes,
    ).toEqual([]);
  });

  it("keeps the order's order, with a replacement in place and new lines after", () => {
    const { rows } = compareCart(
      cart([line("a", 1), line("b", 1), line("c", 1)]),
      cart([line("n", 1), line("c", 1), line("x", 1, 1, { replaces: "b" }), line("a", 1)]),
    );
    expect(rows.map((r) => [r.from?.id, r.to?.id])).toEqual([
      ["a", "a"],
      ["b", "x"],
      ["c", "c"],
      [undefined, "n"],
    ]);
  });

  it("adds a replacement for something that is still there, or never was", () => {
    const { rows } = compareCart(
      cart([line("a", 1, 3)]),
      cart([
        line("a", 1, 2),
        line("x", 1, 1, { replaces: "a" }),
        line("y", 1, 1, { replaces: "nothing" }),
      ]),
    );
    expect(rows.map((r) => [r.to?.id, ...r.kinds])).toEqual([
      ["a", "fewer"],
      ["x", "added"],
      ["y", "added"],
    ]);
  });

  it("knows a replacement again once it is in the saved cart itself", () => {
    // What a host saves after the order went through, still saying what it was put in for.
    const saved = cart([line("x", 100, 1, { replaces: "a" })]);
    expect(compareCart(saved, structuredClone(saved)).changes).toEqual([]);
  });

  it("takes the replacement for something that is there with none left", () => {
    const { rows } = compareCart(
      cart([line("a", 1)]),
      cart([line("a", 1, 0), line("x", 1, 1, { replaces: "a" })]),
    );
    expect(only(rows)).toMatchObject({ to: { id: "x" }, kinds: ["replaced"] });
  });

  it("pairs lines that share an id in order, each with its own key", () => {
    const { rows } = compareCart(
      cart([line("a", 100, 1, { variant: "S" }), line("a", 100, 1, { variant: "M" })]),
      cart([line("a", 100, 1, { variant: "S" }), line("a", 150, 1, { variant: "M" })]),
    );
    expect(rows.map((r) => [r.from?.variant, r.to?.variant, ...r.kinds])).toEqual([
      ["S", "S"],
      ["M", "M", "up"],
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(2);
  });

  it("counts a line that is listed twice as the same object", () => {
    const twice = line("a", 100);
    expect(compareCart(cart([]), cart([twice, twice])).rows).toHaveLength(2);
    expect(compareCart(cart([twice]), cart([twice, twice])).changes.map(said)).toEqual([
      [["added"], true],
    ]);
  });

  it("tells a fee and a line with the same id apart", () => {
    const both = cart([line("a", 1)], { fees: [fee("a", 1)] });
    const { rows } = compareCart(both, both);
    expect(new Set(rows.map((r) => r.key)).size).toBe(2);
  });

  it("takes any text as an id", () => {
    const ids = ["__proto__", "constructor", "toString", "", " "];
    const { rows, now } = compareCart(
      cart(ids.map((id) => line(id, 100))),
      cart(ids.map((id) => line(id, 110))),
    );
    expect(rows.map((r) => [r.from?.id, r.to?.id, ...r.kinds])).toEqual(
      ids.map((id) => [id, id, "up"]),
    );
    expect(now).toBe(550);
  });

  it("leaves out a line nobody wanted any of", () => {
    expect(compareCart(cart([line("a", 1, 0)]), cart([line("b", 1, 0)])).rows).toEqual([]);
  });

  it("shows the host's totals, and compares them only with each other", () => {
    const a = [line("a", 100)];
    const b = [line("a", 150)];
    const totals = (before?: number, now?: number) =>
      compareCart(cart(a, { total: before }), cart(b, { total: now }));
    expect(totals(119, 179)).toMatchObject({ before: 119, now: 179, difference: 60 });
    expect(totals(undefined, 179)).toMatchObject({
      before: undefined,
      now: 179,
      difference: undefined,
    });
    expect(totals(119, undefined)).toMatchObject({
      before: undefined,
      now: 150,
      difference: undefined,
    });
  });

  it("refuses an amount that isn't a whole number, and says which", () => {
    const good = cart([line("a", 100)]);
    for (const bad of [
      cart([line("oats", 1.5)]),
      cart([line("oats", Number.NaN)]),
      cart([line("oats", 2 ** 53)]),
      cart([line("oats", 1, 0.5)]),
      cart([line("oats", 1, -1)]),
      cart([line("oats", Number.MAX_SAFE_INTEGER, 2)]),
      cart([line("oats", 1, 1, { rule: { step: 0 } })]),
      cart([], { fees: [fee("oats", 0.1)] }),
      cart([line("oats", "5" as unknown as number)]),
    ]) {
      expect(() => compareCart(good, bad)).toThrow(/oats/);
      expect(() => compareCart(good, bad)).toThrow(RangeError);
    }
    expect(() => compareCart(good, cart([], { total: 0.5 }))).toThrow(RangeError);
    expect(() => compareCart(good, cart([], { currency: "euros" }))).toThrow(RangeError);
  });

  it("refuses a sum too large to be exact", () => {
    const most = Number.MAX_SAFE_INTEGER;
    expect(compareCart(cart([]), cart([line("a", most)])).now).toBe(most);
    expect(() => compareCart(cart([]), cart([line("a", most), line("b", 1)]))).toThrow(RangeError);
  });

  it("goes through a thousand lines at once", () => {
    const many = (price: number) =>
      cart(Array.from({ length: 1000 }, (_, i) => line(`l${i}`, price + i)));
    const { changes, difference } = compareCart(many(100), many(101));
    expect(changes).toHaveLength(1000);
    expect(difference).toBe(1000);
  });
});
