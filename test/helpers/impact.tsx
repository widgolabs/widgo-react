import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { StrictMode } from "react";
import { vi } from "vitest";
import { Impact, type ImpactGroup, type ImpactProps } from "../../src/impact";

export const apollo = { id: "apollo", name: "Apollo" };
export const issues: ImpactGroup = {
  id: "issues",
  label: { one: "{count} issue", other: "{count} issues" },
  count: 2,
  effect: "deleted",
  items: [
    { id: "i1", label: "Fix the login", detail: "AP-1", href: "/issues/1" },
    { id: "i2", label: "Dark theme", children: [{ id: "i3", label: "Pick the greys" }] },
  ],
};
export const people: ImpactGroup = {
  id: "people",
  label: { one: "{count} person", other: "{count} people" },
  count: 4,
  effect: "loses-access",
};
export const links: ImpactGroup = {
  id: "links",
  label: { one: "{count} link", other: "{count} links" },
  count: 1,
  effect: "changed",
  note: "They will lead to an empty page.",
};
export const invoices: ImpactGroup = { id: "invoices", label: "Invoices", effect: "kept" };
export const movable: ImpactGroup = {
  ...issues,
  options: [
    { id: "delete", label: "Delete them" },
    {
      id: "move",
      label: "Move to…",
      targets: [
        { id: "borealis", label: "Borealis" },
        { id: "cassini", label: "Cassini" },
      ],
    },
  ],
};
export const stuck: ImpactGroup = {
  id: "payouts",
  label: "Payouts",
  effect: "deleted",
  blocking: { reason: "2 payouts are still on their way.", href: "/payouts", link: "See payouts" },
};
export const groups: ImpactGroup[] = [issues, invoices, people, links];

export type Props = Partial<ImpactProps>;
export const props = (more: Props = {}): ImpactProps => ({
  target: apollo,
  groups: more.load ? undefined : groups,
  onConfirm: vi.fn(),
  locale: "en-US",
  ...more,
});

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };

export function setUpImpact(): void {
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
}

export function tearDownImpact(): void {
  cleanup();
  vi.useRealTimers();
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
    const widget = <Impact {...props(p)} />;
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
  document.querySelector(`[data-widgo-im-${name}]`) as HTMLElement;
export const parts = (name: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(`[data-widgo-im-${name}]`),
];
export const text = (el: Element | null | undefined): string | undefined =>
  el?.textContent?.replace(/\s+/g, " ").trim();
export const press = (el: HTMLElement, init?: MouseEventInit): Promise<void> =>
  act(async () => {
    fireEvent.click(el, init);
  });

/** A handler the test finishes by hand, one call after the other. */
export function slow<T>(): {
  fn: ReturnType<typeof vi.fn<(...args: never[]) => Promise<T>>>;
  signals: AbortSignal[];
  done: (value: T, call?: number) => Promise<void>;
  fail: (call?: number) => Promise<void>;
} {
  const calls: { resolve: (v: T) => void; reject: (e: Error) => void }[] = [];
  const signals: AbortSignal[] = [];
  const fn = vi.fn((...args: never[]) => {
    const last = args[args.length - 1] as { signal?: AbortSignal } | undefined;
    if (last?.signal) signals.push(last.signal);
    return new Promise<T>((resolve, reject) => calls.push({ resolve, reject }));
  });
  const settle = (run: () => void) =>
    act(async () => {
      run();
      await Promise.resolve();
    });
  return {
    fn,
    signals,
    done: (value, call = calls.length - 1) => settle(() => calls[call]?.resolve(value)),
    fail: (call = calls.length - 1) => settle(() => calls[call]?.reject(new Error("offline"))),
  };
}
