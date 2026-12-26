/** What a quantity has to keep to, as the shop has it now. */
export type CartRule = { min?: number; max?: number; step?: number };

export type CartLine = {
  id: string;
  name: string;
  image?: string;
  href?: string;
  quantity: number;
  /** For one, in the currency's minor units: 1240 is €12.40, ¥1,240 or KWD 1.240. */
  price: number;
  /** A size, a colour, a weight. */
  variant?: string;
  /** Only read from the cart as it is now. */
  rule?: CartRule;
  /** Only read from the cart as it is now: the id of the line this was put in for. */
  replaces?: string;
};

/** A line of the whole order, like delivery; below zero for a discount. */
export type CartFee = { id: string; name: string; amount: number };

export type Cart = {
  /** ISO 4217. A cart has one, as amounts in two can't be added up. */
  currency: string;
  lines: readonly CartLine[];
  fees?: readonly CartFee[];
  /** The total as the shop has it, with tax and discounts. Without it, the sum. */
  total?: number;
};

export type CartKind =
  "up" | "down" | "currency" | "fewer" | "rule" | "gone" | "replaced" | "added";

/** One line of the order, before and now. */
export type CartRow = {
  /** Lines may share an id; every row has its own key. */
  key: string;
  fee: boolean;
  /** As it was saved; missing on a line the shop added. */
  from?: CartLine;
  /** As it can be had, with the quantity proposed; missing once it is sold out. */
  to?: CartLine;
  /** Everything that changed, or nothing. */
  kinds: readonly CartKind[];
  asks: boolean;
};

export type CartComparison = {
  /** The whole order, in its order. */
  rows: readonly CartRow[];
  /** The rows with a difference. */
  changes: readonly CartRow[];
  /** The old total; missing when only one of the two carts has a total of the host's. */
  before?: number;
  now: number;
  /** Missing between two currencies, too. */
  difference?: number;
};

export type CartPair = Pick<CartRow, "key" | "from" | "to"> & { fee?: boolean; replaced?: boolean };

// ISO 4217, for every currency that doesn't count two digits. Not left to Intl: some engines
// have its display digits instead, which are 0 for a forint that is paid in hundredths.
const DIGITS: Record<string, string> = {
  0: "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF",
  3: "BHD IQD JOD KWD LYD OMR TND",
  4: "CLF UYW",
};
const formats = new Map<string, [Intl.NumberFormat, number]>();

/** An amount in minor units as people read it. */
export function formatMoney(amount: number, currency: string, locale?: string): string {
  const key = `${currency} ${locale}`;
  let format = formats.get(key);
  if (!format) {
    const digits = +(
      Object.keys(DIGITS).find((d) => DIGITS[d]?.includes(currency.toUpperCase())) ?? 2
    );
    format = [
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }),
      digits,
    ];
    formats.set(key, format);
  }
  const [intl, digits] = format;
  // Placed as text, as a division would round a large amount.
  const text = `${Math.abs(amount)}`.padStart(digits + 1, "0");
  const at = text.length - digits;
  return intl.format(
    `${amount < 0 ? "-" : ""}${text.slice(0, at)}.${text.slice(at)}0` as unknown as number,
  );
}

/** The amount if it is exact; rounding it would hide a mistake in money. */
export function whole(amount: number, what: string, least: number = -Infinity): number {
  if (Number.isSafeInteger(amount) && amount >= least) return amount;
  throw new RangeError(`${what}: ${amount} is not a whole number of minor units or pieces`);
}

export function checkLine({ id, price, quantity, rule = {} }: CartLine): void {
  whole(price, id);
  whole(quantity, id, 0);
  whole(price * quantity, id);
  for (const n of [rule.min, rule.max, rule.step]) if (n !== undefined) whole(n, id, 1);
}

export function checkCart({ currency, lines, fees = [], total = 0 }: Cart): void {
  formatMoney(0, currency);
  lines.forEach(checkLine);
  for (const fee of fees) whole(fee.amount, fee.id);
  whole(total, "total");
}

export const sum = (lines: readonly CartLine[]): number =>
  lines.reduce((all, l) => whole(all + l.price * l.quantity, "total"), 0);

export const feeLines = (fees: readonly CartFee[] = []): CartLine[] =>
  fees.map(({ id, name, amount }) => ({ id, name, price: amount, quantity: 1 }));

export const foreign = (a: Cart, b: Cart): boolean =>
  a.currency.toUpperCase() !== b.currency.toUpperCase();

/** The most of `quantity` the rule allows, or the least it asks for. */
function allowed(quantity: number, { min, max = Infinity, step = 1 }: CartRule = {}): number {
  const least = min ?? step;
  if (!quantity || least > max) return 0;
  const most = Math.max(least, Math.min(quantity, max));
  return most - ((most - least) % step);
}

