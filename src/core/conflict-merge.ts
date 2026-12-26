/** A key both people changed to something different; `base` is undefined when it wasn't given. */
export type Clash<T extends object = Record<string, unknown>> = {
  key: keyof T & string;
  base: unknown;
  mine: unknown;
  theirs: unknown;
};

/** A key only one of them changed, taken without asking. */
export type Combined<T extends object = Record<string, unknown>> = {
  key: keyof T & string;
  from: "mine" | "theirs";
};

export type MergeInput<T extends object> = {
  /** The record as it was when editing began. Without it every difference is a clash. */
  base?: T | null;
  /** The whole record as this person wants it: a key that is missing here counts as removed. */
  mine: T;
  /** The record as it is saved now. */
  theirs: T;
};

export type Merge<T extends object = Record<string, unknown>> = {
  /** Holds theirs for a clash, which is saved already: storing it as it is overwrites nobody. */
  merged: T;
  clashes: Clash<T>[];
  combined: Combined<T>[];
};

type Bag = Record<string, unknown>;

// `record.constructor` would find Object's own, and see a change nobody made.
const own = (record: object, key: string): unknown =>
  Object.hasOwn(record, key) ? (record as Bag)[key] : undefined;

const isObject = (v: unknown): v is object => typeof v === "object" && v !== null;

/** An object literal, from any window: nothing but Object.prototype above it, if that. */
function isPlain(v: object): boolean {
  const proto = Object.getPrototypeOf(v);
  return !proto || !Object.getPrototypeOf(proto);
}

/**
 * Deep equality for plain data. Anything it can't look into, like a Map or a class instance, is
 * only equal to itself: that asks a question too many rather than losing a change.
 */
export function same(a: unknown, b: unknown): boolean {
  // A list to work through instead of recursion, and the pairs seen so far: neither a deep
  // record nor one that contains itself can run away.
  const todo: [unknown, unknown][] = [[a, b]];
  const seen = new Map<object, Set<object>>();
  for (const [x, y] of todo) {
    if (x === y || Object.is(x, y)) continue;
    if (!isObject(x) || !isObject(y)) return false;
    const met = seen.get(x) ?? new Set();
    if (met.has(y)) continue;
    seen.set(x, met.add(y));
    if (x instanceof Date && y instanceof Date) {
      if (Object.is(+x, +y)) continue;
      return false;
    }
    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) return false;
    } else if (!isPlain(x) || !isPlain(y)) return false;
    for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
      todo.push([own(x, key), own(y, key)]);
    }
  }
  return true;
}

/** Puts two edits of one record together, key by key. Pure, so it runs on a server too. */
export function mergeRecords<T extends object>({ base, mine, theirs }: MergeInput<T>): Merge<T> {
  const merged: [string, unknown][] = [];
  const clashes: Clash<T>[] = [];
  const combined: Combined<T>[] = [];
  const keys = [theirs, mine, base ?? {}].flatMap((r) => Object.keys(r));
  for (const key of new Set(keys) as Set<keyof T & string>) {
    const was = base ? own(base, key) : undefined;
    const m = own(mine, key);
    const t = own(theirs, key);
    let value = t;
    if (!same(m, t)) {
      if (base && same(was, m)) combined.push({ key, from: "theirs" });
      else if (base && same(was, t)) {
        combined.push({ key, from: "mine" });
        value = m;
      }
      // One emptied it, the other removed it: both mean there is nothing here.
      else if ((m ?? t ?? null) === null) value = null;
      else clashes.push({ key, base: was, mine: m, theirs: t });
    }
    if (value !== undefined) merged.push([key, value]);
  }
  // Defines each key rather than assigning it, so "__proto__" is a key like any other.
  return { merged: Object.fromEntries(merged) as T, clashes, combined };
}
