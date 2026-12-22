import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Changelog,
  type ChangelogEntry,
  type ChangelogProps,
  useChangelog,
} from "../../src/changelog";
import { forgetChangelogTrackers } from "../../src/core/changelog";

const DAY = 864e5;
const NOW = Date.parse("2026-12-22T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);

const entries: ChangelogEntry[] = [
  { id: "old", date: daysAgo(40), title: "Exports" },
  { id: "dark", date: daysAgo(2), title: "Dark mode", tag: "New", href: "/dark" },
  { id: "fix", date: daysAgo(5), title: "Faster search" },
];

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };
const originalMatchMedia = window.matchMedia;
let media: Record<string, boolean>;
let calls: { show: number; showModal: number; close: number };

beforeEach(() => {
  localStorage.clear();
  forgetChangelogTrackers();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  media = {};
  calls = { show: 0, showModal: 0, close: 0 };
  proto.show = function (this: HTMLDialogElement) {
    calls.show++;
    this.setAttribute("open", "");
  };
  proto.showModal = function (this: HTMLDialogElement) {
    calls.showModal++;
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    calls.close++;
    this.removeAttribute("open");
  };
  window.matchMedia = ((query: string) =>
    ({
      matches: media[query] ?? false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.assign(proto, original);
  window.matchMedia = originalMatchMedia;
});

const frame = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
const root = () => document.querySelector("[data-widgo-cl]") as HTMLElement;
const panel = () => document.querySelector("[data-widgo-cl-panel]") as HTMLDialogElement;
const badge = () => document.querySelector("[data-widgo-cl-badge]");

function mount(props: Partial<ChangelogProps> = {}) {
  return render(<Changelog entries={entries} locale="en-US" {...props} />);
}

describe("Changelog popover", () => {
  it("shows the unread count on the launcher, opens, marks seen and clears the badge", async () => {
    const onSeen = vi.fn();
    const onOpenChange = vi.fn();
    mount({ onSeen, onOpenChange });
    expect(root().getAttribute("data-placement")).toBe("popover");
    expect(root().getAttribute("data-layout")).toBe("timeline");
    expect(root().getAttribute("data-launcher")).toBe("icon");
    expect(root().getAttribute("data-position")).toBe("end");
    expect(root().getAttribute("data-surface")).toBe("solid");
    expect(root().getAttribute("data-styled")).toBe("true");
    expect(root().getAttribute("data-state")).toBe("closed");
    expect(root().getAttribute("data-unread")).toBe("2");
    expect(badge()?.textContent).toBe("2");
    expect(badge()?.getAttribute("aria-hidden")).toBe("true");
    const launcher = screen.getByRole("button", { name: "What's new, 2 new" });
    expect(launcher.getAttribute("aria-expanded")).toBe("false");
    expect(launcher.getAttribute("aria-controls")).toBe(panel().id);
    expect(panel().tagName).toBe("DIALOG");
    // Nothing is rendered, so nothing loads, until the first open.
    expect(document.querySelector("[data-widgo-cl-list]")).toBeNull();

    fireEvent.click(launcher);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(calls.show).toBe(1);
    expect(calls.showModal).toBe(0);
    expect(root().getAttribute("data-state")).toBe("open");
    expect(onSeen).toHaveBeenCalledTimes(1);
    expect(onSeen).toHaveBeenCalledWith(["dark", "fix"]);
    expect(badge()).toBeNull();
    expect(root().getAttribute("data-unread")).toBe("0");
    expect(launcher.getAttribute("aria-label")).toBe("Close");
    // The dots stay for this open, so the visitor can tell what was new.
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.hasAttribute("data-unread"))).toEqual([true, true, false]);
    expect(items.map((i) => within(i).getByRole("heading").textContent)).toEqual([
      "New Dark mode",
      "New Faster search",
      "Exports",
    ]);
    await frame();
    expect(panel().getAttribute("data-state")).toBe("open");
    expect(document.activeElement).toBe(panel());
    expect(screen.getByRole("dialog", { name: "What's new" })).toBe(panel());

    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(root().getAttribute("data-state")).toBe("closed");
    expect(document.activeElement).toBe(launcher);
    expect(launcher.getAttribute("aria-label")).toBe("What's new");
    expect(
      screen.getAllByRole("listitem", { hidden: true }).some((i) => i.hasAttribute("data-unread")),
    ).toBe(false);

    // Reopened: nothing new, so onSeen stays quiet.
    fireEvent.click(launcher);
    expect(onSeen).toHaveBeenCalledTimes(1);
  });

  it("keeps the badge clear after a remount and counts an entry added later", () => {
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
    view.unmount();
    forgetChangelogTrackers();
    const again = mount();
    expect(badge()).toBeNull();
    again.rerender(
      <Changelog entries={[{ id: "new", date: daysAgo(0), title: "New" }, ...entries]} />,
    );
    expect(badge()?.textContent).toBe("1");
  });

  it("caps the badge at 9+", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      id: String(i),
      date: daysAgo(i),
      title: `Update ${i}`,
    }));
    mount({ entries: many });
    expect(badge()?.textContent).toBe("9+");
    expect(screen.getByRole("button", { name: "What's new, 12 new" })).toBeTruthy();
  });

  it("closes with the close button, and a cancel bubbling from inside is ignored", () => {
    mount({ defaultOpen: true });
    expect(root().getAttribute("data-state")).toBe("open");
    const inner = document.createElement("input");
    panel().append(inner);
    fireEvent(inner, new Event("cancel", { bubbles: true, cancelable: true }));
    expect(root().getAttribute("data-state")).toBe("open");
    fireEvent(panel(), new Event("cancel", { cancelable: true }));
    expect(root().getAttribute("data-state")).toBe("closed");
    fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
    fireEvent.click(within(panel()).getByRole("button", { name: "Close" }));
    expect(root().getAttribute("data-state")).toBe("closed");
  });

  it("becomes a modal bottom sheet on a small screen", () => {
    media["(max-width: 639px)"] = true;
    mount();
    fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
    expect(calls.showModal).toBe(1);
    expect(root().hasAttribute("data-fullscreen")).toBe(true);
    expect(document.querySelector("[data-widgo-sheet-handle]")).not.toBeNull();
  });

  it("links the footer to the full changelog when moreHref is safe", () => {
    const view = mount({ moreHref: "https://x.dev/changelog", defaultOpen: true });
    expect(screen.getByRole("link", { name: "Full changelog" }).getAttribute("href")).toBe(
      "https://x.dev/changelog",
    );
    view.unmount();
    mount({ moreHref: "javascript:alert(1)", defaultOpen: true });
    expect(screen.queryByRole("link", { name: "Full changelog" })).toBeNull();
  });

  it("passes the layout, position, surface, theme, labels and class through", () => {
    mount({
      layout: "cards",
      position: "start",
      surface: "frosted",
      theme: "dark",
      unstyled: true,
      className: "mine",
      labels: { title: "Updates", open: "Updates", unread: "{n} unread" },
    });
    expect(root().getAttribute("data-layout")).toBe("cards");
    expect(root().getAttribute("data-position")).toBe("start");
    expect(root().getAttribute("data-surface")).toBe("frosted");
    expect(root().getAttribute("data-theme")).toBe("dark");
    expect(root().getAttribute("data-styled")).toBe("false");
    expect(root().className).toBe("mine");
    expect(screen.getByRole("button", { name: "Updates, 2 unread" })).toBeTruthy();
  });
});

