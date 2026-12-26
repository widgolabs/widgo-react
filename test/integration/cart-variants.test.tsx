import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Cart, CartCheck, type CartLine, type CartOffer } from "../../src/cart";
import {
  before,
  bread,
  button,
  frame,
  later,
  loaves,
  milk,
  now,
  part,
  parts,
  press,
  row,
  setUpCart,
  show,
  slow,
  tea,
  tearDownCart,
  text,
} from "../helpers/cart";

beforeEach(setUpCart);
afterEach(() => {
  tearDownCart();
  vi.restoreAllMocks();
});

/** A cart of these lines, and what became of them. */
const pair = (from: Partial<CartLine>[], to: Partial<CartLine>[], currency = "EUR") => {
  const cart = (lines: Partial<CartLine>[], code = "EUR"): Cart => ({
    currency: code,
    lines: lines.map((l) => ({ ...tea, ...l })),
  });
  return { before: cart(from), now: cart(to, currency) };
};
const buttons = (el: HTMLElement) =>
  within(el)
    .queryAllByRole("button")
    .map((b) => text(b));
const cards = () => screen.getAllByRole("radio") as HTMLInputElement[];
const review = () => part("review");

describe("list", () => {
  it("has a row for each change, with what changed and both amounts", async () => {
    await show();
    expect(parts("row").map(text)).toEqual([
      "3 × Oat milk 1 l €0.20 more each than before Before €6.57 Now €7.17 AcceptRemove",
      "1 × Rye bread Sold out Before €4.20 Remove",
      "1 × Eggs 1 of 2 available Before €7.78 Now €3.89 Take 1Remove",
      "1 × Plum jam €0.50 less than before Before €5.49 Now €4.99",
      "Delivery €1.00 more than before Before €3.90 Now €4.90 Accept",
    ]);
    expect(parts("row").map((el) => el.tagName)).toEqual(Array(5).fill("LI"));
  });

  const cases: [string, Parameters<typeof pair>, string, string[]][] = [
    [
      "a minimum",
      [[{ quantity: 2 }], [{ quantity: 2, rule: { min: 6 } }]],
      "Sold from 6 up",
      ["Take 6", "Remove"],
    ],
    [
      "a maximum",
      [[{ quantity: 9 }], [{ quantity: 9, rule: { max: 4 } }]],
      "At most 4 per order",
      ["Take 4", "Remove"],
    ],
    [
      "a step",
      [[{ quantity: 9 }], [{ quantity: 9, rule: { step: 4 } }]],
      "Sold in steps of 4",
      ["Take 8", "Remove"],
    ],
    [
      "another quantity",
      [[{ quantity: 2 }], [{ quantity: 3 }]],
      "3 instead of 2",
      ["Take 3", "Remove"],
    ],
    ["another currency", [[{}], [{}], "USD"], "Now in USD", ["Accept", "Remove"]],
    [
      "the shop's replacement",
      [[{}], [{ id: "mint", name: "Mint tea", replaces: "tea" }]],
      "In place of Green tea",
      ["Accept", "Remove"],
    ],
    [
      "a new line",
      [[{}], [{}, { id: "bag", name: "Bag" }]],
      "Added by the shop",
      ["Accept", "Remove"],
    ],
  ];
  for (const [name, carts, words, choices] of cases) {
    it(`words ${name}`, async () => {
      await show(pair(...carts));
      const [el] = parts("row") as [HTMLElement];
      expect(text(el)).toContain(words);
      expect(buttons(el)).toEqual(choices);
    });
  }

  it("says all that changed on one line", async () => {
    await show(pair([{ quantity: 5 }], [{ quantity: 2, price: 700 }]));
    expect(parts("change").map(text)).toEqual(["€0.50 more each than before", "2 of 5 available"]);
  });

  it("only tells about a rise the host finds too small to ask about", async () => {
    await show({ tolerance: 100 });
    expect(buttons(row("Oat milk"))).toEqual([]);
    expect(buttons(row("Delivery"))).toEqual([]);
    expect(text(row("Oat milk"))).toContain("€0.20 more each than before");
  });

  it("puts the outcome in the row's place, moves focus to Undo, and back", async () => {
    await show();
    const accept = button("Accept, Oat milk 1 l");
    accept.focus();
    await press(accept);
    const milky = row("Oat milk");
    expect(text(milky)).toContain("Accepted");
    expect(buttons(milky)).toEqual(["Undo"]);
    expect(document.activeElement).toBe(button("Undo, Oat milk 1 l"));
    await press(button("Undo, Oat milk 1 l"));
    expect(document.activeElement).toBe(button("Accept, Oat milk 1 l"));
    await press(button("Remove, Oat milk 1 l"));
    expect(text(milky)).toContain("Removed");
    expect(milky.hasAttribute("data-out")).toBe(true);
    // What is out has no price any more.
    expect(text(milky.querySelector("[data-widgo-ct-amount]"))).toBe("Before €6.57");
  });

  it("accepts all that is only a price or a quantity", async () => {
    await show();
    await press(button("Accept all prices and quantities"));
    expect(text(part("count"))).toBe("1 choice left");
    expect(parts("row").filter((el) => el.hasAttribute("data-open"))).toEqual([row("Rye bread")]);
    expect(button("Accept all prices and quantities").getAttribute("aria-disabled")).toBe("true");
  });

  it("doesn't offer that for a single one", async () => {
    await show(pair([{}], [{ price: 700 }]));
    expect(screen.queryByRole("button", { name: /^Accept all/ })).toBeNull();
  });

  it("offers to tell when it's back only with a handler, and only for what is sold out", async () => {
    const onNotify = vi.fn();
    const { again } = await show();
    expect(screen.queryByRole("button", { name: /^Tell me/ })).toBeNull();
    await again({ onNotify });
    expect(screen.getAllByRole("button", { name: /^Tell me/ })).toHaveLength(1);
    await press(button("Tell me when it's back, Rye bread"));
    expect(text(row("Rye bread"))).toContain("Left out. We'll tell you when it's back");
    await press(button("Accept all prices and quantities"));
    expect(onNotify).not.toHaveBeenCalled();
    await press(button("Confirm order"));
    expect(onNotify).toHaveBeenCalledWith([bread]);
  });
});

