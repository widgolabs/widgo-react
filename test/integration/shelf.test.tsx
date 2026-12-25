import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shelfDrag } from "../../src/core/shelf-drag";
import {
  KeepButton,
  Shelf,
  type ShelfEntry,
  ShelfItem,
  type ShelfProps,
  useShelf,
} from "../../src/shelf";
import {
  aria,
  birch,
  cobalt,
  drop,
  dune,
  elm,
  frame,
  keep,
  media,
  move,
  OFF,
  ON,
  part,
  parts,
  press,
  root,
  said,
  setUpShelf,
  store,
  tearDownShelf,
} from "../helpers/shelf";

beforeEach(setUpShelf);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  tearDownShelf();
});

const all = [aria, birch, cobalt, dune, elm];

function Page({ items = all, ...props }: { items?: ShelfEntry[] } & ShelfProps) {
  return (
    <>
      {items.map((item) => (
        <ShelfItem key={item.id} item={item} data-testid={item.id}>
          <h3>{item.title}</h3>
          <KeepButton item={item} />
        </ShelfItem>
      ))}
      <Shelf {...props} />
    </>
  );
}
function Host({ storageKey }: { storageKey?: string | null }) {
  const shelf = useShelf(storageKey);
  return (
    <>
      <output>
        {shelf.items.map((i) => i.id).join()} {shelf.max} {String(shelf.has("aria"))}
      </output>
      <button type="button" onClick={() => shelf.toggle(aria)}>
        toggle
      </button>
      <button type="button" onClick={shelf.clear}>
        clear
      </button>
      <button type="button" onClick={() => shelf.remove("birch")}>
        remove
      </button>
    </>
  );
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const compare = () => part("compare") as HTMLButtonElement;
const names = () =>
  parts("thumb").map(
    (t) => t.querySelector("[role=img],img")?.ariaLabel ?? t.querySelector("img")?.alt,
  );
const removes = () => screen.getAllByRole("button", { name: /^Remove / });

describe("Shelf", () => {
  it("is empty and out of the way until something is kept", () => {
    render(<Shelf />);
    const el = root();
    expect(el.getAttribute("data-variant")).toBe("tray");
    expect(el.getAttribute("data-compare")).toBe("cards");
    expect(el.getAttribute("data-position")).toBe("end");
    expect(el.getAttribute("data-surface")).toBe("solid");
    expect(el.getAttribute("data-styled")).toBe("true");
    expect(el.getAttribute("data-state")).toBe("closed");
    expect(el.hasAttribute("data-theme")).toBe(false);
    expect(el.hasAttribute("data-empty")).toBe(true);
    keep(aria);
    expect(el.hasAttribute("data-empty")).toBe(false);
    expect(screen.getByRole("region", { name: "Your shelf" })).toBe(part("shelf"));
  });

  it("passes on the look", () => {
    render(<Shelf unstyled className="mine" theme="dark" surface="frosted" position="start" />);
    const el = root();
    expect(el.className).toBe("mine");
    expect(el.getAttribute("data-styled")).toBe("false");
    expect(el.getAttribute("data-theme")).toBe("dark");
    expect(el.getAttribute("data-surface")).toBe("frosted");
    expect(el.getAttribute("data-position")).toBe("start");
  });

  it("tray: cards, a place for each one that fits, the count and Compare", () => {
    render(<Shelf />);
    keep(aria, birch);
    expect(names()).toEqual(["Aria 14", "Birch 13"]);
    expect(screen.getByRole("img", { name: "Aria 14" }).getAttribute("src")).toBe("/aria.png");
    expect(parts("slot")).toHaveLength(2);
    expect(part("count").textContent).toBe("2 kept");
    // On the lip in front, not among the cards.
    expect(part("lip").contains(part("count"))).toBe(true);
    expect(part("lip").contains(compare())).toBe(true);
    expect(part("lip").contains(part("thumbs"))).toBe(false);
    expect(compare().textContent).toBe("Compare");
    keep(cobalt, dune);
    expect(parts("slot")).toHaveLength(0);
    expect(root().hasAttribute("data-full")).toBe(true);
  });

  it("stands each item at its own lean, whatever stands around it", () => {
    render(<Shelf />);
    keep(aria, birch);
    const leans = () => parts("thumb").map((t) => t.style.getPropertyValue("--lean"));
    const [a, b] = leans();
    expect(a).toMatch(/^-?[1-3](?:\.\d+)?deg$/);
    act(() => store().remove("aria"));
    expect(leans()).toEqual([b]);
    act(() => void store().add(aria, 0));
    expect(leans()).toEqual([a, b]);
  });

  it("names the item under the pointer or with focus on the lip", () => {
    render(<Shelf />);
    keep(aria, birch);
    const label = () => part("count").textContent;
    const second = parts("thumb")[1] as HTMLElement;
    fireEvent.pointerEnter(second);
    expect(label()).toBe("Birch 13");
    fireEvent.pointerLeave(second);
    expect(label()).toBe("2 kept");
    act(() => button("Remove Aria 14").focus());
    expect(label()).toBe("Aria 14");
    // The name goes with its item.
    fireEvent.pointerEnter(second);
    act(() => store().remove("birch"));
    expect(label()).toBe("1 kept");
  });

  it("knows when the keyboard is in use, so the stylesheet can hold still for it", () => {
    render(<Shelf />);
    const keys = () => root().hasAttribute("data-keys");
    expect(keys()).toBe(false);
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(keys()).toBe(true);
    fireEvent.pointerMove(document.body);
    expect(keys()).toBe(false);
  });

  it("shows the initial when there is no safe image", () => {
    render(<Shelf />);
    keep({ id: "x", title: " élan", image: "javascript:alert(1)" });
    const img = screen.getByRole("img", { name: "élan" });
    expect(img.tagName).toBe("SPAN");
    expect(img.textContent).toBe("É");
  });

  it("bar: what to do, a place for each one that fits, Clear all and Compare", () => {
    render(<Shelf variant="bar" max={3} />);
    keep(aria);
    expect(part("text").textContent).toBe("1 keptPick 2 to 3 to compare");
    expect(parts("slot")).toHaveLength(2);
    keep(birch, cobalt);
    expect(part("text").textContent).toBe("3 keptThe shelf is full.");
    expect(parts("slot")).toHaveLength(0);
    fireEvent.click(button("Clear all"));
    expect(store().getState().items).toEqual([]);
    expect(said()).toBe("Shelf cleared.");
    // The first drag brings the empty bar up, with nothing on it to clear.
    expect(screen.queryByText("Clear all")).toBeNull();
  });

  it("bar: always leaves a place when there is room for many", () => {
    render(<Shelf variant="bar" max={20} />);
    keep(aria);
    expect(parts("slot")).toHaveLength(3);
    keep(birch, cobalt, dune, elm);
    expect(parts("slot")).toHaveLength(1);
  });

  for (const variant of ["stack", "zone"] as const) {
    it(`${variant}: opens a list, which Esc and a press outside close`, () => {
      render(<Page variant={variant} />);
      keep(aria, birch);
      const toggle = button("Your shelf, 2 kept");
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(toggle.getAttribute("aria-controls")).toBe(part("list").id);
      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      const list = within(part("list"));
      expect(list.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
        "Aria 14",
        "Birch 13",
      ]);
      expect(list.getByRole("button", { name: "Remove Aria 14" })).toBeTruthy();

      part("list").querySelector("button")?.focus();
      fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(toggle);

      fireEvent.click(toggle);
      fireEvent.pointerDown(part("list"));
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      fireEvent.pointerDown(document.body);
      expect(toggle.getAttribute("aria-expanded")).toBe("false");

      fireEvent.click(toggle);
      fireEvent.click(compare());
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(root().getAttribute("data-state")).toBe("open");
    });
  }

  it("stack: piles up the last three, newest on top", () => {
    render(<Shelf variant="stack" />);
    keep(aria, birch, cobalt, dune);
    const pile = part("pile");
    expect([...pile.querySelectorAll("[data-widgo-sh-thumb]")]).toHaveLength(3);
    expect(pile.querySelector("[data-widgo-sh-thumb]:last-child")?.textContent).toBe("D");
  });

  it("zone: a drop area that says whether it takes the item, and how full the shelf is", () => {
    render(<Page variant="zone" max={2} />);
    const words = () => [...part("drop").querySelectorAll("span")].map((el) => el.textContent);
    expect(words()).toEqual(["Drop here to keep it", "0 of 2 kept"]);
    // Drawn for the eye; the announcements say it to everyone else.
    expect(part("drop").getAttribute("aria-hidden")).toBe("true");
    keep(aria, birch);
    expect(words()).toEqual(["The shelf is full.", "2 of 2 kept"]);
  });

  for (const how of ["", " with reduced motion"]) {
    it(`zone: what the drop area says gives way to the item held over it${how}`, async () => {
      media["(prefers-reduced-motion: reduce)"] = !!how;
      render(<Page variant="zone" />);
      const seen = () =>
        [...part("drop").children].map((el) => (el as HTMLElement).style.opacity || "1");
      press(screen.getByTestId("aria"));
      move(OFF);
      await frame();
      expect(seen()).toEqual(["1", "1", "1", "1"]);
      move(ON);
      await frame();
      // Not the outline: that is still where to let go.
      expect(seen()).toEqual(["1", "0", "0", "0"]);
      drop(OFF);
    });
  }

  it("edge: opens on a press or a mouse over it, but not on focus alone", () => {
    vi.useFakeTimers();
    render(<Page variant="edge" />);
    keep(aria, birch);
    const tab = button("Your shelf, 2 kept");
    const out = () => tab.getAttribute("aria-expanded") === "true";
    act(() => tab.focus());
    expect(out()).toBe(false);

    fireEvent.pointerEnter(part("shelf"), { pointerType: "mouse" });
    expect(out()).toBe(true);
    fireEvent.pointerLeave(part("shelf"), { pointerType: "mouse" });
    // Slipping off for a moment doesn't shut it.
    act(() => void vi.advanceTimersByTime(100));
    fireEvent.pointerEnter(part("shelf"), { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(1000));
    expect(out()).toBe(true);

    // A press pins it.
    fireEvent.click(tab);
    fireEvent.pointerLeave(part("shelf"), { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(1000));
    expect(out()).toBe(true);
    fireEvent.keyDown(tab, { key: "Escape" });
    expect(out()).toBe(false);

    fireEvent.pointerEnter(part("shelf"), { pointerType: "touch" });
    expect(out()).toBe(false);
    fireEvent.click(tab);
    expect(out()).toBe(true);
    fireEvent.click(tab);
    expect(out()).toBe(false);
    vi.useRealTimers();
  });

  it("edge: stays out while dragging and shortly after", async () => {
    render(<Page variant="edge" />);
    const out = () => part("tab").getAttribute("aria-expanded") === "true";
    press(screen.getByTestId("aria"));
    move(ON);
    expect(out()).toBe(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    drop(ON);
    await frame();
    expect(shelfDrag(store()).getState()).toBeNull();
    expect(out()).toBe(true);
    act(() => void vi.advanceTimersByTime(1300));
    expect(out()).toBe(false);
    vi.useRealTimers();
  });

  it("moves focus on after a removal: next, previous, Compare, then the shelf itself", () => {
    render(<Shelf />);
    keep(aria, birch, cobalt);
    const click = (name: string) => {
      const b = button(name);
      b.focus();
      fireEvent.click(b);
    };
    click("Remove Birch 13");
    expect(document.activeElement).toBe(button("Remove Cobalt 16"));
    expect(said()).toBe("Birch 13 removed.");
    click("Remove Cobalt 16");
    expect(document.activeElement).toBe(button("Remove Aria 14"));
    click("Remove Aria 14");
    expect(document.activeElement).toBe(root());
    expect(root().hasAttribute("data-empty")).toBe(true);
  });

  it("needs two to compare, and says so", () => {
    const onCompare = vi.fn();
    const onOpenChange = vi.fn();
    render(<Shelf onCompare={onCompare} onOpenChange={onOpenChange} />);
    keep(aria);
    expect(compare().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(compare());
    expect(onCompare).not.toHaveBeenCalled();
    expect(root().getAttribute("data-state")).toBe("closed");
    expect(said()).toBe("Pick 2 to 4 to compare");
    keep(birch);
    expect(compare().hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(compare());
    expect(onCompare).toHaveBeenCalledWith([aria, birch]);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(root().getAttribute("data-state")).toBe("open");
  });

  it("compare={false} only calls onCompare, and has no button without it", () => {
    const onCompare = vi.fn();
    const { rerender } = render(<Shelf compare={false} onCompare={onCompare} />);
    keep(aria, birch);
    fireEvent.click(compare());
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(root().getAttribute("data-state")).toBe("closed");
    expect(part("panel")).toBeNull();
    rerender(<Shelf compare={false} />);
    expect(compare()).toBeNull();
  });

  it("announces, without repeating an old notice or swallowing a repeated one", () => {
    keep(aria);
    render(<Shelf max={2} />);
    expect(said()).toBe("");
    keep(birch);
    expect(said()).toBe("Birch 13 kept. 2 of 2.");
    keep(birch);
    expect(said()).toBe("Birch 13 is already kept.");
    const live = document.querySelector("[data-widgo-sh] > [aria-live]") as HTMLElement;
    const before = live.textContent;
    keep(birch);
    // The same words must still change the text, or nothing is read out.
    expect(live.textContent).not.toBe(before);
    keep(cobalt);
    expect(said()).toBe("The shelf is full.");
  });

  it("shakes for a refusal only, in a new way each time", () => {
    render(<Shelf max={1} />);
    keep(aria);
    expect(part("shelf").hasAttribute("data-shake")).toBe(false);
    keep(birch);
    const first = part("shelf").getAttribute("data-shake");
    expect(first).toMatch(/^[ab]$/);
    keep(birch);
    expect(part("shelf").getAttribute("data-shake")).toMatch(first === "a" ? "b" : "a");
  });

  it("reports changes, but not the first read", () => {
    localStorage.setItem("widgo-shelf", JSON.stringify([aria]));
    const onChange = vi.fn();
    render(
      <StrictMode>
        <Shelf onChange={onChange} />
      </StrictMode>,
    );
    expect(part("count").textContent).toBe("1 kept");
    expect(onChange).not.toHaveBeenCalled();
    keep(birch);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([aria, birch]);
    keep(birch);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("uses the host's words", () => {
    render(
      <Shelf
        variant="zone"
        labels={{
          shelf: "Saved flats",
          count: "{count} flats",
          compare: "Side by side",
          dropCount: "{count}/{max}",
        }}
      />,
    );
    keep(aria);
    expect(part("room").textContent).toBe("1/4");
    expect(screen.getByRole("region", { name: "Saved flats" })).toBeTruthy();
    expect(part("count").textContent).toBe("1 flats");
    expect(compare().textContent).toBe("Side by side");
  });
});

describe("KeepButton", () => {
  it("keeps and lets go, and names its item", () => {
    render(<Page />);
    const b = button("Keep Aria 14");
    expect(b.getAttribute("aria-pressed")).toBe("false");
    expect(b.getAttribute("data-styled")).toBe("true");
    fireEvent.click(b);
    expect(b.getAttribute("aria-pressed")).toBe("true");
    expect(button("Kept Aria 14")).toBe(b);
    expect(store().getState().items).toEqual([aria]);
    expect(screen.getByTestId("aria").hasAttribute("data-kept")).toBe(true);
    fireEvent.click(b);
    expect(store().getState().items).toEqual([]);
    expect(screen.getByTestId("aria").hasAttribute("data-kept")).toBe(false);
  });

  it("takes the host's words, content and veto", () => {
    render(
      <>
        <KeepButton item={aria} labels={{ keep: "Save" }} unstyled />
        <KeepButton item={birch} aria-label="Heart">
          ♥
        </KeepButton>
        <KeepButton item={cobalt} onClick={(e) => e.preventDefault()} />
      </>,
    );
    expect(button("Save Aria 14").getAttribute("data-styled")).toBe("false");
    expect(button("Heart").textContent).toBe("♥");
    fireEvent.click(button("Keep Cobalt 16"));
    expect(store().getState().items).toEqual([]);
  });

  it("flies the item from its card, and the thumbnail waits for it", async () => {
    render(<Page variant="edge" />);
    fireEvent.click(button("Keep Aria 14"), { detail: 1 });
    expect(part("ghost").getAttribute("data-phase")).toBe("land");
    expect(part("thumb").hasAttribute("data-new")).toBe(true);
    // The next place only opens once this one is taken.
    expect(parts("slot")).toHaveLength(0);
    await frame();
    expect(part("ghost")).toBeNull();
    expect(part("thumb").hasAttribute("data-new")).toBe(false);
    expect(parts("slot")).toHaveLength(1);
  });

  it("starts the flight at the card, before the shelf measures anything", () => {
    render(<Page />);
    screen.getByTestId("aria").getBoundingClientRect = () => new DOMRect(300, 200, 100, 100);
    // Reading the layout settles the ghost's style, and it would fly from wherever it is by then.
    const seen: (string | undefined)[] = [];
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => {
      seen.push(part("ghost")?.style.transform);
      return 0;
    });
    fireEvent.click(button("Keep Aria 14"), { detail: 1 });
    expect(seen[0]).toMatch(/^translate\(350px, 250px\)/);
  });

  it("keeps it at once from the keyboard, without a flight", () => {
    render(<Page />);
    // A key press on a button is a click with no clicks counted.
    fireEvent.click(button("Keep Aria 14"), { detail: 0 });
    expect(part("ghost")).toBeNull();
    expect(part("thumb").hasAttribute("data-new")).toBe(false);
  });

  it("works without a shelf on the page", () => {
    render(<KeepButton item={aria} />);
    fireEvent.click(button("Keep Aria 14"));
    expect(store().getState().items).toEqual([aria]);
    expect(shelfDrag(store()).getState()).toBeNull();
  });
});

describe("dragging", () => {
  it("keeps an item dropped on the shelf", async () => {
    render(<Page />);
    const item = screen.getByTestId("aria");
    press(item);
    move(OFF);
    expect(root().hasAttribute("data-dragging")).toBe(true);
    expect(root().hasAttribute("data-over")).toBe(false);
    expect(item.hasAttribute("data-dragging")).toBe(true);
    expect(part("ghost").textContent).toBe("Aria 14");
    expect(part("ghost").getAttribute("aria-hidden")).toBe("true");
    move(ON);
    expect(root().hasAttribute("data-over")).toBe(true);
    await frame();
    await frame();
    expect(part("ghost").style.transform).toMatch(/translate/);
    drop(ON);
    expect(store().getState().items).toEqual([aria]);
    expect(root().hasAttribute("data-dragging")).toBe(false);
    expect(root().hasAttribute("data-landing")).toBe(true);
    expect(item.hasAttribute("data-dragging")).toBe(false);
    await frame();
    expect(part("ghost")).toBeNull();
    expect(said()).toBe("Aria 14 kept. 1 of 4.");
  });

  for (const still of [false, true]) {
    it(`notices the shelf sliding in under a still pointer${still ? ", without motion" : ""}`, async () => {
      media["(prefers-reduced-motion: reduce)"] = still;
      render(<Page />);
      press(screen.getByTestId("aria"));
      move(OFF);
      await frame();
      expect(root().hasAttribute("data-over")).toBe(false);
      part("shelf").getBoundingClientRect = () => new DOMRect(OFF, OFF, 200, 60);
      await frame();
      await frame();
      expect(root().hasAttribute("data-over")).toBe(true);
    });
  }

  /** Lays the row out: a place every 60px after 14px of padding, 50px wide, down as across. */
  function layOut() {
    const step = (el: HTMLElement) => {
      const i = standing().indexOf(el);
      return i < 0 ? 0 : 14 + i * 60;
    };
    for (const side of ["offsetLeft", "offsetTop"] as const) {
      vi.spyOn(HTMLElement.prototype, side, "get").mockImplementation(function (this: HTMLElement) {
        return step(this);
      });
    }
    for (const size of ["offsetWidth", "offsetHeight"] as const) {
      vi.spyOn(HTMLElement.prototype, size, "get").mockReturnValue(50);
    }
    // Wide enough not to scroll.
    for (const size of ["clientWidth", "clientHeight"] as const) {
      vi.spyOn(HTMLElement.prototype, size, "get").mockReturnValue(1000);
    }
  }
  /** As they stand: the shelf parts with `order`, and `sort` keeps the rest in place. */
  const standing = () =>
    ([...part("thumbs").children] as HTMLElement[]).sort(
      (a, b) => Number(a.style.order) - Number(b.style.order),
    );
  const row = () =>
    standing().map((li) =>
      li.hasAttribute("data-gap")
        ? "gap"
        : li.querySelector("[data-widgo-sh-image]")
          ? "card"
          : "slot",
    );

  for (const variant of ["tray", "bar", "edge"] as const) {
    it(`${variant}: makes room at the nearest gap, and keeps the item there`, () => {
      layOut();
      render(<Page variant={variant} max={5} />);
      part("shelf").getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
      keep(birch, cobalt);
      press(screen.getByTestId("aria"));
      move(OFF);
      expect(row()).not.toContain("gap");
      move(10);
      expect(row().slice(0, 3)).toEqual(["gap", "card", "card"]);
      // Past the middle of the first, which now stands at 74.
      move(110);
      expect(row().slice(0, 3)).toEqual(["card", "gap", "card"]);
      // Back within the gap: it doesn't flicker.
      move(70);
      expect(row().slice(0, 3)).toEqual(["card", "gap", "card"]);
      drop(70);
      expect(
        store()
          .getState()
          .items.map((e) => e.id),
      ).toEqual(["birch", "aria", "cobalt"]);
      expect(row()).not.toContain("gap");
    });
  }

  it("makes no room for what it won't take", () => {
    render(<Page max={2} />);
    keep(aria);
    press(screen.getByTestId("aria"));
    move(ON);
    expect(row()).not.toContain("gap");
    drop(ON);
    act(() => shelfDrag(store()).settle());
    keep(birch);
    press(screen.getByTestId("cobalt"));
    move(ON);
    expect(row()).not.toContain("gap");
  });

  it("reads out the new count before the name of what the pointer is on", async () => {
    render(<Page />);
    keep(birch);
    press(screen.getByTestId("aria"));
    move(ON);
    drop(ON);
    vi.useFakeTimers();
    act(() => shelfDrag(store()).settle());
    // The pointer let go of it here, so it is on the new card from the start.
    fireEvent.pointerEnter(parts("thumb")[1] as HTMLElement);
    expect(root().hasAttribute("data-lingering")).toBe(true);
    expect(part("count").textContent).toBe("2 kept");
    act(() => void vi.advanceTimersByTime(1200));
    expect(root().hasAttribute("data-lingering")).toBe(false);
    expect(part("count").textContent).toBe("Aria 14");
  });

  describe("landing", () => {
    type Move = { el: Element; translate?: string[]; composite?: string };
    /** Drops aria between birch and cobalt, and returns what then moves. */
    function land() {
      layOut();
      const moves: Move[] = [];
      Element.prototype.animate = function (this: Element, frames, how) {
        const { translate } = frames as { translate?: string[] };
        moves.push({ el: this, translate, composite: (how as KeyframeAnimationOptions).composite });
        return {} as Animation;
      };
      render(<Page />);
      part("shelf").getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
      keep(birch, cobalt);
      press(screen.getByTestId("aria"));
      move(80);
      drop(80);
      moves.length = 0;
      act(() => shelfDrag(store()).settle());
      return moves.filter((m) => m.el.matches("[data-widgo-sh-thumb]"));
    }
    const original = Element.prototype.animate;
    afterEach(() => {
      Element.prototype.animate = original;
    });

    it("drops the card onto the shelf and nudges those beside it", () => {
      const moves = land();
      const [a, b, c] = parts("thumb").map((el) => moves.filter((m) => m.el === el));
      expect(b?.map((m) => m.translate)).toEqual([["0px -8px", "0px 2px", "0px 0px"]]);
      // Away from it, on both sides, and back.
      expect(a?.at(-1)?.translate).toEqual(["0px 0px", "-3px -3px", "0px 0px"]);
      expect(c?.at(-1)?.translate).toEqual(["0px 0px", "3px 3px", "0px 0px"]);
      // On top of a slide that may still be running, never in its place.
      expect(moves.every((m) => m.composite === "add")).toBe(true);
    });

    it("lands without weight with reduced motion", () => {
      media["(prefers-reduced-motion: reduce)"] = true;
      expect(land()).toEqual([]);
    });
  });

  it("stack: adds to the end, wherever it is dropped", () => {
    render(<Page variant="stack" />);
    keep(birch, cobalt);
    press(screen.getByTestId("aria"));
    move(ON);
    drop(ON);
    expect(store().getState().items.at(-1)?.id).toBe("aria");
  });

  it("stack: grows as the item gets near, and lets go of it after", async () => {
    render(<Page variant="stack" />);
    keep(birch);
    press(screen.getByTestId("aria"));
    move(OFF);
    move(ON);
    await frame();
    await frame();
    const near = Number(part("pile").style.getPropertyValue("--near"));
    expect(near).toBeGreaterThan(0.9);
    expect(near).toBeLessThanOrEqual(1);
    drop(ON);
    expect(part("pile").style.getPropertyValue("--near")).toBe("");
  });

  it("returns an item dropped elsewhere or let go with Esc", async () => {
    render(<Page />);
    const ends = [() => drop(OFF), () => fireEvent.keyDown(document.body, { key: "Escape" })];
    for (const end of ends) {
      press(screen.getByTestId("aria"));
      move(OFF);
      end();
      expect(part("ghost").getAttribute("data-phase")).toBe("back");
      await frame();
      expect(part("ghost")).toBeNull();
    }
    expect(store().getState().items).toEqual([]);
  });

  it("refuses what is already kept", () => {
    render(<Page />);
    keep(aria);
    press(screen.getByTestId("aria"));
    move(ON);
    drop(ON);
    expect(part("ghost").getAttribute("data-phase")).toBe("back");
    expect(part("shelf").hasAttribute("data-shake")).toBe(true);
    expect(said()).toBe("Aria 14 is already kept.");
  });

  it("only fades with reduced motion", async () => {
    media["(prefers-reduced-motion: reduce)"] = true;
    render(<Page />);
    press(screen.getByTestId("aria"));
    move(OFF);
    await frame();
    await frame();
    expect(part("ghost").style.transform).toMatch(/rotate\(0deg\) scale\(1\)/);
    const at = part("ghost").style.transform;
    const ghost = part("ghost");
    drop(OFF);
    await frame();
    expect(ghost.style.transform).toBe(at);
    expect(part("ghost")).toBeNull();
  });

  it("holds the page still for a finger only while it drags", () => {
    vi.useFakeTimers();
    render(<Page />);
    const item = screen.getByTestId("aria");
    const fire = (type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      item.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const touch = { pointerType: "touch" };
    press(item, touch);
    expect(fire("touchmove")).toBe(false);
    act(() => void vi.advanceTimersByTime(220));
    expect(fire("touchmove")).toBe(true);
    drop(OFF, touch);
    expect(fire("touchmove")).toBe(false);
    // The browser's own image and link dragging would end the pointer events.
    expect(fire("dragstart")).toBe(true);
  });

  it("keeps the host's own attributes, ref and press handler", () => {
    const onPointerDown = vi.fn((e: React.PointerEvent) => e.preventDefault());
    const ref = { current: null as HTMLDivElement | null };
    render(
      <>
        <ShelfItem item={aria} ref={ref} className="card" onPointerDown={onPointerDown}>
          Card
        </ShelfItem>
        <Shelf />
      </>,
    );
    expect(ref.current?.className).toBe("card");
    press(ref.current as HTMLElement);
    move(OFF);
    expect(onPointerDown).toHaveBeenCalledTimes(1);
    expect(part("ghost")).toBeNull();
  });

  it("lets go when the shelf leaves the page mid-drag", () => {
    const { rerender } = render(<Page />);
    press(screen.getByTestId("aria"));
    move(OFF);
    rerender(
      <ShelfItem item={aria} data-testid="aria">
        Card
      </ShelfItem>,
    );
    expect(shelfDrag(store()).getState()).toBeNull();
    expect(screen.getByTestId("aria").hasAttribute("data-dragging")).toBe(false);
  });
});

describe("useShelf", () => {
  const text = () => document.querySelector("output")?.textContent;

  it("reads and changes the shelf on the page", () => {
    render(
      <>
        <Host />
        <Shelf max={3} />
      </>,
    );
    expect(text()).toBe(" 3 false");
    fireEvent.click(button("toggle"));
    expect(text()).toBe("aria 3 true");
    fireEvent.click(button("toggle"));
    expect(text()).toBe(" 3 false");
    keep(aria, birch);
    fireEvent.click(button("remove"));
    expect(text()).toBe("aria 3 true");
    fireEvent.click(button("clear"));
    expect(text()).toBe(" 3 false");
  });

  it("meets the shelf of the same key only, and null in memory", () => {
    render(
      <>
        <Host storageKey={null} />
        <KeepButton item={aria} storageKey={null} />
        <Shelf storageKey={null} />
      </>,
    );
    keep(birch);
    expect(parts("thumb")).toHaveLength(0);
    fireEvent.click(button("Keep Aria 14"));
    expect(text()).toBe("aria 4 true");
    expect(parts("thumb")).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("widgo-shelf") as string)).toHaveLength(1);
  });
});

describe("on the server", () => {
  it("renders an empty shelf, then hydrates what was kept without a mismatch", async () => {
    localStorage.setItem("widgo-shelf", JSON.stringify([aria]));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const variant of ["tray", "stack", "bar", "edge", "zone"] as const) {
      const html = renderToString(<Page items={[aria]} variant={variant} />);
      expect(html).toContain("data-empty");
      expect(html).toContain('aria-pressed="false"');
      expect(html).not.toContain("Remove Aria 14");
      const host = document.body.appendChild(document.createElement("div"));
      host.innerHTML = html;
      const app = await act(async () =>
        hydrateRoot(host, <Page items={[aria]} variant={variant} />),
      );
      expect(host.querySelectorAll("[data-widgo-sh-image]").length, variant).toBeGreaterThan(0);
      act(() => app.unmount());
      host.remove();
    }
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("removes one from the thumbnails by name", () => {
    render(<Shelf />);
    keep(aria, birch);
    fireEvent.click(removes()[0] as HTMLElement);
    expect(store().getState().items).toEqual([birch]);
  });
});
