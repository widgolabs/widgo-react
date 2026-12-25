import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { vi } from "vitest";
import { Conflict, type ConflictField, type ConflictProps } from "../../src/conflict";

export type Contact = {
  name: string;
  phone: string | null;
  city: string;
  note: string;
  vip: boolean;
};
export const base: Contact = {
  name: "Ada Berg",
  phone: "555 0100",
  city: "Oslo",
  note: "Call before noon",
  vip: false,
};
/** Clashes on name, phone and note; the city is mine alone, vip theirs alone. */
export const mine: Contact = {
  ...base,
  name: "Ada M. Berg",
  phone: null,
  city: "Rome",
  note: "Call after noon",
};
export const theirs: Contact = {
  ...base,
  name: "Ada Bergen",
  phone: "555 0199",
  note: "Call before noon, ask for Ada",
  vip: true,
};
export const fields: ConflictField<Contact>[] = [
  { key: "name", label: "Name" },
  { key: "phone", label: "Phone" },
  { key: "city", label: "City" },
  { key: "note", label: "Notes", editable: true },
  { key: "vip", label: "VIP" },
];

export type Props = Partial<ConflictProps<Contact>>;
export const props = (more: Props = {}): ConflictProps<Contact> => ({
  base,
  mine,
  theirs,
  fields,
  onResolve: vi.fn(),
  locale: "en-US",
  ...more,
});

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };

export function setUpConflict(): void {
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
}

export function tearDownConflict(): void {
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
    const widget = <Conflict {...props(p)} />;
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
  document.querySelector(`[data-widgo-cf-${name}]`) as HTMLElement;
export const parts = (name: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(`[data-widgo-cf-${name}]`),
];
export const text = (el: Element | null | undefined): string | undefined =>
  el?.textContent?.replace(/\s+/g, " ").trim();

/** A save the test finishes by hand. */
export function slow(): {
  onResolve: ReturnType<typeof vi.fn<NonNullable<Props["onResolve"]>>>;
  done: (answer?: { theirs: Contact | null; author?: string }) => Promise<void>;
  fail: () => Promise<void>;
} {
  let settle: { resolve: (v?: never) => void; reject: (e: Error) => void };
  const onResolve = vi.fn(
    () =>
      new Promise<undefined>((resolve, reject) => {
        settle = { resolve: resolve as (v?: never) => void, reject };
      }),
  );
  return {
    onResolve,
    done: (answer) => act(async () => settle.resolve(answer as never)),
    fail: () => act(async () => settle.reject(new Error("offline"))),
  };
}
