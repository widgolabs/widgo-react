import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImpactGroup, ImpactMore, ImpactPlacement, ImpactVariant } from "../../src/impact";
import {
  groups,
  invoices,
  issues,
  links,
  movable,
  part,
  parts,
  people,
  press,
  setUpImpact,
  show,
  slow,
  stuck,
  tearDownImpact,
  text,
} from "../helpers/impact";

beforeEach(setUpImpact);
afterEach(tearDownImpact);

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const confirm = () => part("confirm");
const hint = () => text(part("hint"));
const off = () => confirm().getAttribute("aria-disabled") === "true";
const names = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => ({ id: `n${from + i}`, label: `Name ${from + i}` }));

describe("every variant in both places", () => {
  for (const variant of ["summary", "checks", "tree"] as ImpactVariant[]) {
    for (const placement of ["dialog", "inline"] as ImpactPlacement[]) {
      it(`shows every group and is confirmed: ${variant}, ${placement}`, async () => {
        const onConfirm = vi.fn();
        await show({ variant, placement, groups: [...groups, { ...movable, id: "m" }], onConfirm });
        for (const word of ["2 issues", "4 people", "1 link", "Invoices"]) {
          expect(text(part("body")), word).toContain(word);
        }
        for (const box of screen.queryAllByRole("checkbox")) fireEvent.click(box);
        const select = screen.getByRole("combobox") as HTMLSelectElement;
        fireEvent.change(select, { target: { value: select.options[1]?.value } });
        await press(confirm());
        expect(onConfirm).toHaveBeenCalledExactlyOnceWith({
          choices: { m: { option: "delete" } },
          groups: [...groups, { ...movable, id: "m" }],
          known: true,
        });
      });
    }
  }
});

describe("summary", () => {
  it("puts the groups under what happens to them", async () => {
    await show({ groups: [...groups, { ...movable, id: "m" }, stuck] });
    const sections = parts("section").map((s) => [
      s.dataset.widgoImSection,
      text(s.querySelector("h3")),
      [...s.querySelectorAll("[data-widgo-im-label]")].map(text).join(),
    ]);
    expect(sections).toEqual([
      ["blocking", "To sort out first", "Payouts"],
      ["decide", "You decide", "2 issues"],
      ["deleted", "Deleted", "2 issues"],
      ["changed", "Changed", "1 link"],
      ["loses-access", "Lose access", "4 people"],
      ["kept", "Kept", "Invoices"],
    ]);
    expect(text(part("note"))).toBe("They will lead to an empty page.");
    for (const section of parts("section")) {
      expect(within(section).getByRole("list")).toBeTruthy();
      expect(section.getAttribute("aria-labelledby")).toBe(section.querySelector("h3")?.id);
    }
  });

  it("opens a count to its names, with their links and what hangs under them", async () => {
    await show();
    const toggle = button("2 issues");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Dark theme")).toBeNull();
    // Nothing to open where there are no names.
    expect(screen.queryByRole("button", { name: "4 people" })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Fix the login" }).getAttribute("href")).toBe(
      "/issues/1",
    );
    expect(text(part("detail"))).toBe("AP-1");
    fireEvent.click(button("Dark theme"));
    expect(screen.getByText("Pick the greys")).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.queryByText("Dark theme")).toBeNull();
  });

  it("drops a link the policy doesn't allow and keeps its words", async () => {
    const items = [{ id: "x", label: "Trap", href: "javascript:alert(1)" }];
    await show({ groups: [{ ...issues, items }] });
    fireEvent.click(button("2 issues"));
    expect(screen.getByText("Trap").closest("a")).toBeNull();
  });

  it("folds an item that is a link with a button of its own", async () => {
    const items = [{ id: "x", label: "Epic", href: "/x", children: [{ id: "y", label: "Part" }] }];
    await show({ groups: [{ ...issues, items }] });
    fireEvent.click(button("2 issues"));
    expect(screen.getByRole("link", { name: "Epic" })).toBeTruthy();
    fireEvent.click(button("Epic"));
    expect(screen.getByText("Part")).toBeTruthy();
  });
});

