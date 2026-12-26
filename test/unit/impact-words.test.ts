import { describe, expect, it } from "vitest";
import type { ImpactGroup } from "../../src/core/impact";
import {
  fill,
  headline,
  kindOf,
  defaultImpactLabels as labels,
  nameList,
  plural,
  safeHref,
  sentence,
  wording,
} from "../../src/impact/labels";

const group = (more: Partial<ImpactGroup> = {}): ImpactGroup => ({
  id: "g",
  label: { one: "{count} issue", other: "{count} issues" },
  effect: "deleted",
  ...more,
});
const words = { labels, locale: "en-US" };
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `${i}`, name: `P${i}` }));

describe("plurals", () => {
  it("follows the rules of the locale", () => {
    const forms = { one: "{count} plik", few: "{count} pliki", many: "{count} plików" };
    expect([1, 3, 5].map((n) => plural(forms, n, "pl"))).toEqual(["1 plik", "3 pliki", "5 plików"]);
    // French counts zero as one, and Arabic has six forms.
    expect(plural({ one: "a", other: "b" }, 0, "fr")).toBe("a");
    expect(plural({ zero: "z", one: "o", two: "t", other: "x" }, 2, "ar")).toBe("t");
  });

  it("falls back to other, then to nothing", () => {
    expect(plural({ other: "{count} files" }, 1, "en")).toBe("1 files");
    expect(plural({ one: "x" }, 2, "en")).toBe("");
    expect(plural("{count} files", 1234, "de")).toBe("1.234 files");
  });
});

describe("fill", () => {
  it("puts values in as they are, and leaves unknown names", () => {
    expect(fill("Delete {name}? {x}", { name: "$& {name}" })).toBe("Delete $& {name}? {x}");
    expect(fill("{constructor}", {})).toBe("{constructor}");
  });
});

describe("a group in words", () => {
  it("counts its items when it has no count and no more of them", () => {
    const items = [{ id: "1", label: "One" }];
    expect(wording(group({ count: 1200 }), "en-US")).toBe("1,200 issues");
    expect(wording(group({ items }), "en-US")).toBe("1 issue");
    expect(wording(group({ label: "Invoices" }), "en-US")).toBe("Invoices");
    expect(wording(group({ items, more: "x" }), "en-US")).toBe("issues");
  });

  it("never drops a number the label forgot", () => {
    expect(wording(group({ label: "Issues", count: 30 }), "en-US")).toBe("Issues (30)");
  });

  it("says what happens in a sentence", () => {
    const say = (more: Partial<ImpactGroup>) => sentence(group({ count: 3, ...more }), words);
    expect(say({})).toBe("3 issues will be deleted");
    expect(say({ effect: "changed" })).toBe("3 issues will change");
    expect(say({ effect: "loses-access" })).toBe("3 issues will lose access");
    expect(say({ effect: "kept" })).toBe("3 issues will stay");
    expect(say({ options: [{ id: "a", label: "A" }] })).toBe("What should happen to 3 issues?");
    expect(say({ blocking: { reason: "Payouts are running." } })).toBe(
      "3 issues: Payouts are running.",
    );
  });

  it("takes a plural sentence too", () => {
    const german = {
      locale: "de",
      labels: {
        ...labels,
        willBeDeleted: { one: "{group} wird gelöscht", other: "{group} werden gelöscht" },
      },
    };
    expect(sentence(group({ count: 1 }), german)).toBe("1 issue wird gelöscht");
    expect(sentence(group({ count: 2 }), german)).toBe("2 issues werden gelöscht");
  });

  it("assumes the worst of an effect it doesn't know", () => {
    expect(kindOf(group({ effect: "archived" as never }))).toBe("deleted");
    expect(kindOf(group({ effect: "constructor" as never }))).toBe("deleted");
    expect(kindOf(group({ options: [] }))).toBe("deleted");
    expect(kindOf(group({ effect: "kept", options: [{ id: "a", label: "A" }] }))).toBe("decide");
    expect(kindOf(group({ effect: "kept", blocking: { reason: "x" } }))).toBe("blocking");
  });
});

describe("the heading", () => {
  it("names one, and counts several", () => {
    expect(headline(people(1), words)).toBe("Delete P0?");
    expect(headline(people(3), words)).toBe("Delete 3 items?");
    const custom = { ...labels, titleMany: { other: "Delete {count} projects?" } };
    expect(headline(people(3), { ...words, labels: custom })).toBe("Delete 3 projects?");
  });

  it("lists up to four names, then counts the rest", () => {
    expect(nameList(people(2), words)).toBe("P0 and P1");
    expect(nameList(people(4), words)).toBe("P0, P1, P2, and P3");
    expect(nameList(people(5), words)).toBe("P0, P1, P2, and 2 more");
    expect(nameList(people(1203), words)).toBe("P0, P1, P2, and 1,200 more");
  });
});

describe("links from the host", () => {
  it("allows the usual schemes and relative ones, and nothing else", () => {
    for (const ok of ["https://a.b", "http://a.b", "/x", "x?y", "#z", "mailto:a@b.c", "tel:1"]) {
      expect(safeHref(ok), ok).toBe(ok);
    }
    for (const bad of [
      "javascript:alert(1)",
      "java\tscript:alert(1)",
      " JavaScript:alert(1)",
      "data:text/html,x",
      "blob:https://a.b/x",
      "https://",
      "",
      undefined,
    ]) {
      expect(safeHref(bad), bad).toBeUndefined();
    }
  });
});
