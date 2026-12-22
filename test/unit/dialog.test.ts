import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterTransition, closeDialog, matches, showDialog } from "../../src/react/shared/dialog";

const style = (duration: string) =>
  vi.spyOn(window, "getComputedStyle").mockReturnValue({
    transitionDuration: duration,
  } as CSSStyleDeclaration);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("afterTransition", () => {
  it("finishes once on the element's own transitionend", () => {
    style("0.2s");
    const el = document.createElement("div");
    const child = document.createElement("span");
    el.append(child);
    const done = vi.fn();
    afterTransition(el, done);
    child.dispatchEvent(new Event("transitionend", { bubbles: true }));
    expect(done).not.toHaveBeenCalled();
    el.dispatchEvent(new Event("transitionend"));
    vi.advanceTimersByTime(500);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("falls back to a timer, finishes at once with no transition, and can be cancelled", () => {
    style("0.2s");
    const el = document.createElement("div");
    const late = vi.fn();
    afterTransition(el, late);
    vi.advanceTimersByTime(400);
    expect(late).toHaveBeenCalledTimes(1);

    const cancelled = vi.fn();
    afterTransition(el, cancelled)();
    vi.advanceTimersByTime(400);
    el.dispatchEvent(new Event("transitionend"));
    expect(cancelled).not.toHaveBeenCalled();

    style("0s, 0s");
    const now = vi.fn();
    afterTransition(el, now);
    expect(now).toHaveBeenCalledTimes(1);
  });
});

describe("dialog helpers", () => {
  it("fall back to the open attribute without dialog methods", () => {
    const el = document.createElement("div") as unknown as HTMLDialogElement;
    showDialog(el, true);
    expect(el.hasAttribute("open")).toBe(true);
    closeDialog(el);
    expect(el.hasAttribute("open")).toBe(false);
  });

  it("reads media queries safely", () => {
    const original = window.matchMedia;
    // @ts-expect-error: removed to model an environment without matchMedia
    window.matchMedia = undefined;
    expect(matches("(min-width: 1px)")).toBe(false);
    window.matchMedia = original;
  });
});
