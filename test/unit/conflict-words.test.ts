import { describe, expect, it } from "vitest";
import { markWords } from "../../src/conflict/words";

/** Marked words in brackets, so a test reads like the screen. */
const read = (a: string, b: string) =>
  markWords(a, b)?.map((side) => side.map((s, i) => (i % 2 ? `[${s}]` : s)).join(""));

describe("markWords", () => {
  it("marks the words only one side has", () => {
    expect(read("Call before noon please", "Call after noon please")).toEqual([
      "Call [before] noon please",
      "Call [after] noon please",
    ]);
  });

  it("marks what was added at the start, in the middle and at the end", () => {
    expect(read("two four", "one two three four five")).toEqual([
      "two four",
      "[one] two [three] four [five]",
    ]);
  });

  it("finds shared words between changes", () => {
    expect(read("a X c Y e", "b X d Y f")).toEqual(["[a] X [c] Y [e]", "[b] X [d] Y [f]"]);
  });

  it("marks neighbouring words as one run, spaces between them included", () => {
    expect(read("we ship on Monday", "we ship late next week")).toEqual([
      "we ship [on Monday]",
      "we ship [late next week]",
    ]);
  });

  it("keeps every character, line breaks included", () => {
    const a = "  First line\n\nsecond  line here ";
    const b = "  First row\n\nsecond line there ";
    const [x, y] = markWords(a, b) as [string[], string[]];
    expect(x.join("")).toBe(a);
    expect(y.join("")).toBe(b);
  });

  it("marks nothing when no word is shared: they are simply two values", () => {
    expect(markWords("Ada", "Grace")).toBeNull();
    expect(markWords("", "Grace")).toBeNull();
  });

  it("marks nothing when only the spacing differs", () => {
    expect(read("a b", "a  b")).toEqual(["a b", "a  b"]);
  });

  it("isn't misled by words that are names of object members", () => {
    expect(read("constructor a", "__proto__ a")).toEqual(["[constructor] a", "[__proto__] a"]);
  });

  it("doesn't look at texts over 20,000 characters together", () => {
    const long = "word ".repeat(2000);
    expect(markWords(long, `${long}more`)).toBeNull();
    expect(markWords(long.slice(5), `${long.slice(5)}m`)?.[1].at(-1)).toBe("m");
  });

  it("marks the whole middle rather than compare more than 40,000 pairs of words", () => {
    const words = (n: number, tag: string) =>
      Array.from({ length: n }, (_, i) => `${tag}${i}`).join(" ");
    // 201 by 201 words with one shared in the middle, then 199 by 199.
    const big = (n: number) =>
      read(
        `start ${words(n / 2, "a")} mid ${words(n / 2, "b")} end`,
        `start ${words(n / 2, "c")} mid ${words(n / 2, "d")} end`,
      )?.[0];
    expect(big(200)).toMatch(/^start \[a0 .* mid .* b99\] end$/);
    expect(big(198)).toMatch(/^start \[a0 .*\] mid \[b0 .* b98\] end$/);
  });
});
