import { act, cleanup } from "@testing-library/react";
import {
  forgetShelfStores,
  type ShelfEntry,
  type ShelfStore,
  shelfStore,
} from "../../src/core/shelf";

export const aria: ShelfEntry = {
  id: "aria",
  title: "Aria 14",
  image: "/aria.png",
  href: "/laptops/aria",
  fields: { price: "$999", weight: "1.2 kg", ram: 16 },
};
export const birch: ShelfEntry = {
  id: "birch",
  title: "Birch 13",
  image: "/birch.png",
  fields: { price: "$799", weight: "1.2 kg" },
};
export const cobalt: ShelfEntry = { id: "cobalt", title: "Cobalt 16", fields: { price: "$1,499" } };
export const dune: ShelfEntry = { id: "dune", title: "Dune 15" };
export const elm: ShelfEntry = { id: "elm", title: "Elm 12" };

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };
const originalMatchMedia = window.matchMedia;

/** What the media queries say; set before rendering. */
export const media: Record<string, boolean> = {};

export function setUpShelf(): void {
  localStorage.clear();
  forgetShelfStores();
  for (const key of Object.keys(media)) delete media[key];
  proto.show = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.showModal = proto.show;
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.matchMedia = ((query: string) => ({
    matches: media[query] ?? false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
}

export function tearDownShelf(): void {
  cleanup();
  Object.assign(proto, original);
  window.matchMedia = originalMatchMedia;
  history.replaceState(null, "", "/");
}

export const frame = (): Promise<void> =>
  act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
export const store = (key?: string | null): ShelfStore => shelfStore(key);
export const keep = (...entries: ShelfEntry[]): void =>
  act(() => {
    for (const e of entries) store().add(e);
  });
const one = (selector: string) => document.querySelector(selector) as HTMLElement;
export const root = (): HTMLElement => one("[data-widgo-sh]");
export const part = (name: string): HTMLElement => one(`[data-widgo-sh-${name}]`);
export const parts = (name: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(`[data-widgo-sh-${name}]`),
];
export const said = (): string | undefined =>
  one("[data-widgo-sh] > [aria-live]").textContent?.trim();

const pointer = (type: string, x: number, y: number, more: PointerEventInit) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    isPrimary: true,
    pointerId: 1,
    pointerType: "mouse",
    clientX: x,
    clientY: y,
    ...more,
  });

// Nothing is laid out in the tests, so the shelf is a point at 0,0: near it is on it.
export const ON = 10;
export const OFF = 400;

export const press = (el: Element, more: PointerEventInit = {}): void =>
  act(() => {
    el.dispatchEvent(pointer("pointerdown", 200, 200, more));
  });
export const move = (at: number, more: PointerEventInit = {}): void =>
  act(() => {
    window.dispatchEvent(pointer("pointermove", at, at, more));
  });
export const drop = (at: number, more: PointerEventInit = {}): void =>
  act(() => {
    window.dispatchEvent(pointer("pointerup", at, at, more));
  });