/** Tells what changed between the two sides of a pair. */
export function judge(pair: CartPair, moved: boolean, tolerance = 0): CartRow {
  const { key, fee = false, from, to: line, replaced } = pair;
  const kinds: CartKind[] = [];
  const quantity = line ? allowed(line.quantity, line.rule) : 0;
  if (!line || !quantity) return { key, fee, from, to: undefined, kinds: ["gone"], asks: true };
  const to = quantity === line.quantity ? line : { ...line, quantity };
  const rise = to.price - (from?.price ?? 0);
  if (from || fee) {
    if (replaced) kinds.push("replaced");
    if (from && moved) kinds.push("currency");
    else if (rise) kinds.push(rise > 0 ? "up" : "down");
    const wanted = from?.quantity ?? 1;
    if (quantity !== wanted) {
      const ruled = quantity > wanted || quantity === allowed(wanted, to.rule);
      kinds.push(ruled ? "rule" : "fewer");
    }
  } else kinds.push("added");
  const asks = kinds.some((kind) =>
    kind === "up"
      ? // Written this way round, a tolerance that isn't a number asks.
        !(rise * quantity <= tolerance)
      : kind === "added"
        ? to.price > 0
        : kind !== "down",
  );
  return { key, fee, from, to, kinds, asks };
}

/** Hands out lines by id, first come first served. */
export function shelve(
  lines: readonly CartLine[],
  idOf: (line: CartLine) => string | undefined = (l) => l.id,
): { take(id: string): CartLine | undefined; rest(): CartLine[] } {
  const byId = new Map<string | undefined, CartLine[]>();
  for (const line of lines) {
    const id = idOf(line);
    const same = byId.get(id);
    if (same) same.push(line);
    else byId.set(id, [line]);
  }
  return {
    take: (id) => byId.get(id)?.shift(),
    rest: () => [...byId.values()].flat(),
  };
}

/** A key for each id, different every time, also when ids repeat. */
export function keys(used: Iterable<string> = []): (id: string, group?: string) => string {
  const taken = new Set(used);
  return (id, group = "") => {
    let n = 0;
    while (taken.has(`${group}${n}:${id}`)) n++;
    const key = `${group}${n}:${id}`;
    taken.add(key);
    return key;
  };
}

/** The fees of both carts by id. One that is gone costs nothing now. */
export function pairFees(before: Cart, now: Cart): CartPair[] {
  const key = keys();
  const stock = shelve(feeLines(now.fees));
  const fee = true;
  return [
    ...feeLines(before.fees).map((from) => ({
      key: key(from.id, "fee"),
      fee,
      from,
      to: stock.take(from.id) ?? { ...from, price: 0 },
    })),
    ...stock.rest().map((to) => ({ key: key(to.id, "fee"), fee, to })),
  ];
}

/**
 * What is needed of `now` to find each of the `wanted` in it, or what the shop put in its place.
 * One put in for a line nobody has any more is a line like any other.
 */
export function stockOf(
  now: Cart,
  wanted: readonly CartLine[],
): {
  take(id: string): { to?: CartLine; replaced?: boolean };
  rest(): CartLine[];
} {
  const ids = new Set(wanted.map((l) => l.id));
  const isSub = (l: CartLine) => l.replaces !== undefined && ids.has(l.replaces);
  const own = shelve(now.lines.filter((l) => !isSub(l)));
  const subs = shelve(now.lines.filter(isSub), (l) => l.replaces);
  return {
    take(id) {
      const to = own.take(id);
      const sub = to?.quantity ? undefined : subs.take(id);
      return sub ? { to: sub, replaced: true } : { to };
    },
    rest() {
      const at = new Map(now.lines.map((l, i) => [l, i]));
      return [...own.rest(), ...subs.rest()]
        .filter((l) => l.quantity > 0)
        .sort((a, b) => Number(at.get(a)) - Number(at.get(b)));
    },
  };
}

/** Compares a saved cart with the same cart now. Pure, so it runs on a server too. */
export function compareCart(
  before: Cart,
  now: Cart,
  { tolerance }: { tolerance?: number } = {},
): CartComparison {
  checkCart(before);
  checkCart(now);
  const stock = stockOf(now, before.lines);
  const key = keys();
  const pairs: CartPair[] = [
    ...before.lines
      .filter((l) => l.quantity > 0)
      .map((from) => ({ key: key(from.id), from, ...stock.take(from.id) })),
    ...stock.rest().map((to) => ({ key: key(to.id, "new"), to })),
    ...pairFees(before, now),
  ];
  const moved = foreign(before, now);
  const rows = pairs.map((p) => judge(p, moved, tolerance));
  const total = now.total ?? sum(rows.flatMap((r) => r.to ?? []));
  const old =
    (before.total === undefined) === (now.total === undefined)
      ? (before.total ?? sum([...before.lines, ...feeLines(before.fees)]))
      : undefined;
  return {
    rows,
    changes: rows.filter((r) => r.kinds.length > 0),
    before: old,
    now: total,
    difference: old === undefined || moved ? undefined : total - old,
  };
}
