import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { vi } from "vitest";
import {
  type Cart,
  type CartAnswer,
  CartCheck,
  type CartCheckProps,
  type CartLine,
  type CartOffer,
} from "../../src/cart";

export const milk: CartLine = {
  id: "milk",
  name: "Oat milk",
  variant: "1 l",
  quantity: 3,
  price: 219,
  image: "https://shop.example/milk.jpg",
  href: "https://shop.example/milk",
};
export const bread: CartLine = { id: "bread", name: "Rye bread", quantity: 1, price: 420 };
export const eggs: CartLine = { id: "eggs", name: "Eggs", quantity: 2, price: 389 };
export const jam: CartLine = { id: "jam", name: "Plum jam", quantity: 1, price: 549 };
export const tea: CartLine = { id: "tea", name: "Green tea", quantity: 1, price: 650 };
const delivery = { id: "delivery", name: "Delivery", amount: 390 };

/** €34.44 */
export const before: Cart = {
  currency: "EUR",
  lines: [milk, bread, eggs, jam, tea],
  fees: [delivery],
};
/**
 * Milk is dearer, the bread sold out, one egg box is left and delivery costs more: four
 * questions. The jam is cheaper, which is only told, and the tea is as it was. €27.45.
 */
export const now: Cart = {
  currency: "EUR",
  lines: [{ ...milk, price: 239 }, { ...eggs, quantity: 1 }, { ...jam, price: 499 }, tea],
  fees: [{ ...delivery, amount: 490 }],
};
/** `now` with other lines in it. */
export const later = (change: Partial<Record<string, Partial<CartLine>>>): Cart => ({
  ...now,
  lines: now.lines.map((l) => ({ ...l, ...change[l.id] })),
});

export const loaves: CartOffer[] = [
  { id: "spelt", name: "Spelt bread", price: 450 },
  { id: "toast", name: "Toast", variant: "500 g", price: 199 },
  { id: "wheat", name: "Wheat bread", price: 420 },
];

export type Props = Partial<CartCheckProps>;
export const props = (more: Props = {}): CartCheckProps => ({
  before,
  now,
  onConfirm: vi.fn(),
  locale: "en-US",
  ...more,
});

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };

export function setUpCart(): void {
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
}

export function tearDownCart(): void {
  cleanup();
  Object.assign(proto, original);
  document.body.replaceChildren();
}

export const frame = (): Promise<void> =>
  act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));

/** Renders it and lets it open; `again` renders the same with other props. */
export async function show(
  more: Props = {},
  strict = false,
): Promise<{ again: (next: Props) => Promise<void>; unmount: () => void }> {
  const ui = (p: Props) => {
    const widget = <CartCheck {...props(p)} />;
    return strict ? <StrictMode>{widget}</StrictMode> : widget;
  };
  const view = render(ui(more));
  await frame();
  return {
    again: async (next) => {
      view.rerender(ui({ ...more, ...next }));
      await frame();
    },
    unmount: view.unmount,
  };
}

export const part = (name: string): HTMLElement =>
  document.querySelector(`[data-widgo-ct-${name}]`) as HTMLElement;
export const parts = (name: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(`[data-widgo-ct-${name}]`),
];
/** What is read out of an element: not the initial that stands in for a picture. */
export const text = (el: Element | null | undefined): string | undefined => {
  const copy = el?.cloneNode(true) as Element | undefined;
  for (const hidden of copy?.querySelectorAll("[aria-hidden]") ?? []) hidden.remove();
  return copy?.textContent?.replace(/\s+/g, " ").trim();
};
/** The row of a product, by its name. */
export const row = (name: string): HTMLElement =>
  parts("row").find((el) => text(el.querySelector("[data-widgo-ct-name]"))?.startsWith(name)) ??
  (null as never);

export const button = (name: string | RegExp): HTMLElement => screen.getByRole("button", { name });
export const press = async (el: HTMLElement): Promise<void> => {
  await act(async () => {
    fireEvent.click(el);
  });
};
/** Answers every question of the cart above. */
export const settle = async (): Promise<void> => {
  await press(button("Accept all prices and quantities"));
  await press(button("Remove, Rye bread"));
};

/** A promise the test finishes by hand. */
export function slow<T>(): {
  fn: ReturnType<typeof vi.fn<() => Promise<T>>>;
  done: (value: T) => Promise<void>;
  fail: () => Promise<void>;
} {
  let end: { resolve: (v: T) => void; reject: (e: Error) => void };
  const fn = vi.fn(
    () =>
      new Promise<T>((resolve, reject) => {
        end = { resolve, reject };
      }),
  );
  return {
    fn,
    done: (value) => act(async () => end.resolve(value)),
    fail: () => act(async () => end.reject(new Error("offline"))),
  };
}
export type Answer = CartAnswer | undefined;
