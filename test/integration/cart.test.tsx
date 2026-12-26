import { act, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartCheck, type CartVariant } from "../../src/cart";
import {
  type Answer,
  before,
  button,
  frame,
  later,
  loaves,
  milk,
  now,
  part,
  parts,
  press,
  props,
  row,
  settle,
  setUpCart,
  show,
  slow,
  tearDownCart,
  text,
} from "../helpers/cart";

beforeEach(setUpCart);
afterEach(() => {
  tearDownCart();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const variants: CartVariant[] = ["list", "receipt", "steps"];
const title = "Your cart has changed";
/** Only the milk differs, and it is cheaper: something to tell and nothing to ask. */
const cheaper = {
  now: { ...before, lines: before.lines.map((l) => (l.id === "milk" ? { ...l, price: 199 } : l)) },
};

describe("showing up", () => {
  it("renders nothing while nothing changed", async () => {
    const { again } = await show({ now: undefined });
    expect(document.querySelector("[data-widgo-ct]")).toBeNull();
    await again({ now: before });
    expect(document.querySelector("[data-widgo-ct]")).toBeNull();
    await again({ now });
    expect(part("panel")).not.toBeNull();
  });

  it("opens as a named modal dialog and takes focus", async () => {
    await show();
    const dialog = screen.getByRole("dialog", { name: title });
    expect(dialog).toBe(part("panel"));
    expect(dialog.getAttribute("data-state")).toBe("open");
    expect(document.activeElement).toBe(dialog);
    expect(text(part("text"))).toBe(
      "The shop has other prices or stock now. Nothing is ordered yet.",
    );
  });

  for (const variant of variants) {
    for (const placement of ["dialog", "inline"] as const) {
      it(`shows ${variant} as ${placement}, under StrictMode too`, async () => {
        await show({ variant, placement, replacements: () => loaves }, true);
        const root = document.querySelector("[data-widgo-ct]") as HTMLElement;
        expect(root.dataset.variant).toBe(variant);
        expect(root.dataset.placement).toBe(placement);
        expect(part("panel").tagName).toBe(placement === "dialog" ? "DIALOG" : "SECTION");
        expect(part("panel").getAttribute("data-state")).toBe("open");
        expect(text(part("count"))).toBe("4 choices left");
        expect(!!screen.queryByRole("button", { name: "Close" })).toBe(placement === "dialog");
      });
    }
  }

  it("inline is a named region that leaves focus alone and is announced", async () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await show({ placement: "inline" });
    expect(screen.getByRole("region", { name: title })).toBe(part("panel"));
    expect(document.activeElement).toBe(field);
    expect(part("note").getAttribute("aria-live")).toBe("polite");
    expect(text(part("note"))).toBe(title);
  });

  it("passes on the theme, the class and unstyled", async () => {
    await show({ theme: "dark", className: "mine", unstyled: true });
    const root = document.querySelector("[data-widgo-ct]") as HTMLElement;
    expect(root.dataset.theme).toBe("dark");
    expect(root.className).toBe("mine");
    expect(root.dataset.styled).toBe("false");
  });
});

describe("confirming", () => {
  it("is blocked while choices are left: says how many and goes to the first", async () => {
    const onConfirm = vi.fn();
    await show({ onConfirm });
    const confirm = button("Confirm order");
    expect(confirm.getAttribute("aria-disabled")).toBe("true");
    const described = confirm.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(described.map((id) => text(document.getElementById(id)))).toEqual([
      "4 choices left",
      "€6.99 less than before",
    ]);
    expect(part("count").getAttribute("role")).toBe("status");
    await press(button("Accept, Oat milk 1 l"));
    expect(text(part("count"))).toBe("3 choices left");
    const said = part("count").firstElementChild;
    await press(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("Remove, Rye bread"));
    // The same words in a new element, so they are read out again.
    expect(part("count").firstElementChild).not.toBe(said);
  });

  it("hands over the order as agreed, then closes", async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    const onCancel = vi.fn();
    await show({ onConfirm, onOpenChange, onCancel });
    await settle();
    expect(text(part("count"))).toBe("All settled");
    expect(button("Confirm order").hasAttribute("aria-disabled")).toBe(false);
    await press(button("Confirm order"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0]?.[0]).toMatchObject({
      currency: "EUR",
      lines: [
        { id: "milk", price: 239 },
        { id: "eggs", quantity: 1 },
        { id: "jam" },
        { id: "tea" },
      ],
      removed: [{ id: "bread" }],
      total: 2745,
    });
    expect(part("panel")).toBeNull();
    expect(onOpenChange.mock.calls).toEqual([[false]]);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("needs only a look when there is nothing to ask", async () => {
    const onConfirm = vi.fn();
    await show({ ...cheaper, onConfirm });
    expect(text(part("count"))).toBe("All settled");
    await press(button("Confirm order"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows that it is under way, once, with the choices locked", async () => {
    const { fn, done } = slow<Answer>();
    await show({ onConfirm: fn });
    await settle();
    fireEvent.click(button("Confirm order"));
    const busy = button("Confirming");
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(busy);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(button("Undo, Rye bread").closest("fieldset")?.disabled).toBe(true);
    expect(busy.closest("fieldset")).toBeNull();
    await done(undefined);
    expect(part("panel")).toBeNull();
  });

  it("keeps the choices when it fails, says so, and tries again", async () => {
    const { fn, done, fail } = slow<Answer>();
    await show({ onConfirm: fn });
    await settle();
    fireEvent.click(button("Confirm order"));
    expect(text(part("note"))).toBe("");
    await fail();
    expect(text(part("note"))).toBe("That didn't go through. Your choices are still here.");
    expect(text(row("Rye bread"))).toContain("Removed");
    fireEvent.click(button("Try again"));
    await done(undefined);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(part("panel")).toBeNull();
  });

  it("comes back if it was closed on the way and then fails", async () => {
    const { fn, fail } = slow<Answer>();
    const onOpenChange = vi.fn();
    const onCancel = vi.fn();
    await show({ ...cheaper, onConfirm: fn, onOpenChange, onCancel });
    fireEvent.click(button("Confirm order"));
    fireEvent.click(button("Close"));
    await frame();
    expect(part("panel")).toBeNull();
    // The order is on its way: nothing was cancelled.
    expect(onCancel).not.toHaveBeenCalled();
    await fail();
    await frame();
    expect(part("panel")).not.toBeNull();
    expect(onOpenChange.mock.calls).toEqual([[false], [true]]);
  });

  it("copes with being unmounted while it runs", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fn, done } = slow<Answer>();
    const { unmount } = await show({ ...cheaper, onConfirm: fn });
    fireEvent.click(button("Confirm order"));
    unmount();
    await done({ now });
    expect(error).not.toHaveBeenCalled();
  });
});

describe("a cart that changed again", () => {
  it("keeps the choices that still apply and names what to look at", async () => {
    const { fn, done } = slow<Answer>();
    await show({ onConfirm: fn });
    await settle();
    fireEvent.click(button("Confirm order"));
    await done({ now: later({ milk: { price: 259 } }) });
    expect(text(part("note"))).toBe("This changed again. Please look at Oat milk.");
    expect(text(part("count"))).toBe("1 choice left");
    expect(parts("new").map((el) => text(el.closest("li")))).toHaveLength(1);
    expect(text(row("Oat milk"))).toContain("New");
    expect(text(row("Eggs"))).toContain("Accepted");
    expect(text(row("Rye bread"))).toContain("Removed");
  });

  it("counts them once a list of names would be too long to follow", async () => {
    const { again } = await show();
    await again({
      now: {
        ...later({ milk: { price: 1 }, eggs: { price: 1 }, jam: { price: 1 } }),
        fees: [{ id: "delivery", name: "Delivery", amount: 1 }],
      },
    });
    expect(text(part("note"))).toBe("This changed again. Please look at 4 lines.");
  });

  it("says so when every choice still applies", async () => {
    const { again } = await show();
    await settle();
    await again({ now: { ...now, lines: now.lines.filter((l) => l.id !== "tea") } });
    await press(button("Remove, Green tea"));
    await again({ now: { ...now, lines: now.lines.filter((l) => l.id !== "tea"), total: 5 } });
    expect(text(part("note"))).toBe("This changed again. Your choices still apply.");
  });

  it("keeps focus inside when the focused row is gone", async () => {
    const { again } = await show();
    button("Remove, Rye bread").focus();
    await again({
      now: { ...now, lines: [...now.lines, { ...before.lines[1], price: 420 }] as never },
    });
    expect(row("Rye bread")).toBeNull();
    expect(document.activeElement).toBe(part("panel"));
  });

  it("shows the new currency on rows whose numbers are the same", async () => {
    const { again } = await show({ now: { ...now, currency: "USD" } });
    expect(text(row("Oat milk"))).toContain("$7.17");
    await again({ now: { ...now, currency: "GBP" } });
    expect(text(row("Oat milk"))).toContain("£7.17");
    expect(text(row("Oat milk"))).toContain("Now in GBP");
  });
});

describe("the total", () => {
  it("is there with the difference, and follows every choice", async () => {
    await show();
    expect(text(part("total"))).toBe("Total €27.45 €6.99 less than before");
    await press(button("Remove, Oat milk 1 l"));
    expect(text(part("total"))).toBe("Total €20.28 €14.16 less than before");
  });

  it("says more, and the same, in words", async () => {
    const dear = { ...before, lines: [{ ...milk, price: 300 }, ...before.lines.slice(1)] };
    const { again } = await show({ now: dear });
    expect(text(part("total"))).toContain("€2.43 more than before");
    await again({
      now: {
        ...before,
        lines: before.lines.map((l) =>
          l.id === "bread" ? { ...l, price: 430 } : l.id === "tea" ? { ...l, price: 640 } : l,
        ),
      },
    });
    expect(text(part("total"))).toContain("Same as before");
  });

  it("shows both, and no difference, across currencies", async () => {
    await show({ now: { ...now, currency: "USD" } });
    expect(text(part("total"))).toBe("Total $27.45 €34.44 before");
  });

  it("is announced once it has been still for a moment, and not on opening", async () => {
    await show();
    vi.useFakeTimers();
    const said = part("said");
    expect(said.getAttribute("aria-live")).toBe("polite");
    fireEvent.click(button("Remove, Oat milk 1 l"));
    act(() => void vi.advanceTimersByTime(400));
    fireEvent.click(button("Remove, Eggs"));
    act(() => void vi.advanceTimersByTime(400));
    expect(text(said)).toBe("");
    act(() => void vi.advanceTimersByTime(100));
    expect(text(said)).toBe("Total €16.39 €18.05 less than before");
    fireEvent.click(button("Undo, Eggs"));
    fireEvent.click(button("Remove, Eggs"));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is the host's where there is one: the last stays, dimmed, while the next is on its way", async () => {
    const { fn, done } = slow<number>();
    const onConfirm = vi.fn();
    await show({
      before: { ...before, total: 4000 },
      now: { ...now, total: 3300 },
      getTotal: fn,
      onConfirm,
    });
    expect(text(part("total"))).toBe("Total €33.00 €7.00 less than before");
    await settle();
    expect(fn).not.toHaveBeenCalled();
    await press(button("Undo, Eggs"));
    await press(button("Remove, Eggs"));
    expect(part("total").dataset.status).toBe("pending");
    expect(text(part("total"))).toBe("Total €33.00 Updating the total");
    expect(text(part("count"))).toBe("");
    const confirm = button("Confirm order");
    expect(confirm.getAttribute("aria-disabled")).toBe("true");
    await press(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    await done(2950);
    expect(text(part("total"))).toBe("Total €29.50 €10.50 less than before");
    await press(button("Confirm order"));
    expect(onConfirm.mock.calls[0]?.[0]).toMatchObject({ total: 2950 });
  });

  it("can be asked for again when it fails, and Confirm leads there", async () => {
    const { fn, done, fail } = slow<number>();
    await show({ ...cheaper, getTotal: fn });
    expect(text(part("total"))).toBe("Total Updating the total");
    await fail();
    expect(text(part("total"))).toContain("The total didn't load.");
    await press(button("Confirm order"));
    expect(document.activeElement).toBe(button("Try again"));
    await press(button("Try again"));
    expect(fn).toHaveBeenCalledTimes(2);
    await done(1234);
    expect(text(part("total"))).toContain("€12.34");
    // The button went with the failure; focus stays where it stood.
    expect(document.activeElement).toBe(part("total"));
  });

  it("is left to the payment page rather than guessed", async () => {
    await show({ now: { ...now, total: 3300 } });
    await settle();
    await press(button("Undo, Eggs"));
    await press(button("Remove, Eggs"));
    expect(text(part("total"))).toBe("Total Shown at payment");
    expect(button("Confirm order").hasAttribute("aria-disabled")).toBe(false);
  });
});

describe("an order with nothing left", () => {
  const one = { before: { currency: "EUR", lines: [milk] }, now: { currency: "EUR", lines: [] } };

  it("says so in place of a total and leads back to the shop", async () => {
    const onEmpty = vi.fn();
    const onConfirm = vi.fn();
    await show({ ...one, onEmpty, onConfirm });
    expect(text(part("total"))).toBe("There's nothing left in this order");
    expect(screen.queryByRole("button", { name: "Confirm order" })).toBeNull();
    expect(text(part("count"))).toBe("");
    await press(button("Back to the shop"));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onEmpty.mock.calls[0]?.[0]).toMatchObject({ lines: [], removed: [{ id: "milk" }] });
    expect(part("panel")).toBeNull();
  });

  it("has no button of its own without `onEmpty`", async () => {
    await show(one);
    expect(part("confirm")).toBeNull();
    expect(button("Back to cart")).toBeTruthy();
  });

  it("can still be undone", async () => {
    await show({
      before: { currency: "EUR", lines: [milk] },
      now: { currency: "EUR", lines: [{ ...milk, price: 300 }] },
      onEmpty: vi.fn(),
    });
    await press(button("Remove, Oat milk 1 l"));
    expect(text(part("total"))).toBe("There's nothing left in this order");
    await press(button("Undo, Oat milk 1 l"));
    expect(text(part("total"))).toContain("€9.00");
  });
});

describe("closing", () => {
  it("by Escape, the button or Back to cart hands the order so far to the host", async () => {
    for (const close of [
      () => fireEvent.keyDown(part("panel"), { key: "Escape" }),
      () => fireEvent.click(button("Close")),
      () => fireEvent.click(button("Back to cart")),
      () => fireEvent(part("panel"), new Event("cancel", { cancelable: true })),
    ]) {
      const onCancel = vi.fn();
      const onOpenChange = vi.fn();
      const opener = document.createElement("button");
      document.body.append(opener);
      opener.focus();
      const { unmount } = await show({ onCancel, onOpenChange });
      await press(button("Remove, Eggs"));
      act(() => void close());
      await frame();
      expect(part("panel")).toBeNull();
      expect(onCancel.mock.calls).toEqual([
        [expect.objectContaining({ removed: [before.lines[1], before.lines[2]] })],
      ]);
      expect(onOpenChange.mock.calls).toEqual([[false]]);
      expect(document.activeElement).toBe(opener);
      unmount();
    }
  });

  it("isn't done by a press on the backdrop", async () => {
    await show();
    fireEvent.click(part("panel"), { clientX: 1, clientY: 1 });
    expect(part("panel").getAttribute("data-state")).toBe("open");
  });

  it("stays closed for this cart, and opens for the next", async () => {
    const { again } = await show();
    fireEvent.click(button("Close"));
    await again({ now: later({ milk: { price: 250 } }) });
    expect(part("panel")).toBeNull();
    await again({ before: { ...before, lines: before.lines.slice(1) } });
    expect(part("panel")).not.toBeNull();
  });

  it("follows `open`, and keeps the choices while hidden", async () => {
    const onOpenChange = vi.fn();
    const { again } = await show({ open: true, onOpenChange });
    await press(button("Remove, Eggs"));
    fireEvent.click(button("Close"));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(part("panel").getAttribute("data-state")).toBe("open");
    await again({ open: false });
    expect(part("panel")).toBeNull();
    await again({ open: true });
    expect(text(part("count"))).toBe("3 choices left");
  });

  it("keeps its content on the way out when the cart is back as it was", async () => {
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      transitionDuration: "0.2s",
    } as CSSStyleDeclaration);
    const { again } = await show();
    await again({ now: before });
    expect(part("panel").getAttribute("data-state")).toBe("closed");
    expect(parts("row")).toHaveLength(5);
    act(() => void part("panel").dispatchEvent(new Event("transitionend")));
    expect(part("panel")).toBeNull();
  });
});