describe("checks", () => {
  it("waits for every line, except for what is kept", async () => {
    const onConfirm = vi.fn();
    await show({ variant: "checks", onConfirm });
    expect(hint()).toBe("3 left to go through");
    expect(text(part("list"))).toContain("Invoices will stay");
    expect(screen.queryByRole("checkbox", { name: /Invoices/ })).toBeNull();
    await press(confirm());
    expect(onConfirm).not.toHaveBeenCalled();
    const first = screen.getByRole("checkbox", { name: "2 issues will be deleted" });
    expect(document.activeElement).toBe(first);
    fireEvent.click(first);
    fireEvent.click(screen.getByRole("checkbox", { name: "4 people will lose access" }));
    expect(hint()).toBe("1 left to go through");
    await press(confirm());
    const last = screen.getByRole("checkbox", { name: /^1 link will change/ });
    expect(document.activeElement).toBe(last);
    fireEvent.click(last);
    expect(hint()).toBe("");
    fireEvent.click(first);
    expect(off()).toBe(true);
    fireEvent.click(first);
    await press(confirm());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("reads the count again each time it is asked", async () => {
    await show({ variant: "checks" });
    const before = part("hint").firstElementChild;
    await press(confirm());
    expect(part("hint").firstElementChild).not.toBe(before);
    expect(part("hint").getAttribute("role")).toBe("status");
  });

  it("puts what is kept last, and shows names beside the sentence", async () => {
    await show({ variant: "checks", groups: [invoices, issues, stuck] });
    expect(parts("row").map((r) => text(r.querySelector("[data-widgo-im-label]")))).toEqual([
      "Payouts",
      "2 issues will be deleted",
      "Invoices will stay",
    ]);
    fireEvent.click(button("Show 2 issues"));
    expect(screen.getByText("Dark theme")).toBeTruthy();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  });
});

describe("tree", () => {
  it("hangs what is deleted under the target, and lists the rest", async () => {
    await show({ variant: "tree" });
    const outline = part("outline");
    expect(text(part("root"))).toBe("Apollo");
    const depth = (el: Element) => {
      let n = 0;
      for (let p = el.closest("ul"); p; p = p.parentElement?.closest("ul") ?? null) n++;
      return n;
    };
    expect(depth(part("root"))).toBe(1);
    expect(depth(button("2 issues"))).toBe(2);
    // A short group starts open.
    expect(depth(screen.getByText("Fix the login"))).toBe(3);
    fireEvent.click(button("Dark theme"));
    expect(depth(screen.getByText("Pick the greys"))).toBe(4);
    expect(within(outline).queryByText("4 people")).toBeNull();
    expect(parts("section").map((s) => s.dataset.widgoImSection)).toEqual([
      "deleted",
      "changed",
      "loses-access",
      "kept",
    ]);
  });

  it("names all of several targets at its root, and starts long groups closed", async () => {
    await show({
      variant: "tree",
      target: [
        { id: "a", name: "Apollo" },
        { id: "b", name: "Borealis" },
      ],
      groups: [{ ...issues, count: 11, items: names(11) }],
    });
    expect(text(part("root"))).toBe("Apollo and Borealis");
    expect(button("11 issues").getAttribute("aria-expanded")).toBe("false");
  });

  it("has no outline when nothing under it is deleted", async () => {
    await show({ variant: "tree", groups: [people] });
    expect(part("outline")).toBeNull();
  });
});

describe("a way out", () => {
  // Not selectedOptions, which happy-dom answers from the first time it was asked.
  const chosen = (select: HTMLSelectElement) => select.options[select.selectedIndex];

  it("offers the host's options and targets in a select, with nothing chosen", async () => {
    await show({ groups: [movable, people] });
    const select = screen.getByRole("combobox", {
      name: "What should happen to 2 issues?",
    }) as HTMLSelectElement;
    expect(chosen(select)?.text).toBe("Choose…");
    expect(chosen(select)?.disabled).toBe(true);
    expect(text(part("choice").querySelector("span"))).toBeUndefined();
    expect([...select.options].map((o) => o.text)).toEqual([
      "Choose…",
      "Delete them",
      "Borealis",
      "Cassini",
    ]);
    expect(select.querySelector("optgroup")?.label).toBe("Move to…");
    expect(hint()).toBe("1 left to go through");
    await press(confirm());
    expect(document.activeElement).toBe(select);
    fireEvent.change(select, { target: { value: select.options[3]?.value } });
    expect(chosen(select)?.text).toBe("Cassini");
    // A closed select shows the target alone, so what happens there stands beside it.
    expect(text(part("choice").querySelector("span"))).toBe("Move to…");
    expect(off()).toBe(false);
    fireEvent.change(select, { target: { value: select.options[1]?.value } });
    expect(chosen(select)?.text).toBe("Delete them");
    expect(part("choice").querySelector("span")).toBeNull();
  });

  it("asks again when the group has changed", async () => {
    const { again } = await show({ groups: [movable] });
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: select.options[1]?.value } });
    expect(chosen(select)?.text).toBe("Delete them");
    await again({ groups: [{ ...movable, count: 45 }] });
    expect(chosen(screen.getByRole("combobox") as HTMLSelectElement)?.text).toBe("Choose…");
    expect(off()).toBe(true);
  });
});