describe("pictures and links", () => {
  it("shows the image, or the initial, and links the name", async () => {
    await show();
    expect(row("Oat milk").querySelector("img")?.getAttribute("src")).toBe(milk.image);
    expect(row("Oat milk").querySelector("img")?.alt).toBe("");
    expect(screen.getByRole("link", { name: "Oat milk" }).getAttribute("href")).toBe(milk.href);
    const initial = row("Rye bread").querySelector("[data-widgo-ct-image]");
    expect(text(initial)).toBe("R");
    expect(initial?.getAttribute("aria-hidden")).toBe("true");
    // Delivery is no product, so there is nothing to picture.
    expect(row("Delivery").querySelector("[data-widgo-ct-image]")).toBeNull();
  });

  it("refuses unsafe urls", async () => {
    const bad = {
      image: "data:image/svg+xml,<svg onload=alert(1)>",
      href: "java\tscript:alert(1)",
    };
    await show({
      ...pair([{}], [{ price: 700, ...bad }]),
      replacements: () => [{ id: "x", name: "X", price: 1, ...bad }],
    });
    await press(button("Swap, Green tea"));
    expect(document.querySelector("img, a")).toBeNull();
  });
});

describe("replacements", () => {
  const swap = (name = "Rye bread") => button(`Swap, ${name}`);

  it("open under the row, with the price and the difference of each", async () => {
    const replacements = vi.fn((_: CartLine) => loaves);
    await show({ replacements });
    expect(replacements).not.toHaveBeenCalled();
    expect(swap().getAttribute("aria-expanded")).toBe("false");
    await press(swap());
    expect(swap().getAttribute("aria-expanded")).toBe("true");
    expect(replacements.mock.calls[0]?.[0]).toEqual(bread);
    const group = screen.getByRole("radiogroup", { name: "Replacements for Rye bread" });
    expect(row("Rye bread").contains(group)).toBe(true);
    expect(parts("card").map(text)).toEqual([
      "Spelt bread €4.50 €0.30 more",
      "Toast 500 g €1.99 €2.21 less",
      "Wheat bread €4.20 Same price",
    ]);
    expect(cards().some((c) => c.checked)).toBe(false);
    await press(swap());
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("price as many as were wanted", async () => {
    await show({ replacements: () => [{ id: "soy", name: "Soy milk", price: 250 }] });
    await press(swap("Oat milk 1 l"));
    expect(text(part("card"))).toBe("Soy milk 3 × €2.50 €0.93 more");
  });

  it("show no difference across currencies", async () => {
    await show({ now: { ...now, currency: "USD" }, replacements: () => loaves });
    await press(swap());
    expect(text(part("card"))).toBe("Spelt bread $4.50");
  });

  it("are chosen by radio, change their mind, and are undone", async () => {
    await show({ replacements: () => loaves });
    await press(swap());
    const [spelt, toast] = cards() as [HTMLInputElement, HTMLInputElement];
    spelt.focus();
    fireEvent.click(spelt);
    expect(spelt.checked).toBe(true);
    expect(text(row("Rye bread"))).toContain("Swapped for Spelt bread");
    expect(text(row("Rye bread").querySelector("[data-widgo-ct-amount]"))).toBe(
      "Before €4.20 Now €4.50",
    );
    // Arrow keys go on to the next, so focus stays.
    expect(document.activeElement).toBe(spelt);
    fireEvent.click(toast);
    expect(text(row("Rye bread"))).toContain("Swapped for Toast");
    expect(buttons(row("Rye bread"))).toEqual(["Undo", "Swap"]);
    await press(button("Undo, Rye bread"));
    expect(text(part("count"))).toBe("4 choices left");
    expect(document.activeElement).toBe(swap());
  });

  it("say that they are loading, and how many there are", async () => {
    const { fn, done } = slow<readonly CartOffer[]>();
    await show({ replacements: fn });
    await press(swap());
    const said = part("offers").querySelector("[role=status]");
    expect(text(said)).toBe("Looking for replacements");
    await done(loaves);
    expect(text(said)).toBe("3 replacements");
    expect(cards()).toHaveLength(3);
    // They are kept, so opening them again asks nobody.
    await press(swap());
    await press(swap());
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("say when there are none, and can be asked for again when they fail", async () => {
    const { fn, done, fail } = slow<readonly CartOffer[]>();
    await show({ replacements: fn });
    await press(swap());
    await fail();
    expect(text(part("offers"))).toBe("The replacements didn't load. Try again");
    await press(button("Try again, Rye bread"));
    expect(text(part("offers"))).toBe("Looking for replacements");
    expect(row("Rye bread").contains(document.activeElement)).toBe(true);
    await done([]);
    expect(text(part("offers"))).toBe("No replacements right now");
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("load again when the cart has changed meanwhile", async () => {
    const replacements = vi.fn((_: CartLine) => loaves);
    const { again } = await show({ replacements });
    await press(swap("Oat milk 1 l"));
    await again({ replacements, now: later({ milk: { price: 259 } }) });
    expect(replacements).toHaveBeenCalledTimes(2);
    expect(cards()).toHaveLength(3);
  });

  it("are dropped when it unmounts while they load", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let signal: AbortSignal | undefined;
    const { fn, done } = slow<readonly CartOffer[]>();
    const { unmount } = await show({
      replacements: (_, o) => {
        signal = o.signal;
        return fn();
      },
    });
    await press(swap());
    unmount();
    expect(signal?.aborted).toBe(true);
    await done(loaves);
    expect(error).not.toHaveBeenCalled();
  });

  it("aren't offered for a fee, or without a source", async () => {
    const { again } = await show();
    expect(screen.queryByRole("button", { name: /^Swap/ })).toBeNull();
    await again({ replacements: () => loaves });
    expect(buttons(row("Delivery"))).toEqual(["Accept"]);
  });
});

describe("receipt", () => {
  it("is the whole order in place, without pictures, with both totals", async () => {
    await show({ variant: "receipt" });
    expect(parts("row").map((el) => text(el.querySelector("[data-widgo-ct-name]")))).toEqual([
      "Oat milk 1 l",
      "Rye bread",
      "Eggs",
      "Plum jam",
      "Green tea",
      "Delivery",
    ]);
    expect(document.querySelector("[data-widgo-ct-image]")).toBeNull();
    expect(text(row("Green tea"))).toBe("1 × Green tea €6.50");
    expect(row("Green tea").hasAttribute("data-changed")).toBe(false);
    expect(row("Plum jam").hasAttribute("data-changed")).toBe(true);
    expect(text(part("total"))).toBe("Before €34.44 Total €27.45 €6.99 less than before");
  });

  it("marks a removed line as out, where it stood", async () => {
    await show({ variant: "receipt" });
    await press(button("Remove, Eggs"));
    expect(row("Eggs").hasAttribute("data-out")).toBe(true);
    expect(parts("row")[2]).toBe(row("Eggs"));
  });
});

describe("steps", () => {
  const step = () => text(part("step")?.querySelector("[data-widgo-ct-name]"));

  it("asks one at a time, goes on after an answer, and ends in a review", async () => {
    const onConfirm = vi.fn();
    await show({ variant: "steps", onConfirm });
    expect(step()).toBe("Oat milk 1 l");
    expect(text(part("progress"))).toBe("1 of 4");
    expect(parts("confirm")).toEqual([button("Next")]);
    await press(button("Accept, Oat milk 1 l"));
    expect(step()).toBe("Rye bread");
    const focused = document.activeElement as HTMLElement;
    expect(focused.getAttribute("role")).toBe("group");
    expect(focused).toBe(screen.getByRole("group", { name: "Rye bread" }));
    expect(focused.getAttribute("aria-describedby")).toBe(part("progress").id);
    await press(button("Remove, Rye bread"));
    await press(button("Take 1, Eggs"));
    expect(step()).toBe("Delivery");
    await press(button("Accept, Delivery"));
    expect(document.activeElement).toBe(review());
    expect(within(review()).getAllByRole("listitem").map(text)).toEqual([
      "Oat milk 1 l Accepted €7.17 Change",
      "Rye bread Removed Change",
      "Eggs Accepted €3.89 Change",
      "Plum jam €0.50 less than before €4.99",
      "Delivery Accepted €4.90 Change",
    ]);
    await press(button("Confirm order"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("goes back, shows the answer there, and lets it be undone", async () => {
    await show({ variant: "steps" });
    expect(button("Back to cart")).toBeTruthy();
    await press(button("Accept, Oat milk 1 l"));
    await press(button("Back"));
    expect(text(part("step"))).toContain("Accepted");
    await press(button("Undo, Oat milk 1 l"));
    expect(document.activeElement).toBe(button("Accept, Oat milk 1 l"));
    expect(text(part("count"))).toBe("4 choices left");
  });

  it("can leave one for later, and Confirm leads back to it", async () => {
    await show({ variant: "steps" });
    for (let i = 0; i < 4; i++) await press(button("Next"));
    expect(text(review())).toContain("Rye bread Not chosen yet");
    await press(button("Confirm order"));
    expect(document.activeElement).toBe(button("Change, Oat milk 1 l"));
    await press(button("Change, Rye bread"));
    expect(step()).toBe("Rye bread");
    await press(button("Remove, Rye bread"));
    // Back to where it came from, not to the next one.
    expect(text(review())).toContain("Rye bread Removed");
    await press(button("Back"));
    expect(step()).toBe("Delivery");
  });

  it("shows the replacements of what is sold out at once, and waits for Next", async () => {
    const replacements = vi.fn((_: CartLine) => loaves);
    await show({ variant: "steps", replacements });
    expect(replacements).not.toHaveBeenCalled();
    await press(button("Next"));
    expect(replacements).toHaveBeenCalledTimes(1);
    expect(cards()).toHaveLength(3);
    expect(buttons(part("step"))).toEqual(["Remove"]);
    fireEvent.click(cards()[0] as HTMLInputElement);
    expect(step()).toBe("Rye bread");
    expect(cards()[0]?.checked).toBe(true);
    await press(button("Undo, Rye bread"));
    expect(cards()).toHaveLength(3);
    fireEvent.click(cards()[1] as HTMLInputElement);
    await press(button("Next"));
    expect(step()).toBe("Eggs");
    for (let i = 0; i < 2; i++) await press(button("Next"));
    expect(text(review())).toContain("Rye bread Swapped for Toast 500 g €1.99");
  });

  it("starts with the review when there is nothing to ask", async () => {
    await show({ variant: "steps", tolerance: 1000, ...pair([{}], [{ price: 600 }]) });
    expect(review()).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(button("Confirm order")).toBeTruthy();
  });

  it("stays in the review when the cart changes again, with what is new open", async () => {
    const { again } = await show({ variant: "steps" });
    for (const name of ["Accept, Oat milk 1 l", "Remove, Rye bread", "Take 1, Eggs"]) {
      await press(button(name));
    }
    await press(button("Accept, Delivery"));
    await again({ now: later({ jam: { price: 600 } }) });
    expect(text(review())).toContain("Plum jam New Not chosen yet");
    await press(button("Change, Plum jam"));
    expect(text(part("progress"))).toBe("4 of 5");
  });

  it("starts the next cart at its first question", async () => {
    const { again } = await show({ variant: "steps" });
    for (let i = 0; i < 4; i++) await press(button("Next"));
    await again({ before: { ...before, lines: before.lines.slice(1) } });
    expect(step()).toBe("Rye bread");
  });
});

describe("an order of 200 lines", () => {
  const many = (price: number): Cart => ({
    currency: "EUR",
    lines: Array.from({ length: 200 }, (_, i) => ({
      id: `p${i}`,
      name: `Product ${i}`,
      quantity: 1,
      price,
    })),
  });

  for (const variant of ["list", "receipt"] as const) {
    it(`renders only the row that was answered, in ${variant}`, async () => {
      // Every row reads its quantity's words once per render, so counting that counts rows.
      const seen: string[] = [];
      const cart = many(120);
      const lines = cart.lines.map((l) => ({
        ...l,
        get variant() {
          seen.push(l.id);
          return undefined;
        },
      }));
      render(
        <CartCheck
          variant={variant}
          before={many(100)}
          now={{ ...cart, lines }}
          onConfirm={vi.fn()}
          locale="en-US"
        />,
      );
      await frame();
      expect(parts("row")).toHaveLength(200);
      seen.length = 0;
      await press(button("Accept, Product 7"));
      expect(text(part("count"))).toBe("199 choices left");
      expect([...new Set(seen)]).toEqual(["p7"]);
    });
  }

  it("renders no row again for new objects with the same content", async () => {
    let reads = 0;
    const lines = many(120).lines.map((l) => ({
      ...l,
      get variant() {
        reads++;
        return undefined;
      },
    }));
    const { again } = await show({
      before: many(100),
      now: { ...many(120), lines },
      labels: { remove: "Leave out" },
    });
    reads = 0;
    await again({ before: many(100), now: many(120), labels: { remove: "Leave out" } });
    // Comparing the content reads each line once. Drawing the rows would read them again.
    expect(reads).toBe(200);
  });
});
