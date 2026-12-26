import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Conflict, type ConflictField, type ConflictVariant } from "../../src/conflict";
import {
  base,
  type Contact,
  frame,
  mine,
  type Props,
  part,
  parts,
  setUpConflict,
  show,
  tearDownConflict,
  text,
  theirs,
} from "../helpers/conflict";

beforeEach(setUpConflict);
afterEach(() => {
  tearDownConflict();
  vi.restoreAllMocks();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const group = (field: string) => screen.getByRole("radiogroup", { name: field });
const radio = (field: string, name: RegExp) =>
  within(group(field)).getByRole("radio", { name }) as HTMLInputElement;
const press = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
const marks = (el: HTMLElement) => [...el.querySelectorAll("mark")].map(text);

describe("sides", () => {
  it("has a group per clash with both values, and nothing chosen", async () => {
    await show();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(3);
    expect(
      within(group("Name"))
        .getAllByRole("radio")
        .map((r) => text(r.closest("label"))),
    ).toEqual(["Yours Ada M. Berg", "Theirs Ada Bergen"]);
    expect(radio("Phone", /^Yours Empty$/)).toBeTruthy();
    expect(screen.getAllByRole("radio").some((r) => (r as HTMLInputElement).checked)).toBe(false);
  });

  it("chooses one side of everything from the column heads", async () => {
    await show();
    fireEvent.click(button("Use all theirs"));
    expect(radio("Name", /^Theirs/).checked).toBe(true);
    expect(radio("Notes", /^Theirs/).checked).toBe(true);
    expect(text(part("count"))).toBe("All settled");
    fireEvent.click(button("Use all mine"));
    expect(radio("Name", /^Yours/).checked).toBe(true);
  });

  it("keeps the column heads in view only while they are small", async () => {
    let measure = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          measure = cb;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    try {
      const { unmount } = await show();
      const heads = part("heads") as HTMLElement;
      const body = part("body") as HTMLElement;
      const size = (height: number) => {
        Object.defineProperty(heads, "offsetHeight", { value: height, configurable: true });
        Object.defineProperty(body, "clientHeight", { value: 400, configurable: true });
        measure();
      };
      size(60);
      expect(heads.hasAttribute("data-tall")).toBe(false);
      expect(body.style.scrollPaddingTop).toBe("60px");
      size(300);
      expect(heads.hasAttribute("data-tall")).toBe(true);
      expect(body.style.scrollPaddingTop).toBe("0px");
      size(60);
      expect(heads.hasAttribute("data-tall")).toBe(false);
      unmount();
      expect(disconnect).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("marks the words that differ", async () => {
    await show();
    const [yours, others] = parts("choice").slice(-3) as [HTMLElement, HTMLElement];
    expect(marks(yours)).toEqual(["after noon"]);
    expect(marks(others)).toEqual(["before noon, ask for Ada"]);
    // An empty value shares no word with anything.
    expect(marks(group("Phone"))).toEqual([]);
  });

  it("offers a third version only where the host allows it", async () => {
    const onResolve = vi.fn();
    await show({ onResolve });
    expect(within(group("Name")).queryByRole("radio", { name: /else/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(radio("Notes", /^Write something else$/));
    const field = screen.getByRole("textbox", { name: "Notes: Write something else" });
    expect((field as HTMLInputElement).value).toBe("Call after noon");
    fireEvent.change(field, { target: { value: "Call any time" } });
    // Another side can be tried without losing it.
    fireEvent.click(radio("Notes", /^Theirs/));
    fireEvent.click(radio("Notes", /else$/));
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("Call any time");
    fireEvent.click(radio("Name", /^Yours/));
    fireEvent.click(radio("Phone", /^Yours/));
    await press(button("Save"));
    expect(onResolve.mock.calls[0]?.[0].note).toBe("Call any time");
  });

  it("writes long text in a field with several lines", async () => {
    await show({ mine: { ...mine, note: "One line\nand another" } });
    fireEvent.click(radio("Notes", /else$/));
    expect(screen.getByRole("textbox").tagName).toBe("TEXTAREA");
  });
});

describe("values", () => {
  const only = (more: Props) => show({ ...more, prefer: undefined });
  type Odd = { v: unknown };
  const read = async (v: unknown, format?: (v: unknown) => React.ReactNode) => {
    const fields: ConflictField<Odd>[] = [{ key: "v", label: "V", format }];
    const view = render(
      <Conflict
        mine={{ v }}
        theirs={{ v: "x" }}
        fields={fields}
        onResolve={vi.fn()}
        locale="en-US"
      />,
    );
    await frame();
    const out = text(part("choice").querySelector("[data-widgo-cf-value]"));
    view.unmount();
    return out;
  };

  it("reads plain data without a format", async () => {
    expect(await read("  text ")).toBe("text");
    expect(await read(1200.5)).toBe("1200.5");
    expect(await read(0)).toBe("0");
    expect(await read(true)).toBe("Yes");
    expect(await read(false)).toBe("No");
    expect(await read(["a", 2, null])).toBe("a, 2, Empty");
    expect(await read({ street: "Main", no: 4 })).toBe("street: Main, no: 4");
    expect(await read(new Date(2026, 0, 2, 3, 4))).toBe("1/2/2026, 3:04:00 AM");
    for (const nothing of [null, "", []]) expect(await read(nothing)).toBe("Empty");
  });

  it("stops at a sensible depth, so a value that contains itself can be shown", async () => {
    const ring: Record<string, unknown> = {};
    ring.me = ring;
    expect(await read(ring)).toBe("me: me: me: …");
  });

  it("uses the host's format, never for a value that isn't there", async () => {
    const format = vi.fn((v: unknown) => <b>{String(v)}!</b>);
    expect(await read("a", format)).toBe("a!");
    expect(await read(null, format)).toBe("Empty");
    expect(format.mock.calls.every(([v]) => v != null)).toBe(true);
    expect(await read("a", () => null)).toBe("Empty");
  });

  it("marks words in what the format returns, if that is text", async () => {
    await only({
      fields: [{ key: "name", label: "Name", format: (v) => `Dr ${v}` }],
    });
    expect(marks(group("Name"))).toEqual(["M. Berg", "Bergen"]);
  });
});

describe("swap", () => {
  const trigger = (field: string) => button(new RegExp(`^${field} `));
  const open = async (field: string) => {
    await press(trigger(field));
    return screen.getByRole("menu", { name: field });
  };
  const item = (name: RegExp) => screen.getByRole("menuitemradio", { name });
  const focused = () => text(document.activeElement);

  it("reads as one record, with only the clashes as buttons", async () => {
    await show({ variant: "swap" });
    expect(parts("line").map(text)).toEqual([
      "Name Choose a version",
      "Phone Choose a version",
      "City Rome",
      "Notes Choose a version",
      "VIP Yes",
    ]);
    expect(trigger("Name").getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger("Name").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("swaps a value from its menu and goes back to the button", async () => {
    await show({ variant: "swap" });
    await open("Name");
    expect(trigger("Name").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("menuitemradio").map(text)).toEqual([
      "Yours Ada M. Berg",
      "Theirs Ada Bergen",
    ]);
    await press(item(/^Theirs/));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(text(trigger("Name"))).toBe("Ada Bergen");
    expect(document.activeElement).toBe(trigger("Name"));
    await open("Name");
    expect(item(/^Theirs/).getAttribute("aria-checked")).toBe("true");
    // The chosen one has focus, so it can be read first.
    expect(document.activeElement).toBe(item(/^Theirs/));
  });

  it("works with the keyboard, and Escape closes only the menu", async () => {
    await show({ variant: "swap" });
    await open("Notes");
    const key = (name: string) =>
      fireEvent.keyDown(document.activeElement as Element, { key: name });
    expect(focused()).toMatch(/^Yours/);
    key("ArrowDown");
    expect(focused()).toMatch(/^Theirs/);
    key("End");
    expect(focused()).toMatch(/else$/);
    key("ArrowDown");
    expect(focused()).toMatch(/^Yours/);
    key("ArrowUp");
    expect(focused()).toMatch(/else$/);
    key("Home");
    expect(focused()).toMatch(/^Yours/);
    key("Escape");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger("Notes"));
    expect(part("panel").getAttribute("data-state")).toBe("open");
    await open("Notes");
    key("Tab");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger("Notes"));
  });

  it("opens with an arrow key from the button", async () => {
    await show({ variant: "swap" });
    fireEvent.keyDown(trigger("Name"), { key: "ArrowDown" });
    expect(screen.getByRole("menu", { name: "Name" })).toBeTruthy();
  });

  it("puts a third version in the record, ready to type", async () => {
    await show({ variant: "swap" });
    await open("Notes");
    await press(item(/else$/));
    const field = screen.getByRole("textbox", { name: "Notes: Write something else" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Call any time" } });
    expect((field as HTMLInputElement).value).toBe("Call any time");
  });

  it("closes for a scroll or a press elsewhere, not for its own", async () => {
    await show({ variant: "swap" });
    const menu = await open("Name");
    fireEvent.scroll(menu);
    expect(screen.queryByRole("menu")).not.toBeNull();
    // Safari tells of a scroll late, after it has ended: nothing has moved under the menu then.
    fireEvent.scroll(part("panel"));
    expect(screen.queryByRole("menu")).not.toBeNull();
    vi.spyOn(trigger("Name"), "getBoundingClientRect").mockReturnValue(new DOMRect(0, 40, 200, 40));
    fireEvent.scroll(part("panel"));
    expect(screen.queryByRole("menu")).toBeNull();

    const again = await open("Name");
    fireEvent.pointerDown(again.firstElementChild as Element);
    expect(screen.queryByRole("menu")).not.toBeNull();
    fireEvent.pointerDown(part("header"));
    expect(screen.queryByRole("menu")).toBeNull();

    // A press on its own button closes it, instead of closing and opening it again.
    await open("Name");
    fireEvent.pointerDown(trigger("Name"));
    await press(trigger("Name"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("listens to the page only while a menu is open", async () => {
    await show({ variant: "swap" });
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const count = (spy: { mock: { calls: unknown[][] } }) =>
      spy.mock.calls.filter(([type]) => type === "scroll" || type === "resize").length;
    await open("Name");
    expect(count(add)).toBe(2);
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(count(remove)).toBe(2);
  });

  it("goes to the first open field from a blocked Save", async () => {
    await show({ variant: "swap" });
    await open("Name");
    await press(item(/^Yours/));
    await press(button("Save"));
    expect(document.activeElement).toBe(trigger("Phone"));
  });
});

describe("steps", () => {
  const step = () => text(part("step").querySelector("[data-widgo-cf-name]"));

  it("goes through one clash at a time and reviews them at the end", async () => {
    const onResolve = vi.fn();
    await show({ variant: "steps", onResolve });
    expect(screen.getAllByRole("radiogroup")).toHaveLength(1);
    expect(step()).toBe("Name");
    expect(text(part("progress"))).toBe("1 of 3");
    // On the first step there is nothing to go back to but editing.
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(button("Back to editing")).toBeTruthy();

    fireEvent.click(radio("Name", /^Yours/));
    fireEvent.click(button("Next"));
    expect(step()).toBe("Phone");
    expect(text(part("progress"))).toBe("2 of 3");
    expect(document.activeElement).toBe(group("Phone"));
    fireEvent.click(button("Back"));
    expect(radio("Name", /^Yours/).checked).toBe(true);
    fireEvent.click(button("Next"));
    fireEvent.click(radio("Phone", /^Theirs/));
    fireEvent.click(button("Next"));
    fireEvent.click(radio("Notes", /^Theirs/));
    fireEvent.click(button("Next"));

    expect(text(part("review").querySelector("h3"))).toBe("Look it over");
    expect(document.activeElement).toBe(part("review"));
    expect([...part("review").querySelectorAll("li")].map(text)).toEqual([
      "Name Ada M. Berg Yours Change",
      "Phone 555 0199 Theirs Change",
      "Notes Call before noon, ask for Ada Theirs Change",
    ]);
    await press(button("Save"));
    expect(onResolve).toHaveBeenCalledTimes(1);
  });

  it("can be skipped, and the review says what is still open", async () => {
    await show({ variant: "steps" });
    for (let i = 0; i < 3; i++) fireEvent.click(button("Next"));
    expect(parts("open-tag").map(text)).toEqual(Array(3).fill("Not chosen yet"));
    await press(button("Save"));
    expect(document.activeElement).toBe(button("Change Name"));
    fireEvent.click(button("Change Phone"));
    expect(step()).toBe("Phone");
    fireEvent.click(radio("Phone", /^Theirs/));
    // Changed from the review, so back to the review.
    fireEvent.click(button("Next"));
    expect(text(part("review").querySelector("h3"))).toBe("Look it over");
    fireEvent.click(button("Back"));
    expect(step()).toBe("Notes");
  });

  it("stays on its field when a newer version adds one before it", async () => {
    const { again } = await show({ variant: "steps" });
    fireEvent.click(button("Next"));
    fireEvent.click(button("Next"));
    expect(step()).toBe("Notes");
    await again({ theirs: { ...theirs, city: "Bern" } });
    expect(step()).toBe("Notes");
    expect(text(part("progress"))).toBe("4 of 4");
  });

  it("says in the review which field a newer version opened again", async () => {
    const { again } = await show({ variant: "steps", prefer: "mine" });
    for (let i = 0; i < 3; i++) fireEvent.click(button("Next"));
    await again({ prefer: undefined, theirs: { ...theirs, phone: "555 0111" } });
    expect(part("review")).not.toBeNull();
    expect(parts("open-tag")).toHaveLength(1);
  });

  it("stays in the review when a newer version adds a clash", async () => {
    const { again } = await show({ variant: "steps" });
    for (let i = 0; i < 3; i++) fireEvent.click(button("Next"));
    await again({ theirs: { ...theirs, city: "Bern" } });
    expect(part("review")).not.toBeNull();
    fireEvent.click(button("Back"));
    expect(text(part("progress"))).toBe("4 of 4");
  });

  it("starts the next conflict at its first clash", async () => {
    const { again } = await show({ variant: "steps", prefer: "mine" });
    for (let i = 0; i < 3; i++) fireEvent.click(button("Next"));
    await press(button("Save"));
    await again({ theirs: { ...theirs, name: "Ada B" } });
    expect(step()).toBe("Name");
  });
});

describe("a record of 200 fields", () => {
  type Big = Record<string, string>;
  const big = (tag: string): Big =>
    Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`k${i}`, `${tag} ${i}`]));

  for (const variant of ["sides", "swap"] as ConflictVariant[]) {
    it(`renders only the field that was chosen, in ${variant}`, async () => {
      const seen: string[] = [];
      const fields: ConflictField<Big>[] = Array.from({ length: 200 }, (_, i) => ({
        key: `k${i}`,
        label: `Field ${i}`,
        format: (v) => {
          seen.push(`k${i}`);
          return v;
        },
      }));
      render(
        <Conflict
          variant={variant}
          base={big("base")}
          mine={big("mine")}
          theirs={big("theirs")}
          fields={fields}
          onResolve={vi.fn()}
          locale="en-US"
        />,
      );
      await frame();
      const pick = async () => {
        if (variant === "swap") {
          await press(button("Field 7 Choose a version"));
          seen.length = 0;
          await press(screen.getByRole("menuitemradio", { name: /^Yours/ }));
        } else {
          seen.length = 0;
          fireEvent.click(radio("Field 7", /^Yours/));
        }
      };
      await pick();
      expect(text(part("count"))).toBe("199 choices left");
      expect([...new Set(seen)].filter((k) => k !== "k7")).toEqual([]);
    });
  }

  it("doesn't render the record while a third version is typed", async () => {
    const format = vi.fn((v: string) => v);
    const fields: ConflictField<Contact>[] = [
      { key: "name", label: "Name", format },
      { key: "note", label: "Notes", editable: true },
    ];
    await show({ base, fields });
    fireEvent.click(radio("Notes", /else$/));
    format.mockClear();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "x" } });
    expect(format).not.toHaveBeenCalled();
  });
});
