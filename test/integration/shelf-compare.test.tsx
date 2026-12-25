import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Shelf, type ShelfEntry, type ShelfProps } from "../../src/shelf";
import {
  aria,
  birch,
  cobalt,
  dune,
  elm,
  frame,
  keep,
  media,
  part,
  parts,
  root,
  said,
  setUpShelf,
  store,
  tearDownShelf,
} from "../helpers/shelf";

beforeEach(setUpShelf);
afterEach(tearDownShelf);

const fields = [
  { key: "price", label: "Price" },
  { key: "weight", label: "Weight" },
  { key: "ram", label: "Memory" },
];
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const panel = () => part("panel") as HTMLDialogElement;
const isOpen = () => root().getAttribute("data-state") === "open";

/** Two kept, and the view opened with its button. */
async function open(props: Partial<ShelfProps> = {}, entries = [aria, birch]) {
  const view = render(<Shelf fields={fields} {...props} />);
  keep(...entries);
  part("compare").focus();
  fireEvent.click(part("compare"));
  await frame();
  return view;
}

describe("compare view", () => {
  it("is a named dialog that takes focus, and gives it back on Esc", async () => {
    await open();
    expect(screen.getByRole("dialog", { name: "Compare" })).toBe(panel());
    expect(panel().hasAttribute("open")).toBe(true);
    expect(panel().getAttribute("data-state")).toBe("open");
    expect(document.activeElement).toBe(panel());
    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(isOpen()).toBe(false);
    expect(panel().hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe(part("compare"));
  });

  it("closes with its button, the backdrop and the browser's cancel, but not from inside", async () => {
    await open();
    panel().getBoundingClientRect = () => new DOMRect(100, 100, 200, 200);
    fireEvent.click(panel(), { clientX: 150, clientY: 150 });
    fireEvent.click(part("cards"), { clientX: 0, clientY: 0 });
    expect(isOpen()).toBe(true);
    fireEvent.click(panel(), { clientX: 50, clientY: 150 });
    expect(isOpen()).toBe(false);
    fireEvent.click(part("compare"));
    fireEvent(panel(), new Event("cancel", { cancelable: true }));
    expect(isOpen()).toBe(false);
    fireEvent.click(part("compare"));
    fireEvent.click(button("Close"));
    expect(isOpen()).toBe(false);
  });

  it("cards: title, fields and a remove button each", async () => {
    await open();
    const cards = parts("card");
    expect(cards).toHaveLength(2);
    const first = within(cards[0] as HTMLElement);
    expect(first.getByRole("link", { name: "Aria 14" }).getAttribute("href")).toBe("/laptops/aria");
    expect([...(cards[0] as HTMLElement).querySelectorAll("dd")].map((d) => d.textContent)).toEqual(
      ["$999", "1.2 kg", "16"],
    );
    // Birch has no href and no memory.
    const second = within(cards[1] as HTMLElement);
    expect(second.queryByRole("link")).toBeNull();
    expect(second.getByText("—")).toBeTruthy();
  });

  it("marks the rows that differ, in words too, unless told not to", async () => {
    const { rerender } = await open();
    const rows = () => [...(parts("card")[0] as HTMLElement).querySelectorAll("dl > div")];
    expect(rows().map((r) => r.hasAttribute("data-differs"))).toEqual([true, false, true]);
    expect(rows()[0]?.textContent).toContain("Differs");
    expect(rows()[1]?.textContent).not.toContain("Differs");
    // Weight and ink show it to the eye; there is no sign to read past.
    expect(rows()[0]?.textContent).not.toContain("≠");
    expect(rows().map((r) => r.hasAttribute("data-same"))).toEqual([false, true, false]);
    rerender(<Shelf fields={fields} differences={false} />);
    expect(rows().some((r) => r.matches("[data-differs],[data-same]"))).toBe(false);
    expect(screen.queryByRole("button", { name: "Only differences" })).toBeNull();
  });

  for (const compare of ["cards", "table"] as const) {
    it(`${compare}: hides the rows that match on request`, async () => {
      await open({ compare }, [aria, birch, cobalt]);
      const labels = () =>
        compare === "table"
          ? within(panel())
              .getAllByRole("rowheader")
              .map((h) => h.firstChild?.textContent)
          : [...(parts("card")[0] as HTMLElement).querySelectorAll("dt")].map(
              (d) => d.firstChild?.textContent,
            );
      // Cobalt has no weight; without it the other two weigh the same.
      expect(screen.queryByRole("button", { name: "Only differences" })).toBeNull();
      act(() => store().remove("cobalt"));
      const only = button("Only differences");
      expect(only.getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(only);
      expect(only.getAttribute("aria-pressed")).toBe("true");
      expect(labels()).toEqual(["Price", "Memory"]);
      if (compare === "cards") expect(part("cards").style.getPropertyValue("--rows")).toBe("4");
      fireEvent.click(only);
      expect(labels()).toEqual(["Price", "Weight", "Memory"]);
      // With one left nothing differs, and nothing is hidden or dimmed.
      fireEvent.click(only);
      act(() => store().remove("birch"));
      expect(screen.queryByRole("button", { name: "Only differences" })).toBeNull();
      expect(labels()).toEqual(["Price", "Weight", "Memory"]);
      expect(panel().querySelector("[data-same]")).toBeNull();
    });
  }

  it("grows out of the shelf, wherever that is", async () => {
    render(<Shelf fields={fields} />);
    keep(aria, birch);
    part("shelf").getBoundingClientRect = () => new DOMRect(400, 700, 200, 60);
    fireEvent.click(part("compare"));
    expect(panel().style.transformOrigin).toBe("500px 730px");
  });

  it("table: items across, fields down", async () => {
    await open({ compare: "table" });
    const table = screen.getByRole("table");
    const heads = within(table).getAllByRole("columnheader");
    expect(heads.map((h) => h.querySelector("[data-widgo-sh-title]")?.textContent)).toEqual([
      "Aria 14",
      "Birch 13",
    ]);
    const rows = within(table).getAllByRole("rowheader");
    expect(rows.map((r) => r.firstChild?.textContent)).toEqual(["Price", "Weight", "Memory"]);
    expect(rows[0]?.parentElement?.hasAttribute("data-differs")).toBe(true);
    expect(rows[1]?.parentElement?.hasAttribute("data-differs")).toBe(false);
    fireEvent.click(within(table).getByRole("button", { name: "Remove Aria 14" }));
    expect(document.activeElement).toBe(
      within(table).getByRole("button", { name: "Remove Birch 13" }),
    );
  });

  it("offers another place below max, which closes the view to pick one", async () => {
    await open({ max: 3 });
    fireEvent.click(button("Add another"));
    expect(isOpen()).toBe(false);
    keep(cobalt);
    fireEvent.click(part("compare"));
    expect(screen.queryByRole("button", { name: "Add another" })).toBeNull();
  });

  it("stays open with one left and closes with none", async () => {
    await open({ max: 2 });
    const card = (name: string) => within(panel()).getByRole("button", { name });
    card("Remove Aria 14").focus();
    fireEvent.click(card("Remove Aria 14"));
    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(card("Remove Birch 13"));
    fireEvent.click(card("Remove Birch 13"));
    expect(isOpen()).toBe(false);
    // Compare went with the shelf, so focus stays where the shelf was.
    expect(document.activeElement).toBe(root());
  });

  it("never links to an unsafe address", async () => {
    const bad = ["javascript:alert(1)", "java\tscript:alert(1)", "data:text/html,x", "http://["];
    await open(
      {},
      bad.map((href, i) => ({ id: String(i), title: `T${i}`, href })),
    );
    expect(document.querySelector("a")).toBeNull();
    expect(parts("card")).toHaveLength(4);
  });

  it("is a sheet on a small screen, and on a phone on its side", async () => {
    media["(max-width: 639px), (max-height: 479px)"] = true;
    await open();
    expect(root().hasAttribute("data-fullscreen")).toBe(true);
    expect(document.querySelector("[data-widgo-sheet-handle]")).toBeTruthy();
  });

  it("follows a controlled open", async () => {
    const onOpenChange = vi.fn();
    keep(aria, birch);
    const { rerender } = render(<Shelf open={false} onOpenChange={onOpenChange} />);
    fireEvent.click(part("compare"));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(isOpen()).toBe(false);
    rerender(<Shelf open onOpenChange={onOpenChange} />);
    expect(isOpen()).toBe(true);
    expect(parts("card")).toHaveLength(2);
    fireEvent.click(button("Close"));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(isOpen()).toBe(true);
  });

  it("opens by default, and says what to do with nothing kept", async () => {
    render(<Shelf defaultOpen compare="table" />);
    await frame();
    expect(isOpen()).toBe(true);
    expect(panel().textContent).toContain("Pick 2 to 4 to compare");
  });
});

describe("sharing", () => {
  const at = (query: string) => history.replaceState(null, "", `/laptops?sort=price${query}#top`);
  const known: Record<string, ShelfEntry> = { aria, birch, cobalt, dune, elm };
  const resolve = (ids: string[]) => ids.flatMap((id) => known[id] ?? []);
  const flush = async () => {
    await act(async () => {});
    await frame();
  };

  it("copies a link with ids only", async () => {
    at("");
    const writeText = vi.fn(async (_: string) => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await open({ share: { resolve } });
    fireEvent.click(button("Copy link"));
    await flush();
    expect(writeText).toHaveBeenCalledTimes(1);
    const link = new URL(writeText.mock.calls[0]?.[0] as string);
    expect(link.search).toBe("?sort=price&shelf=aria,birch");
    expect(link.hash).toBe("#top");
    expect(said()).toBe("Link copied.");
    expect(button("Link copied")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("shows the link, selected, when it can't be copied", async () => {
    at("");
    vi.stubGlobal("navigator", {});
    await open({ share: { resolve, param: "s" } });
    fireEvent.click(button("Copy link"));
    await flush();
    const input = screen.getByRole("textbox", { name: "Copy link" }) as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input.value).toMatch(/\?sort=price&s=aria,birch#top$/);
    expect(document.activeElement).toBe(input);
    expect(input.selectionEnd).toBe(input.value.length);
    vi.unstubAllGlobals();
  });

  it("has no copy button without share", async () => {
    await open();
    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
  });

  it("opens a shared link as a visiting set, leaving the visitor's own shelf alone", async () => {
    at("&shelf=cobalt,dune,gone");
    store().add(aria);
    const spy = vi.fn(resolve);
    render(<Shelf share={{ resolve: spy }} fields={fields} />);
    await flush();
    expect(spy).toHaveBeenCalledWith(["cobalt", "dune", "gone"]);
    expect(isOpen()).toBe(true);
    expect(screen.getByRole("dialog", { name: "Shared with you" })).toBeTruthy();
    const inside = within(panel());
    expect(inside.getByText("Cobalt 16")).toBeTruthy();
    expect(inside.queryByText("Aria 14")).toBeNull();
    // Not the visitor's to remove or add to.
    expect(inside.queryByRole("button", { name: /^Remove|^Add/ })).toBeNull();
    expect(store().getState().items).toEqual([aria]);

    fireEvent.click(button("Close"));
    expect(location.search).toBe("?sort=price");
    expect(location.hash).toBe("#top");
    expect(store().getState().items).toEqual([aria]);
    // The next view is the visitor's own.
    keep(birch);
    fireEvent.click(part("compare"));
    expect(screen.getByRole("dialog", { name: "Compare" })).toBeTruthy();
    expect(within(panel()).getByText("Aria 14")).toBeTruthy();
  });

  it("keeps the visiting set on request, up to max", async () => {
    at("&shelf=aria,birch,cobalt");
    store().add(aria);
    store().add(dune);
    render(<Shelf max={3} share={{ resolve: async (ids) => resolve(ids) }} />);
    await flush();
    fireEvent.click(button("Keep these"));
    expect(
      store()
        .getState()
        .items.map((i) => i.id),
    ).toEqual(["aria", "dune", "birch"]);
    expect(isOpen()).toBe(false);
    expect(location.search).toBe("?sort=price");
  });

  it("asks for at most max ids, and takes at most max items", async () => {
    at("&shelf=aria,birch,cobalt");
    const spy = vi.fn(() => [aria, birch, cobalt]);
    render(<Shelf max={2} share={{ resolve: spy }} />);
    await flush();
    expect(spy).toHaveBeenCalledWith(["aria", "birch"]);
    expect(parts("card")).toHaveLength(2);
  });

  it("opens nothing for an empty, failed or unwanted link", async () => {
    at("&shelf=gone");
    const cases: Partial<ShelfProps>[] = [
      { share: { resolve } },
      { share: { resolve: () => Promise.reject(new Error("offline")) } },
      {
        share: {
          resolve: () => {
            throw new Error("broken");
          },
        },
      },
      { share: { resolve: () => [aria] }, compare: false },
      { share: { resolve: () => [aria], param: "other" } },
      {},
    ];
    for (const props of cases) {
      const { unmount } = render(<Shelf {...props} />);
      await flush();
      expect(isOpen()).toBe(false);
      unmount();
    }
  });

  it("forgets an answer that comes after it has gone", async () => {
    at("&shelf=aria");
    let answer: (list: ShelfEntry[]) => void = () => {};
    const onOpenChange = vi.fn();
    const { unmount } = render(
      <Shelf
        onOpenChange={onOpenChange}
        share={{ resolve: () => new Promise((r) => (answer = r)) }}
      />,
    );
    await flush();
    unmount();
    answer([aria]);
    await act(async () => {});
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