describe("long groups", () => {
  it("shows 10,000 ready names a hundred at a time, and goes to the first new one", async () => {
    await show({ groups: [{ ...issues, count: undefined, items: names(10_000) }] });
    fireEvent.click(button("10,000 issues"));
    expect(parts("item")).toHaveLength(100);
    expect(text(part("tail"))).toBe("100 of 10,000 Show more");
    const more = button("Show more");
    more.focus();
    await press(more);
    expect(parts("item")).toHaveLength(200);
    expect(text(document.activeElement)).toBe("Name 100");
    expect(text(part("tail"))).toBe("200 of 10,000 Show more");
  });

  it("loads names when a group is opened, and more on request", async () => {
    const { fn, done, fail } = slow<ImpactMore>();
    const group: ImpactGroup = { ...issues, count: 250, items: undefined, more: 0 };
    await show({ groups: [group], loadMore: fn as never });
    expect(fn).not.toHaveBeenCalled();
    await press(button("250 issues"));
    expect(text(part("tail"))).toBe("Loading");
    await press(button("Loading"));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0]?.slice(0, 2)).toEqual([group, 0]);
    await done({ items: names(100), more: 100 });
    expect(text(part("tail"))).toBe("100 of 250 Show more");

    await press(button("Show more"));
    await fail();
    expect(text(part("tail"))).toBe("These didn't load. Try again");
    expect(parts("item")).toHaveLength(100);
    const retry = button("Try again");
    retry.focus();
    await press(retry);
    await done({ items: names(150, 100) });
    expect(parts("item")).toHaveLength(200);
    expect(text(document.activeElement)).toBe("Name 100");
    await press(button("Show more"));
    expect(parts("item")).toHaveLength(250);
    expect(part("tail").textContent).toBe("");

    // Folded and opened again, they are still there.
    await press(button("250 issues"));
    await press(button("250 issues"));
    expect(fn).toHaveBeenCalledTimes(3);
    expect(parts("item")).toHaveLength(100);
  });

  it("doesn't take the focus from somebody who has moved on", async () => {
    const { fn, done } = slow<ImpactMore>();
    await show({ groups: [{ ...issues, count: 9, more: "x" }], loadMore: fn as never });
    await press(button("9 issues"));
    await press(button("Show more"));
    part("cancel").focus();
    await done({ items: names(7) });
    expect(document.activeElement).toBe(part("cancel"));
  });

  it("says how many there are when there is no way to load them", async () => {
    await show({ groups: [{ ...issues, count: 30 }] });
    fireEvent.click(button("30 issues"));
    expect(text(part("tail"))).toBe("2 of 30");
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
});