describe("labels", () => {
  it("can all be replaced", async () => {
    await show({
      locale: "de",
      labels: {
        title: "Dein Warenkorb hat sich geändert",
        left: { one: "Noch {count} Entscheidung", other: "Noch {count} Entscheidungen" },
        gone: "Ausverkauft",
        remove: "Entfernen",
      },
    });
    expect(screen.getByRole("dialog", { name: "Dein Warenkorb hat sich geändert" })).toBeTruthy();
    expect(text(part("count"))).toBe("Noch 4 Entscheidungen");
    expect(text(row("Rye bread"))).toContain("Ausverkauft");
    expect(text(part("total"))).toContain("27,45 €");
    expect(button("Entfernen, Rye bread")).toBeTruthy();
  });
});

describe("server rendering", () => {
  it("renders nothing on the server and opens after hydration without a mismatch", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const recoverable = vi.fn();
    const getTotal = vi.fn(() => 5);
    const app = () => <CartCheck {...props({ getTotal })} />;
    const container = document.createElement("div");
    expect(renderToString(app())).toBe("");
    expect(getTotal).not.toHaveBeenCalled();
    document.body.append(container);
    const root = await act(async () =>
      hydrateRoot(container, app(), { onRecoverableError: recoverable }),
    );
    await frame();
    expect(part("panel").getAttribute("data-state")).toBe("open");
    expect(error).not.toHaveBeenCalled();
    expect(recoverable).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});

describe("idle", () => {
  it("adds no listeners or timers to the page, open or closed", async () => {
    const spies = [
      vi.spyOn(window, "addEventListener"),
      vi.spyOn(document, "addEventListener"),
      vi.spyOn(globalThis, "setInterval"),
    ];
    render(<CartCheck {...props()} />);
    // React itself adds listeners to its container, never to these two.
    const added = spies.flatMap((s) => s.mock.calls.map(([type]) => type));
    expect(added.filter((t) => t !== "error" && t !== "selectionchange")).toEqual([]);
    await frame();
  });
});
