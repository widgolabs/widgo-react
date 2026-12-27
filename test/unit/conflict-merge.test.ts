// @vitest-environment node
// Hosts run this on a server too, so it is tested without a DOM.
import { describe, expect, it } from "vitest";
import { mergeRecords, same } from "../../src/core/conflict-merge";

type Any = Record<string, unknown>;
/** A record whose key `k` has this value, or no such key. */
const NONE = Symbol("missing");
const rec = (value: unknown): Any => (value === NONE ? {} : { k: value });
const merge = (base: unknown, mine: unknown, theirs: unknown) =>
  mergeRecords<Any>({ base: rec(base), mine: rec(mine), theirs: rec(theirs) });

describe("mergeRecords, one key", () => {
  // Every combination of missing, null and two values, with what must come of it.
  const _ = NONE;
  const table: [base: unknown, mine: unknown, theirs: unknown, merged: unknown, how: string][] = [
    [_, _, _, _, "none"],
    [_, _, null, null, "theirs"],
    [_, _, "a", "a", "theirs"],
    [_, null, _, null, "mine"],
    [_, null, null, null, "none"],
    [_, null, "a", "a", "clash"],
    [_, "a", _, "a", "mine"],
    [_, "a", null, null, "clash"],
    [_, "a", "a", "a", "none"],
    [_, "a", "b", "b", "clash"],
    [null, _, _, _, "none"],
    [null, _, null, _, "mine"],
    [null, _, "a", "a", "clash"],
    [null, null, _, _, "theirs"],
    [null, null, null, null, "none"],
    [null, null, "a", "a", "theirs"],
    [null, "a", _, _, "clash"],
    [null, "a", null, "a", "mine"],
    [null, "a", "a", "a", "none"],
    [null, "a", "b", "b", "clash"],
    ["a", _, _, _, "none"],
    ["a", _, null, null, "none"],
    ["a", _, "a", _, "mine"],
    ["a", _, "b", "b", "clash"],
    ["a", null, _, null, "none"],
    ["a", null, null, null, "none"],
    ["a", null, "a", null, "mine"],
    ["a", null, "b", "b", "clash"],
    ["a", "a", _, _, "theirs"],
    ["a", "a", null, null, "theirs"],
    ["a", "a", "a", "a", "none"],
    ["a", "a", "b", "b", "theirs"],
    ["a", "b", _, _, "clash"],
    ["a", "b", null, null, "clash"],
    ["a", "b", "a", "b", "mine"],
    ["a", "b", "b", "b", "none"],
    ["a", "b", "c", "c", "clash"],
  ];
  const show = (v: unknown) => (v === NONE ? "missing" : JSON.stringify(v));
  for (const [base, mine, theirs, merged, how] of table) {
    it(`base ${show(base)}, mine ${show(mine)}, theirs ${show(theirs)}: ${how}`, () => {
      const result = merge(base, mine, theirs);
      expect(result.merged).toEqual(rec(merged));
      expect("k" in result.merged).toBe(merged !== NONE);
      const undef = (v: unknown) => (v === NONE ? undefined : v);
      expect(result.clashes).toEqual(
        how === "clash"
          ? [{ key: "k", base: undef(base), mine: undef(mine), theirs: undef(theirs) }]
          : [],
      );
      expect(result.combined).toEqual(
        how === "mine" || how === "theirs" ? [{ key: "k", from: how }] : [],
      );
    });
  }

  // The same rules for every kind of value: two equal copies of each are never one reference.
  const kinds: [string, () => unknown, () => unknown, () => unknown][] = [
    ["arrays", () => [1, [2]], () => [1, [3]], () => [1]],
    ["dates", () => new Date(1), () => new Date(2), () => new Date(3)],
    ["NaN", () => Number.NaN, () => 1, () => 0],
    ["objects", () => ({ a: { b: 1 } }), () => ({ a: { b: 2 } }), () => ({ a: {} })],
    ["booleans", () => false, () => true, () => null],
    ["empty text", () => "", () => " ", () => null],
  ];
  for (const [name, a, b, c] of kinds) {
    it(`treats ${name} by content`, () => {
      expect(merge(a(), a(), a())).toMatchObject({ merged: { k: a() }, clashes: [], combined: [] });
      expect(merge(a(), b(), a())).toMatchObject({
        merged: { k: b() },
        clashes: [],
        combined: [{ key: "k", from: "mine" }],
      });
      expect(merge(a(), a(), b())).toMatchObject({
        merged: { k: b() },
        clashes: [],
        combined: [{ key: "k", from: "theirs" }],
      });
      expect(merge(a(), b(), b())).toMatchObject({ merged: { k: b() }, clashes: [], combined: [] });
      expect(merge(a(), b(), c())).toMatchObject({
        merged: { k: c() },
        clashes: [{ key: "k" }],
        combined: [],
      });
    });
  }
});

