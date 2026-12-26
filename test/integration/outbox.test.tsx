import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  conflicted,
  createOutbox,
  Outbox,
  type OutboxOptions,
  type OutboxProps,
  type OutboxStore,
  refused,
  useOutbox,
} from "../../src/outbox";
import { setLocks, setOnline, slow } from "../helpers/outbox";

let icons = 0;
vi.mock("../../src/react/icons", async (load) => {
  const real = await load<typeof import("../../src/react/icons")>();
  return {
    ...real,
    Icon: (props: Parameters<typeof real.Icon>[0]) => {
      icons++;
      return real.Icon(props);
    },
  };
});

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };
const originalMatchMedia = window.matchMedia;
let small = false;
let calls: string[] = [];
let outboxes: OutboxStore<unknown>[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  localStorage.clear();
  setLocks();
  small = false;
  calls = [];
  outboxes = [];
  icons = 0;
  for (const name of ["show", "showModal"] as const) {
    proto[name] = function (this: HTMLDialogElement) {
      calls.push(name);
      this.setAttribute("open", "");
    };
  }
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.matchMedia = ((media: string) => ({
    matches: small && media === "(max-width: 639px)",
    media,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  for (const outbox of outboxes) outbox.clear();
  // Nothing of ours is left ticking once it is unmounted and empty.
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  vi.restoreAllMocks();
  Object.assign(proto, original);
  window.matchMedia = originalMatchMedia;
  document.body.replaceChildren();
});

function make(options: Partial<OutboxOptions> = {}): OutboxStore {
  const outbox = createOutbox({ send: () => {}, ...options });
  outboxes.push(outbox);
  return outbox;
}
const never = () => new Promise<void>(() => {});
const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The state has held long enough to be shown and said. */
const calm = () => wait(600);

const root = () => document.querySelector("[data-widgo-ob]") as HTMLElement;
const part = (name: string) =>
  document.querySelector(`[data-widgo-ob-${name}]`) as HTMLElement | null;
const trigger = () => part("trigger") as HTMLElement;
const panel = () => part("panel") as HTMLElement;
const rows = () => [...document.querySelectorAll<HTMLElement>("[data-widgo-ob-item]")];
const texts = () => rows().map((r) => r.querySelector("[data-widgo-ob-detail]")?.textContent);
const said = () => root().querySelector(":scope > [aria-live]")?.textContent;
const button = (name: string, at = 0) => screen.getAllByRole("button", { name })[at] as HTMLElement;
const press = async (el: HTMLElement) => {
  el.focus();
  fireEvent.click(el);
  await wait(20);
};

const show = (outbox: OutboxStore, props: Partial<OutboxProps> = {}, strict = false) => {
  const ui = (p: Partial<OutboxProps>) => {
    const widget = <Outbox outbox={outbox} locale="en-US" {...p} />;
    return strict ? <StrictMode>{widget}</StrictMode> : widget;
  };
  const view = render(ui(props));
  return { ...view, again: (next: Partial<OutboxProps>) => view.rerender(ui(next)) };
};
/** Three changes: one the server refused, one in conflict, one that waits offline. */
async function mixed(props: Partial<OutboxProps> = {}, options: Partial<OutboxOptions> = {}) {
  const outbox = make({
    send: ({ payload }) => {
      if (payload === "bad") throw refused("The invoice is already paid.");
      if (payload === "both") throw conflicted();
      return never();
    },
    ...options,
  });
  outbox.add({ label: "Pay invoice", payload: "bad" });
  outbox.add({ label: "Edit client", payload: "both", key: "client" });
  await wait();
  setOnline(false);
  outbox.add({ label: "Add note", payload: "note", detail: "Ada Berg" });
  const view = show(outbox, props);
  await calm();
  return { outbox, view };
}

describe("Outbox, there and gone", () => {
  it.each(["pill", "bar"] as const)("%s shows nothing while nothing waits", async (variant) => {
    const outbox = make();
    show(outbox, { variant });
    await calm();
    expect(root().dataset.variant).toBe(variant);
    expect(trigger()).toBeNull();
    expect(said()).toBe("");
  });

  it("doesn't show or say a change that is sent at once", async () => {
    const outbox = make();
    show(outbox);
    act(() => void outbox.add({ label: "A", payload: 1 }));
    await wait(5_000);
    expect(trigger()).toBeNull();
    expect(said()).toBe("");
  });

  it("shows a slow one, says that all is sent, and leaves", async () => {
    const answer = slow();
    const outbox = make({ send: () => answer.promise });
    show(outbox);
    act(() => void outbox.add({ label: "A", payload: 1 }));
    expect(trigger()).toBeNull();
    await calm();
    expect(trigger().textContent).toBe("Sending 1 change");
    answer.done();
    await wait();
    expect(trigger().textContent).toBe("All sent");
    await calm();
    expect(said()).toBe("All sent");
    await wait(1_300);
    expect(trigger()).not.toBeNull();
    await wait(1_000);
    expect(trigger()).toBeNull();
  });

  it("doesn't say all sent when the last one was discarded", async () => {
    setOnline(false);
    const outbox = make();
    show(outbox);
    const id = outbox.add({ label: "A", payload: 1 });
    await calm();
    expect(trigger().textContent).toBe("1 change waiting");
    act(() => outbox.discard(id));
    expect(trigger().textContent).toBe("Nothing is waiting");
    await calm();
    expect(said()).toBe("");
    await calm();
    expect(trigger()).toBeNull();
  });

  it("stays while the keyboard is on it", async () => {
    setOnline(false);
    const outbox = make();
    show(outbox);
    const id = outbox.add({ label: "A", payload: 1 });
    await calm();
    act(() => trigger().focus());
    act(() => outbox.discard(id));
    await wait(5_000);
    expect(trigger()).not.toBeNull();
    act(() => trigger().blur());
    await wait(1_500);
    expect(trigger()).toBeNull();
  });

  it("comes back when a change arrives while it leaves", async () => {
    setOnline(false);
    const outbox = make();
    show(outbox);
    const id = outbox.add({ label: "A", payload: 1 });
    await calm();
    act(() => outbox.discard(id));
    await wait(500);
    act(() => void outbox.add({ label: "B", payload: 1 }));
    await wait(5_000);
    expect(trigger().textContent).toBe("1 change waiting");
    expect(trigger().hasAttribute("data-out")).toBe(false);
  });

  it("inline is always there, in few words", async () => {
    const answer = slow();
    const outbox = make({ send: () => answer.promise });
    show(outbox, { variant: "inline" });
    expect(trigger().textContent).toBe("Saved");
    expect(root().hasAttribute("data-position")).toBe(false);
    act(() => void outbox.add({ label: "A", payload: 1 }));
    expect(trigger().textContent).toBe("Saving");
    answer.fail(new TypeError("Failed to fetch"));
    await wait();
    expect(trigger().textContent).toBe("1 waiting");
    act(() => void outbox.add({ label: "B", payload: 1 }));
    expect(trigger().textContent).toBe("2 waiting");
  });

  it("inline says how many need somebody", async () => {
    await mixed({ variant: "inline" });
    expect(trigger().textContent).toBe("2 need you");
  });
});

describe("Outbox, read out", () => {
  it("says once that it is offline, once that it is back, once that all is sent", async () => {
    const seen: (string | null | undefined)[] = [];
    setOnline(false);
    const outbox = make({ send: () => new Promise<void>((r) => setTimeout(r, 400)) });
    show(outbox);
    const watch = new MutationObserver(() => seen.push(said()));
    watch.observe(root(), { subtree: true, childList: true, characterData: true });
    for (let i = 0; i < 8; i++) act(() => void outbox.add({ label: `${i}`, payload: i }));
    await wait(5_000);
    expect(said()).toBe("No connection. Your changes are waiting.");
    act(() => setOnline(true));
    await wait(600);
    expect(said()).toBe("The connection is back. Sending your changes.");
    await wait(5_000);
    expect(said()).toBe("All sent");
    watch.disconnect();
    expect([...new Set(seen.filter(Boolean))]).toHaveLength(3);
  });

  it("says what needs somebody, and again when a retry ends the same way", async () => {
    const { outbox } = await mixed();
    expect(said()).toBe("2 changes need you");
    act(() => setOnline(true));
    await press(trigger());
    await press(button("Retry"));
    expect(said()).toBe("");
    await calm();
    expect(outbox.getState().needs).toBe(2);
    expect(said()).toBe("2 changes need you");
  });

  it("doesn't claim that the connection is back when somebody only tries", async () => {
    const outbox = make({ send: () => Promise.reject(new TypeError("Failed to fetch")) });
    show(outbox);
    act(() => void outbox.add({ label: "A", payload: 1 }));
    await calm();
    expect(said()).toBe("No connection. Your changes are waiting.");
    await press(trigger());
    await press(button("Try now"));
    expect(said()).toBe("");
    await calm();
    expect(said()).toBe("No connection. Your changes are waiting.");
  });
});

describe("Outbox, the list", () => {
  it("puts what needs somebody first, with a reason and what can be done", async () => {
    await mixed({ onReview: () => {} });
    expect(trigger().textContent).toBe("2 changes need you");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().hasAttribute("aria-controls")).toBe(false);
    expect(panel()).toBeNull();
    await press(trigger());
    expect(trigger().getAttribute("aria-controls")).toBe(panel().id);
    expect(screen.getByRole("dialog", { name: "2 changes need you" })).toBe(panel());
    expect(rows().map((r) => r.dataset.status)).toEqual(["failed", "conflict", "waiting"]);
    expect(texts()).toEqual([
      "The invoice is already paid.",
      "Someone else changed this too.",
      "Ada Berg",
    ]);
    expect(rows().map((r) => r.querySelector("[data-widgo-sr]")?.textContent)).toEqual([
      "Not sent",
      "Changed elsewhere",
      "Waiting",
    ]);
    const names = rows().map((r) => [...r.querySelectorAll("button")].map((b) => b.textContent));
    expect(names).toEqual([["Retry", "Discard"], ["Review", "Discard"], []]);
    // Two buttons called "Discard" are told apart by what they belong to.
    const label = document.getElementById(button("Discard").getAttribute("aria-describedby") ?? "");
    expect(label?.textContent).toBe("Pay invoice");
    expect(part("note")?.textContent).toBe(
      "You're offline. Changes are sent once you're back. Keep this page open until they're sent.",
    );
  });

  it("says what one waits for behind another with its key", async () => {
    const { outbox } = await mixed();
    outbox.add({ label: "Edit client again", payload: 1, key: "client", detail: "Phone" });
    await press(trigger());
    expect(texts()[3]).toBe("Waits for the change before it");
    // Without `onReview` there is nothing to review with.
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
  });

  it("says that they are kept, when they are", async () => {
    await mixed({}, { storageKey: "app" });
    await press(trigger());
    expect(part("note")?.textContent).toMatch(/Kept on this device/);
  });

  it("says that nothing is waiting", async () => {
    show(make(), { variant: "inline" });
    await press(trigger());
    expect(screen.getByRole("dialog", { name: "Nothing is waiting" })).toBeTruthy();
    expect(part("list")).toBeNull();
    expect(part("note")).toBeNull();
  });

  it("lists the first ones and counts the rest", async () => {
    setOnline(false);
    const outbox = make();
    for (let i = 0; i < 1_300; i++) outbox.add({ label: `Change ${i}`, payload: i });
    show(outbox, { defaultOpen: true });
    await wait(20);
    expect(rows()).toHaveLength(50);
    expect(part("more")?.textContent).toBe("and 1,250 more");
    expect(trigger().textContent).toBe("1,300 changes waiting");
  });

  it("takes every word from labels, with plural forms by locale", async () => {
    const { view } = await mixed({
      locale: "pl",
      labels: {
        needs: { one: "{count} zmiana", few: "{count} zmiany", other: "{count} zmian" },
        retry: "Ponów",
        failedReason: "x",
      },
    });
    expect(trigger().textContent).toBe("2 zmiany");
    view.again({ labels: { needs: "{count} $& !" } });
    expect(trigger().textContent).toBe("2 $& !");
  });

  it("renders one row and the summary when one of 200 changes", async () => {
    setOnline(false);
    const outbox = make();
    const ids = Array.from({ length: 200 }, (_, i) => outbox.add({ label: `${i}`, payload: i }));
    const view = show(outbox, { defaultOpen: true, max: 200, labels: { retry: "Again" } });
    await calm();
    expect(rows()).toHaveLength(200);
    icons = 0;
    // The same words in a new object are the same words.
    view.again({ defaultOpen: true, max: 200, labels: { retry: "Again" } });
    expect(icons).toBe(1);
    icons = 0;
    act(() => outbox.discard(ids[100] as string));
    expect(rows()).toHaveLength(199);
    // The trigger's own.
    expect(icons).toBe(1);
  });

  it("renders one row and the summary when one of 200 is sent", async () => {
    const outbox = make({ send: never, limit: 1 });
    for (let i = 0; i < 200; i++) outbox.add({ label: `${i}`, payload: i });
    show(outbox, { defaultOpen: true, max: 200 });
    icons = 0;
    await wait(1);
    // The first goes from waiting to sending.
    expect(rows()[0]?.dataset.status).toBe("sending");
    expect(icons).toBeLessThanOrEqual(4);
  });
});

describe("Outbox, settling", () => {
  it("retries one, and moves on to the next", async () => {
    const { outbox } = await mixed();
    await press(trigger());
    await press(button("Retry"));
    expect(outbox.getState().needs).toBe(1);
    expect(document.activeElement).toBe(rows()[0]?.querySelector("button"));
    expect(rows()[0]?.dataset.status).toBe("conflict");
  });

  it("asks in the row before it discards, and can keep", async () => {
    const onDiscard = vi.fn();
    const { outbox } = await mixed({}, { onDiscard });
    await press(trigger());
    await press(button("Discard"));
    expect(texts()[0]).toBe("Discard this change?");
    expect(calls).toEqual(["show"]);
    // Where "Discard" was, so pressing twice does no harm.
    expect(document.activeElement).toBe(button("Keep"));
    await press(button("Keep"));
    expect(document.activeElement).toBe(button("Discard"));
    expect(outbox.getState().items).toHaveLength(3);
    await press(button("Discard"));
    await press(button("Discard"));
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(rows().map((r) => r.dataset.status)).toEqual(["conflict", "waiting"]);
    expect(document.activeElement).toBe(button("Discard"));
  });

  it("asks about one at a time, and Escape only takes back the question", async () => {
    await mixed();
    await press(trigger());
    await press(button("Discard", 0));
    await press(button("Discard", 1));
    expect(texts().slice(0, 2)).toEqual(["The invoice is already paid.", "Discard this change?"]);
    fireEvent.keyDown(panel(), { key: "Escape" });
    await wait(20);
    expect(texts()[1]).toBe("Someone else changed this too.");
    expect(document.activeElement).toBe(button("Discard", 1));
    expect(root().dataset.state).toBe("open");
    fireEvent.keyDown(panel(), { key: "Escape" });
    await wait(20);
    expect(root().dataset.state).toBe("closed");
    expect(document.activeElement).toBe(trigger());
  });

  it("retries all that failed with one button, and gives focus to the list", async () => {
    const send = vi.fn(() => {
      throw refused();
    });
    const outbox = make({ send });
    for (const label of ["A", "B"]) outbox.add({ label, payload: 1 });
    show(outbox, { defaultOpen: true });
    await wait(20);
    expect(texts()).toEqual(["This couldn't be sent.", "This couldn't be sent."]);
    send.mockImplementation(never as never);
    await press(button("Retry all"));
    expect(outbox.getState().needs).toBe(0);
    expect(send).toHaveBeenCalledTimes(4);
    expect(screen.queryByRole("button", { name: "Retry all" })).toBeNull();
    expect(document.activeElement).toBe(panel());
  });

  it("keeps focus in the list when the button that had it goes by itself", async () => {
    let up = false;
    const outbox = make({
      send: () => (up ? never() : Promise.reject(new TypeError("Failed to fetch"))),
    });
    outbox.add({ label: "A", payload: 1 });
    outbox.add({ label: "B", payload: 1 });
    show(outbox, { defaultOpen: true });
    await calm();
    act(() => button("Try now").focus());
    up = true;
    act(() => outbox.clear());
    expect(document.activeElement).toBe(panel());
  });

  it("closes the list before it hands a conflict over", async () => {
    let open: string | undefined;
    const onReview = vi.fn(() => {
      open = root().dataset.state;
    });
    const { outbox } = await mixed({ onReview });
    await press(trigger());
    act(() => button("Review").focus());
    fireEvent.click(button("Review"));
    expect(onReview).toHaveBeenCalledWith(outbox.getState().items[1]);
    expect(open).toBe("open");
    expect(root().dataset.state).toBe("closed");
    // So what opens next has a place to give focus back to.
    expect(document.activeElement).toBe(trigger());
  });
});

describe("Outbox, open and closed", () => {
  it("opens beside the page and closes with a press anywhere else", async () => {
    const onOpenChange = vi.fn();
    await mixed({ onOpenChange });
    await press(trigger());
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(calls).toEqual(["show"]);
    expect(document.activeElement).toBe(panel());
    fireEvent.pointerDown(panel());
    expect(root().dataset.state).toBe("open");
    fireEvent.pointerDown(document.body);
    expect(root().dataset.state).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await wait(500);
    expect(panel()).toBeNull();
  });

  it("the bar stays open, also on a phone, until it is closed", async () => {
    small = true;
    await mixed({ variant: "bar", position: "top" });
    expect(root().dataset.position).toBe("top");
    await press(trigger());
    expect(calls).toEqual(["show"]);
    // It says what the list is, and closes it: neither is there twice.
    expect(screen.getByRole("dialog", { name: "2 changes need you" })).toBe(panel());
    expect(part("title")?.hasAttribute("data-widgo-sr")).toBe(true);
    expect(part("close")).toBeNull();
    fireEvent.pointerDown(document.body);
    expect(root().dataset.state).toBe("open");
    await press(trigger());
    expect(root().dataset.state).toBe("closed");
  });

  it.each(["pill", "inline"] as const)("%s is a modal sheet on a phone", async (variant) => {
    small = true;
    await mixed({ variant });
    await press(trigger());
    expect(calls).toEqual(["showModal"]);
    expect(root().hasAttribute("data-sheet")).toBe(true);
    // The page behind a modal can't be heard, so there is one inside as well.
    expect(panel().querySelector("[aria-live]")).not.toBeNull();
    panel().getBoundingClientRect = () => ({ top: 200 }) as DOMRect;
    fireEvent.click(panel(), { clientY: 300 });
    expect(root().dataset.state).toBe("open");
    fireEvent.click(panel(), { clientY: 100 });
    expect(root().dataset.state).toBe("closed");
    await wait(500);
    expect(root().hasAttribute("data-sheet")).toBe(false);
  });

  it("closes on the dialog's cancel and with its button", async () => {
    await mixed({ defaultOpen: true });
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(panel(), cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(root().dataset.state).toBe("closed");
    await press(trigger());
    await press(button("Close"));
    expect(root().dataset.state).toBe("closed");
  });

  it("can be opened again while it closes", async () => {
    await mixed();
    await press(trigger());
    fireEvent.click(trigger());
    fireEvent.click(trigger());
    await wait(1_000);
    expect(root().dataset.state).toBe("open");
    expect(panel().dataset.state).toBe("open");
  });

  it("follows a controlled open", async () => {
    const onOpenChange = vi.fn();
    const outbox = make();
    const view = show(outbox, { open: false, onOpenChange });
    expect(trigger()).toBeNull();
    view.again({ open: true, onOpenChange });
    await wait(20);
    expect(panel().dataset.state).toBe("open");
    await press(button("Close"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(root().dataset.state).toBe("open");
    view.again({ open: false, onOpenChange });
    await wait(3_000);
    expect(panel()).toBeNull();
    // Focus went back to it, and it never goes from under that.
    expect(document.activeElement).toBe(trigger());
    act(() => trigger().blur());
    await wait(3_000);
    expect(trigger()).toBeNull();
  });

  it("places the popover of inline where there is room, and once per resize", async () => {
    await mixed({ variant: "inline" });
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    root().getBoundingClientRect = () =>
      ({ top: innerHeight - 40, bottom: innerHeight - 8, left: -50, right: 0 }) as DOMRect;
    await press(trigger());
    expect(panel().dataset.side).toBe("top");
    expect(panel().style.getPropertyValue("--widgo-ob-x")).toBe("62px");
    const width = 380;
    const page = document.documentElement;
    Object.defineProperty(page, "clientWidth", { configurable: true, value: 1000 });
    Object.defineProperty(panel(), "offsetWidth", { value: width });
    const at = (left: number, dir = "") => {
      panel().style.direction = dir;
      root().getBoundingClientRect = () =>
        ({ top: 10, bottom: 42, left, right: left + 60 }) as DOMRect;
      window.dispatchEvent(new Event("resize"));
      return left + Number.parseFloat(panel().style.getPropertyValue("--widgo-ob-x"));
    };
    // From the button's start, or from its end when that doesn't fit, or just in the window.
    expect(at(100)).toBe(100);
    expect(at(700)).toBe(760 - width);
    expect(at(930)).toBe(1000 - 12 - width);
    expect(at(700, "rtl")).toBe(760 - width);
    expect(at(100, "rtl")).toBe(100);
    expect(at(0, "rtl")).toBe(12);
    Reflect.deleteProperty(page, "clientWidth");
    expect(panel().dataset.side).toBe("bottom");
    await press(trigger());
    const of = (spy: typeof add) => spy.mock.calls.filter(([type]) => type === "resize").length;
    expect(of(add)).toBe(1);
    expect(of(remove as unknown as typeof add)).toBe(1);
  });
});

describe("Outbox, in a page", () => {
  it("keeps the popover of inline at its button when the words there change", async () => {
    setOnline(false);
    const outbox = make();
    show(outbox, { variant: "inline", defaultOpen: true });
    const left = () => panel().style.getPropertyValue("--widgo-ob-x");
    root().getBoundingClientRect = () => ({ top: 10, bottom: 42, left: 5, right: 60 }) as DOMRect;
    act(() => void outbox.add({ label: "A", payload: 1 }));
    expect(trigger().textContent).toBe("1 waiting");
    expect(left()).toBe("7px");
    // The page shows the change as well, and moves the button with it.
    root().getBoundingClientRect = () => ({ top: 10, bottom: 42, left: 9, right: 60 }) as DOMRect;
    act(() => void outbox.add({ label: "A", payload: 1, key: "a" }));
    root().getBoundingClientRect = () => ({ top: 10, bottom: 42, left: 4, right: 60 }) as DOMRect;
    act(() => void outbox.add({ label: "B", payload: 2, key: "a", replace: true }));
    expect(trigger().textContent).toBe("2 waiting");
    expect(left()).toBe("8px");
  });

  it("passes theme, class and unstyled through", async () => {
    show(make(), { theme: "dark", className: "mine", unstyled: true, position: "start" });
    expect(root().className).toBe("mine");
    expect(root().dataset).toMatchObject({ styled: "false", theme: "dark", position: "start" });
  });

  it("starts from nothing on the server and catches up without a mismatch", async () => {
    setOnline(false);
    const outbox = make({ storageKey: "app" });
    outbox.add({ label: "A", payload: 1 });
    const ui = (
      <>
        <Outbox outbox={outbox} />
        <Outbox outbox={outbox} variant="inline" />
      </>
    );
    const html = renderToString(ui);
    expect(html).toContain("Saved");
    expect(html).not.toContain("waiting");
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = html;
    const onRecoverableError = vi.fn();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let app: Root | undefined;
    await act(async () => {
      app = hydrateRoot(host, ui, { onRecoverableError });
    });
    await calm();
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(host.textContent).toContain("1 change waiting");
    act(() => app?.unmount());
  });

  it("works in strict mode", async () => {
    setOnline(false);
    const outbox = make();
    show(outbox, { defaultOpen: true }, true);
    act(() => void outbox.add({ label: "A", payload: 1 }));
    await calm();
    expect(rows()).toHaveLength(1);
    expect(said()).toBe("No connection. Your changes are waiting.");
    act(() => setOnline(true));
    await wait(5_000);
    expect(said()).toBe("All sent");
    expect(panel().dataset.state).toBe("open");
  });

  it("goes in the middle of a send without a word, and the outbox carries on", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const answer = slow();
    const outbox = make({ send: () => answer.promise });
    const view = show(outbox, { defaultOpen: true });
    act(() => void outbox.add({ label: "A", payload: 1 }));
    await calm();
    view.unmount();
    answer.done();
    await vi.advanceTimersByTimeAsync(10);
    expect(outbox.getState().status).toBe("empty");
    expect(error).not.toHaveBeenCalled();
  });

  it("listens to nothing on the page while it is closed", async () => {
    await mixed();
    const add = vi.spyOn(document, "addEventListener");
    await press(trigger());
    expect(add.mock.calls.filter(([type]) => type === "pointerdown")).toHaveLength(1);
    const remove = vi.spyOn(document, "removeEventListener");
    await press(trigger());
    expect(remove.mock.calls.filter(([type]) => type === "pointerdown")).toHaveLength(1);
    // Closed, and back to one timer at most: the outbox's.
    await wait(1_000);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
  });
});

let renders = 0;
function Count({ outbox }: { outbox: OutboxStore }) {
  renders++;
  return <p>{useOutbox(outbox, (s) => s.waiting)}</p>;
}
function Whole({ outbox }: { outbox: OutboxStore }) {
  const { items } = useOutbox(outbox, (s) => ({ items: s.items.length }));
  return <b>{items}</b>;
}

describe("useOutbox", () => {
  it("renders for what it selects, and only then", async () => {
    setOnline(false);
    const outbox = make({ send: never });
    const view = render(
      <>
        <Count outbox={outbox} />
        <Whole outbox={outbox} />
      </>,
    );
    act(() => void outbox.add({ label: "A", payload: 1 }));
    expect(view.container.textContent).toBe("11");
    const before = renders;
    act(() => setOnline(true));
    await wait();
    // It is on its way now, and still one that isn't sent.
    expect(outbox.getState().status).toBe("sending");
    expect(renders).toBe(before);
  });
});