describe("typing the name", () => {
  const field = () => screen.getByRole("textbox") as HTMLInputElement;
  const type = (value: string) => fireEvent.change(field(), { target: { value } });

  it("waits for it, whatever the case and the space around it", async () => {
    const onConfirm = vi.fn();
    await show({ confirm: "type", onConfirm });
    expect(field()).toBe(screen.getByRole("textbox", { name: "Type Apollo to confirm" }));
    expect(field().getAttribute("autocomplete")).toBe("off");
    expect(off()).toBe(true);
    await press(confirm());
    expect(document.activeElement).toBe(field());
    type("apoll");
    expect(off()).toBe(true);
    type("  aPOLLO ");
    expect(off()).toBe(false);
    await press(confirm());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("can be strict, take another phrase, and asks for the number of several", async () => {
    const { again } = await show({ confirm: "type", caseSensitive: true });
    type("apollo");
    expect(off()).toBe(true);
    type("Apollo");
    expect(off()).toBe(false);
    await again({ confirm: "type", phrase: "acme/apollo" });
    expect(field()).toBe(screen.getByRole("textbox", { name: "Type acme/apollo to confirm" }));
    await again({
      confirm: "type",
      target: [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
    });
    expect(field()).toBe(screen.getByRole("textbox", { name: "Type 2 to confirm" }));
    type("2");
    expect(off()).toBe(false);
  });

  it("never stands in the way of a paste", async () => {
    await show({ confirm: "type" });
    expect(fireEvent.paste(field())).toBe(true);
    expect(fireEvent.drop(field())).toBe(true);
  });

  it("confirms with Enter, but not with the one that ends a composition", async () => {
    const onConfirm = vi.fn();
    await show({ confirm: "type", onConfirm });
    fireEvent.compositionStart(field());
    type("Apollo");
    fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
    // Safari ends the composition first, and says so with this code alone.
    fireEvent.keyDown(field(), { key: "Enter", keyCode: 229 });
    fireEvent.compositionEnd(field());
    fireEvent.keyDown(field(), { key: "Enter", repeat: true });
    expect(onConfirm).not.toHaveBeenCalled();
    await act(async () => void fireEvent.keyDown(field(), { key: "Enter" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("keeps the name and the focus when it fails", async () => {
    const { fn, fail } = slow<undefined>();
    await show({ confirm: "type", onConfirm: fn as never });
    field().focus();
    type("Apollo");
    await act(async () => void fireEvent.keyDown(field(), { key: "Enter" }));
    // Not disabled, which would throw the focus out of the dialog.
    expect(field().matches(":disabled")).toBe(false);
    expect(field().readOnly).toBe(true);
    await fail();
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe("Apollo");
    expect(field().readOnly).toBe(false);
  });

  it("asks for it again when the impact has changed", async () => {
    await show({ confirm: "type", onConfirm: async () => ({ groups: [people] }) });
    type("Apollo");
    await press(confirm());
    expect(field().value).toBe("");
    expect(off()).toBe(true);
  });
});

describe("holding", () => {
  const down = (init = {}) =>
    fireEvent.pointerDown(confirm(), { button: 0, isPrimary: true, ...init });
  const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
  const open = async (more = {}) => {
    const onConfirm = vi.fn();
    const view = await show({ confirm: "hold", onConfirm, ...more });
    vi.useFakeTimers();
    return { onConfirm, ...view };
  };

  it("takes a second, and the click at its end is no second answer", async () => {
    const { fn, fail } = slow<undefined>();
    await open({ onConfirm: fn });
    expect(text(confirm())).toBe("Hold to delete");
    down();
    expect(confirm().hasAttribute("data-holding")).toBe(true);
    await wait(990);
    expect(fn).not.toHaveBeenCalled();
    await wait(20);
    expect(fn).toHaveBeenCalledTimes(1);
    await fail();
    fireEvent.pointerUp(confirm());
    await press(confirm(), { detail: 1 });
    expect(hint()).toBe("");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  for (const [name, stop] of [
    ["letting go", () => fireEvent.pointerUp(confirm())],
    ["a cancelled pointer", () => fireEvent.pointerCancel(confirm())],
    ["sliding off", () => fireEvent.pointerLeave(confirm())],
    ["leaving the button", () => fireEvent.blur(confirm())],
    ["leaving the window", () => fireEvent.blur(window)],
  ] as const) {
    it(`starts over after ${name}`, async () => {
      const { onConfirm } = await open();
      down();
      await wait(900);
      stop();
      expect(confirm().hasAttribute("data-holding")).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
      down();
      await wait(900);
      expect(onConfirm).not.toHaveBeenCalled();
      await wait(110);
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  }

  it("listens to the first finger and the main button only", async () => {
    const { onConfirm } = await open();
    down({ button: 2 });
    down({ isPrimary: false });
    await wait(1100);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("can be pressed twice instead, for a key, a voice or a screen reader", async () => {
    const { onConfirm } = await open();
    await press(confirm());
    expect(onConfirm).not.toHaveBeenCalled();
    expect(hint()).toBe("Press again to delete");
    expect(text(confirm())).toBe("Press again to delete");
    // However long it takes.
    await wait(60_000);
    await press(confirm());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("isn't confirmed by a double click or a key that repeats", async () => {
    const { onConfirm } = await open();
    await press(confirm(), { detail: 1 });
    await press(confirm(), { detail: 2 });
    expect(fireEvent.keyDown(confirm(), { key: "Enter", repeat: true })).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(hint()).toBe("Press again to delete");
  });

  it("takes the first press back when the button is left", async () => {
    const { onConfirm } = await open();
    await press(confirm());
    fireEvent.blur(confirm());
    expect(hint()).toBe("");
    await press(confirm());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("can't be held while something is missing", async () => {
    const { onConfirm } = await open({ groups: [movable] });
    down();
    expect(vi.getTimerCount()).toBe(0);
    await wait(1100);
    expect(onConfirm).not.toHaveBeenCalled();
    await press(confirm());
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });

  it("stops when something goes missing halfway, when it closes, and when it is gone", async () => {
    const { onConfirm, again, unmount } = await open();
    down();
    await wait(500);
    vi.useRealTimers();
    await again({ groups: [movable] });
    expect(confirm().hasAttribute("data-holding")).toBe(false);
    await again({ groups });
    vi.useFakeTimers();
    down();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    await wait(1100);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps no listener behind", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const blurs = (spy: { mock: { calls: unknown[][] } }) =>
      spy.mock.calls.filter(([type]) => type === "blur").length;
    await open();
    expect(blurs(add)).toBe(0);
    down();
    expect(blurs(add)).toBe(1);
    fireEvent.pointerUp(confirm());
    expect(blurs(remove)).toBeGreaterThanOrEqual(1);
    add.mockRestore();
    remove.mockRestore();
  });
});

describe("200 groups", () => {
  /** Groups that note every time their wording is read, which a row does when it renders. */
  function counted() {
    const seen: string[] = [];
    const list = Array.from({ length: 200 }, (_, i): ImpactGroup => {
      const group = { ...links, id: `g${i}`, note: undefined };
      return Object.defineProperty(group, "label", {
        enumerable: true,
        get() {
          seen.push(`g${i}`);
          return `Group ${i}`;
        },
      });
    });
    return { seen, list };
  }

  it("renders only the one that was ticked, and the count", async () => {
    const { seen, list } = counted();
    await show({ variant: "checks", groups: list });
    seen.length = 0;
    fireEvent.click(screen.getAllByRole("checkbox")[7] as HTMLElement);
    expect(hint()).toBe("199 left to go through");
    expect(new Set(seen)).toEqual(new Set(["g7"]));
    expect(seen.length).toBeLessThanOrEqual(2);
  });

  it("renders none while the name is typed", async () => {
    const { seen, list } = counted();
    await show({ groups: list, confirm: "type" });
    seen.length = 0;
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Apollo" } });
    expect(off()).toBe(false);
    expect(seen).toEqual([]);
  });

  it("renders none when the host renders with new objects of the same content", async () => {
    const { seen, list } = counted();
    const same = () => ({ target: { id: "a", name: "A" }, labels: { cancel: "Back" } });
    const { again } = await show({ groups: list, ...same() });
    seen.length = 0;
    await again(same());
    expect(seen).toEqual([]);
  });
});