describe("mergeRecords, whole records", () => {
  it("takes both people's changes and asks only about the real clash", () => {
    const base = { name: "Ada", phone: "1", city: "Oslo", tags: ["a"] };
    const mine = { ...base, phone: "2", city: "Rome" };
    const theirs = { ...base, name: "Ada L", city: "Bern", extra: true };
    expect(mergeRecords({ base, mine, theirs })).toEqual({
      merged: { name: "Ada L", phone: "2", city: "Bern", tags: ["a"], extra: true },
      clashes: [{ key: "city", base: "Oslo", mine: "Rome", theirs: "Bern" }],
      combined: [
        { key: "name", from: "theirs" },
        { key: "phone", from: "mine" },
        { key: "extra", from: "theirs" },
      ],
    });
  });

  it("calls every difference a clash without a base", () => {
    const { merged, clashes, combined } = mergeRecords<Any>({
      mine: { a: 1, b: 2, d: 4, e: null },
      theirs: { a: 1, b: 3, c: 5 },
    });
    expect(clashes.map((c) => c.key)).toEqual(["b", "c", "d"]);
    expect(combined).toEqual([]);
    // Theirs is what is saved already, so saving this by mistake overwrites nobody. Nothing on
    // both sides ("e") is no difference worth a question.
    expect(merged).toEqual({ a: 1, b: 3, c: 5, e: null });
  });

  it("leaves its input alone", () => {
    const freeze = (o: Any) => Object.freeze(o);
    const base = freeze({ a: 1, list: Object.freeze([1]) });
    const mine = freeze({ a: 2, list: base.list });
    const theirs = freeze({ a: 1, list: Object.freeze([1, 2]) });
    expect(mergeRecords({ base, mine, theirs }).merged).toEqual({ a: 2, list: [1, 2] });
  });

  it("treats __proto__ and constructor as ordinary keys", () => {
    const evil = JSON.parse('{"__proto__":{"admin":true},"constructor":"x","toString":1}') as Any;
    const { merged, clashes, combined } = mergeRecords<Any>({ base: {}, mine: {}, theirs: evil });
    expect(clashes).toEqual([]);
    expect(combined.map((c) => c.key).sort()).toEqual(["__proto__", "constructor", "toString"]);
    expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
    expect(merged.admin).toBeUndefined();
    expect(Object.hasOwn(merged, "__proto__")).toBe(true);
    expect(({} as Any).admin).toBeUndefined();
  });

  it("doesn't mistake an inherited key for a value", () => {
    // Read without care, `base.constructor` is Object: a removal that never happened.
    const { merged, clashes } = mergeRecords<Any>({
      base: {},
      mine: { constructor: "mine" },
      theirs: { constructor: "theirs" },
    });
    expect(merged).toEqual({ constructor: "theirs" });
    expect(clashes).toEqual([
      { key: "constructor", base: undefined, mine: "mine", theirs: "theirs" },
    ]);
  });

  it("merges records without a prototype", () => {
    const bare = (o: Any): Any => Object.assign(Object.create(null), o);
    expect(
      mergeRecords({ base: bare({ a: 1 }), mine: bare({ a: 1 }), theirs: bare({ a: 2 }) }).merged,
    ).toEqual({ a: 2 });
  });
});

describe("same", () => {
  it("compares plain data by content", () => {
    expect(same({ a: [1, { b: null }] }, { a: [1, { b: null }] })).toBe(true);
    expect(same({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(same({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(same({ a: 1 }, { a: 1, b: null })).toBe(false);
    expect(same([], {})).toBe(false);
    expect(same([1, 2], [2, 1])).toBe(false);
    expect(same([undefined], [])).toBe(false);
    expect(same(0, -0)).toBe(true);
    expect(same("1", 1)).toBe(false);
    expect(same(null, undefined)).toBe(false);
    expect(same({}, null)).toBe(false);
  });

  it("compares dates by time, an invalid one with itself too", () => {
    expect(same(new Date(5), new Date(5))).toBe(true);
    expect(same(new Date(5), new Date(6))).toBe(false);
    expect(same(new Date(5), 5)).toBe(false);
    expect(same(new Date(5), {})).toBe(false);
    expect(same(new Date(Number.NaN), new Date("no"))).toBe(true);
  });

  it("goes by identity for anything it can't look into, so it asks rather than loses", () => {
    class Money {
      constructor(readonly cents: number) {}
    }
    const five = new Money(5);
    expect(same(five, five)).toBe(true);
    expect(same(five, new Money(5))).toBe(false);
    expect(same(new Map([[1, 1]]), new Map([[1, 2]]))).toBe(false);
    expect(same(new Set([1]), new Set([2]))).toBe(false);
  });

  it("is safe on cyclic input", () => {
    const ring = (label: string) => {
      const a: Any = { label };
      const b: Any = { back: a };
      a.next = b;
      return a;
    };
    expect(same(ring("x"), ring("x"))).toBe(true);
    expect(same(ring("x"), ring("y"))).toBe(false);
    // One goes round after one step, the other after two, yet every path reads the same.
    const one: Any = {};
    one.next = one;
    const two: Any = { next: {} };
    (two.next as Any).next = two;
    expect(same(one, two)).toBe(true);
    const { clashes } = mergeRecords<Any>({ base: ring("x"), mine: ring("x"), theirs: ring("x") });
    expect(clashes).toEqual([]);
  });

  it("doesn't run out of stack on very deep input", () => {
    const deep = () => {
      let o: Any = {};
      for (let i = 0; i < 50_000; i++) o = { o };
      return o;
    };
    expect(same(deep(), deep())).toBe(true);
  });
});