function MenuHost() {
  const cl = useChangelog(entries);
  return (
    <>
      <button type="button" onClick={() => cl.setOpen(true)}>
        Menu: What's new {cl.unread}
      </button>
      <Changelog entries={entries} launcher="none" open={cl.open} onOpenChange={cl.setOpen} />
    </>
  );
}

function ControlledHost({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)}>
        toggle
      </button>
      <Changelog entries={entries} open={open} onOpenChange={onOpenChange} />
    </>
  );
}

describe("Changelog placements and launchers", () => {
  it("drawer and modal open modally and close on a backdrop click", () => {
    for (const placement of ["drawer", "modal"] as const) {
      const view = mount({ placement });
      fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
      expect(calls.showModal).toBe(1);
      const p = panel();
      p.getBoundingClientRect = () => ({ left: 100, right: 300, top: 100, bottom: 300 }) as DOMRect;
      // A click inside the box, on the dialog itself, is not a backdrop click.
      fireEvent.click(p, { clientX: 200, clientY: 200 });
      expect(root().getAttribute("data-state")).toBe("open");
      fireEvent.click(within(p).getByRole("heading", { name: "What's new" }));
      expect(root().getAttribute("data-state")).toBe("open");
      fireEvent.click(p, { clientX: 10, clientY: 10 });
      expect(root().getAttribute("data-state")).toBe("closed");
      view.unmount();
      calls.showModal = 0;
    }
  });

  it("a popover ignores clicks on itself", () => {
    mount({ defaultOpen: true });
    fireEvent.click(panel(), { clientX: 0, clientY: 0 });
    expect(root().getAttribute("data-state")).toBe("open");
  });

  it("tab: the title on an edge tab with a dot while anything is unread", () => {
    mount({ launcher: "tab" });
    const tab = screen.getByRole("button", { name: "What's new, 2 new" });
    expect(tab.hasAttribute("data-widgo-cl-tab")).toBe(true);
    expect(tab.textContent).toBe("What's new");
    expect(badge()?.hasAttribute("data-dot")).toBe(true);
    expect(badge()?.textContent).toBe("");
    fireEvent.click(tab);
    expect(badge()).toBeNull();
  });

  it("none: no launcher; the host opens it, and focus goes back to the host's button", async () => {
    render(<MenuHost />);
    expect(document.querySelector("[data-widgo-launcher]")).toBeNull();
    const opener = screen.getByRole("button", { name: "Menu: What's new 2" });
    opener.focus();
    fireEvent.click(opener);
    expect(root().getAttribute("data-state")).toBe("open");
    expect(opener.textContent).toBe("Menu: What's new 0");
    await frame();
    expect(document.activeElement).toBe(panel());
    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(root().getAttribute("data-state")).toBe("closed");
    expect(document.activeElement).toBe(opener);
  });

  it("controlled: follows open and only asks to change it", () => {
    const onOpenChange = vi.fn();
    render(<ControlledHost onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(root().getAttribute("data-state")).toBe("closed");
    fireEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(root().getAttribute("data-state")).toBe("open");
    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(root().getAttribute("data-state")).toBe("open");
    fireEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(root().getAttribute("data-state")).toBe("closed");
  });

  it("ignores Esc while an IME composes", () => {
    mount({ defaultOpen: true });
    fireEvent.keyDown(panel(), { key: "Escape", isComposing: true });
    fireEvent.keyDown(panel(), { key: "a" });
    expect(root().getAttribute("data-state")).toBe("open");
  });
});

describe("Changelog empty and storage", () => {
  it("shows the empty label and no badge without entries", () => {
    mount({ entries: [], defaultOpen: true });
    expect(badge()).toBeNull();
    expect(screen.getByText("No updates yet.")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("uses unreadDays and storageKey", () => {
    mount({ unreadDays: 60, storageKey: "app-updates" });
    expect(badge()?.textContent).toBe("3");
    fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
    expect(localStorage.getItem("app-updates")).not.toBeNull();
    expect(localStorage.getItem("widgo-changelog")).toBeNull();
  });

  it("with storageKey null writes nothing", () => {
    mount({ storageKey: null });
    fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
    expect(badge()).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it("marks entries that arrive while open as seen", () => {
    const onSeen = vi.fn();
    const view = mount({ onSeen, defaultOpen: true });
    expect(onSeen).toHaveBeenCalledTimes(1);
    const more = [{ id: "new", date: daysAgo(0), title: "Brand new" }, ...entries];
    view.rerender(<Changelog entries={more} onSeen={onSeen} defaultOpen />);
    expect(onSeen).toHaveBeenLastCalledWith(["new"]);
    expect(screen.getAllByRole("listitem")[0]?.hasAttribute("data-unread")).toBe(true);
  });

  it("renders on the server with the first-visit count and no panel content", () => {
    const html = renderToString(<Changelog entries={entries} />);
    expect(html).toContain('data-widgo-cl=""');
    expect(html).toContain('data-unread="2"');
    expect(html).not.toContain("data-widgo-cl-list");
  });
});
