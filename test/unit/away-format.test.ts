import { describe, expect, it } from "vitest";
import { ago, duration, fill, plural } from "../../src/away/format";

const MIN = 6e4;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("duration", () => {
  it("rounds to the largest unit that fits", () => {
    expect(duration(5 * MIN, "en")).toBe("5 minutes");
    expect(duration(HOUR, "en")).toBe("1 hour");
    expect(duration(14.4 * HOUR, "en")).toBe("14 hours");
    expect(duration(3 * DAY, "en")).toBe("3 days");
    expect(duration(9 * DAY, "en")).toBe("1 week");
    expect(duration(70 * DAY, "en")).toBe("2 months");
    expect(duration(800 * DAY, "en")).toBe("2 years");
  });

  it("never says zero, and leaves the grammar to the locale", () => {
    expect(duration(2000, "en")).toBe("1 minute");
    expect(duration(3 * DAY, "de")).toBe("3 Tage");
    expect(duration(3 * DAY, "ru")).toBe("3 дня");
    expect(duration(5 * DAY, "ru")).toBe("5 дней");
  });
});

describe("ago", () => {
  it("is numeric and never in the future", () => {
    expect(ago(1000, 1000 + 12 * MIN, "de")).toMatch(/vor 12/);
    expect(ago(1000, 1000 + 30 * HOUR, "en")).toMatch(/1.*ago/);
    expect(ago(1000, 1000 + 30 * HOUR, "en")).not.toMatch(/yesterday/);
    // The clock was set back since.
    expect(ago(HOUR, 0, "en")).toMatch(/1.*ago/);
  });
});

describe("plural", () => {
  it("picks the form for the locale", () => {
    const forms = { one: "заказ", few: "заказа", many: "заказов", other: "заказа" };
    expect([1, 3, 5, 21].map((n) => plural(forms, n, "ru"))).toEqual([
      "заказ",
      "заказа",
      "заказов",
      "заказ",
    ]);
  });

  it("falls back to other, and takes a plain string as it is", () => {
    expect(plural({ other: "Bestellungen" }, 1, "de")).toBe("Bestellungen");
    expect(plural({ one: "order" }, 2, "en")).toBe("");
    expect(plural("{n} more", 1, "en")).toBe("{n} more");
  });
});

describe("fill", () => {
  it("replaces known names only", () => {
    expect(fill("{n} von {total}", { n: "3" })).toBe("3 von {total}");
  });
});
