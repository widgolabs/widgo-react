import { describe, expect, it } from "vitest";
import { defaultFeedbackLabels as l, pointNames } from "../../src/feedback/labels";

const names = (...args: Parameters<typeof pointNames>) => pointNames(...args).map((p) => p.name);
const values = (...args: Parameters<typeof pointNames>) => pointNames(...args).map((p) => p.value);

describe("pointNames", () => {
  it("names thumbs 0 and 1", () => {
    expect(pointNames("thumbs", 5, l)).toEqual([
      { value: 0, name: "Bad" },
      { value: 1, name: "Good" },
    ]);
  });

  it("names five or three faces from the labels", () => {
    expect(names("faces", 5, l)).toEqual(["Very bad", "Bad", "Okay", "Good", "Very good"]);
    expect(values("faces", 3, l)).toEqual([1, 2, 3]);
    expect(names("faces", 3, l)).toEqual(["Bad", "Okay", "Good"]);
  });

  it("names five stars", () => {
    expect(names("stars", 7, l)).toEqual(["1 of 5", "2 of 5", "3 of 5", "4 of 5", "5 of 5"]);
  });

  it("names numbers and nps with the end labels on the extremes", () => {
    expect(names("numbers", 5, l)).toEqual(["1, Poor", "2", "3", "4", "5, Excellent"]);
    expect(values("numbers", 7, l)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(values("nps", 5, l)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(names("nps", 5, l)[0]).toBe("0, Poor");
    expect(names("nps", 5, l)[10]).toBe("10, Excellent");
  });

  it("falls back to 5 points outside the allowed set, and none has no points", () => {
    expect(values("faces", 4, l)).toHaveLength(5);
    expect(values("numbers", 3, l)).toHaveLength(5);
    expect(values("numbers", 10, l)).toHaveLength(5);
    expect(pointNames("none", 5, l)).toEqual([]);
  });
});
