import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Changelog, type ChangelogEntry, type ChangelogProps } from "../../src/changelog";
import { forgetChangelogTrackers } from "../../src/core/changelog";

const DAY = 864e5;
const NOW = Date.parse("2026-12-22T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);

const entries: ChangelogEntry[] = [
  { id: "fix", date: daysAgo(5), title: "Faster search" },
  {
    id: "dark",
    date: daysAgo(2),
    title: "Dark mode",
    tag: "New",
    body: <p>Follows your system.</p>,
    image: { src: "/dark.png", alt: "The dark theme" },
  },
];

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };
let calls: { showModal: number; close: number };

beforeEach(() => {
  localStorage.clear();
  forgetChangelogTrackers();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  calls = { showModal: 0, close: 0 };
  proto.show = function (this: HTMLDialogElement) {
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
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.assign(proto, original);
});

const frame = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
const toast = () => document.querySelector("[data-widgo-cl-toast]") as HTMLElement | null;
const spotlight = () =>
  document.querySelector("[data-widgo-cl-spotlight]") as HTMLDialogElement | null;
const state = () => document.querySelector("[data-widgo-cl]")?.getAttribute("data-state");
const stored = () => JSON.parse(localStorage.getItem("widgo-changelog") ?? "null");

function mount(props: Partial<ChangelogProps> = {}) {
  return render(
    <StrictMode>
      <Changelog entries={entries} locale="en-US" {...props} />
    </StrictMode>,
  );
}

function remount(props: Partial<ChangelogProps> = {}) {
  cleanup();
  forgetChangelogTrackers();
  return mount(props);
}

describe("announce toast", () => {
  it("shows the newest unread entry once, marked announced as soon as it shows", async () => {
    mount({ announce: "toast" });
    const card = toast() as HTMLElement;
    expect(card).not.toBeNull();
    expect(within(card).getByText("Dark mode")).toBeTruthy();
    expect(within(card).getByText("New")).toBeTruthy();
    expect(within(card).getByText("Follows your system.")).toBeTruthy();
    expect(card.getAttribute("aria-labelledby")).toBe(within(card).getByText("Dark mode").id);
    expect(card.getAttribute("data-state")).toBe("closed");
    await frame();
    expect(card.getAttribute("data-state")).toBe("open");
    expect(stored().a).toEqual(["dark"]);
    // Announced, not seen: the badge still counts it.
    expect(document.querySelector("[data-widgo-cl-badge]")?.textContent).toBe("2");
    expect(document.querySelector("[aria-live]")?.textContent).toBe("Dark mode");

    remount({ announce: "toast" });
    expect(toast()).toBeNull();
  });

  it("View opens the panel and the toast goes", () => {
    mount({ announce: "toast" });
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(state()).toBe("open");
    expect(toast()).toBeNull();
    expect(document.querySelector("[data-widgo-cl-badge]")).toBeNull();
  });

  it("Dismiss and Esc hide it, and focus inside goes to the launcher", () => {
    mount({ announce: "toast" });
    const dismiss = screen.getByRole("button", { name: "Dismiss" });
    dismiss.focus();
    fireEvent.click(dismiss);
    expect(toast()).toBeNull();
    expect(state()).toBe("closed");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /What's new/ }));

    localStorage.clear();
    remount({ announce: "toast", launcher: "none" });
    fireEvent.keyDown(screen.getByRole("button", { name: "View" }), { key: "Escape" });
    expect(toast()).toBeNull();
  });

  it("goes away when the panel opens from the launcher", () => {
    mount({ announce: "toast" });
    fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
    expect(toast()).toBeNull();
  });

  it("skips an entry already announced, and older unread ones are not news", () => {
    localStorage.setItem("widgo-changelog", JSON.stringify({ s: [], d: null, a: ["dark"] }));
    mount({ announce: "toast" });
    expect(toast()).toBeNull();
  });

  it("never shows without unread entries, without storage, while open, or with none", () => {
    mount({ announce: "toast", entries: [{ id: "old", date: daysAgo(90), title: "Old" }] });
    expect(toast()).toBeNull();
    remount({ announce: "toast", storageKey: null });
    expect(toast()).toBeNull();
    remount({ announce: "toast", defaultOpen: true });
    expect(toast()).toBeNull();
    remount();
    expect(toast()).toBeNull();
    expect(spotlight()).toBeNull();
    expect(stored()?.a ?? []).toEqual([]);
  });
});

describe("announce spotlight", () => {
  it("opens a modal with the image, title, body and See all, once", async () => {
    mount({ announce: "spotlight" });
    const dialog = spotlight() as HTMLDialogElement;
    expect(dialog.tagName).toBe("DIALOG");
    expect(calls.showModal).toBe(1);
    expect(screen.getByRole("dialog", { name: "Dark mode" })).toBe(dialog);
    expect(within(dialog).getByRole("img", { name: "The dark theme" })).toBeTruthy();
    expect(within(dialog).getByText("Follows your system.")).toBeTruthy();
    expect(within(dialog).getByText("Dec 20, 2026")).toBeTruthy();
    await frame();
    expect(dialog.getAttribute("data-state")).toBe("open");
    expect(stored().a).toEqual(["dark"]);

    fireEvent.click(within(dialog).getByRole("button", { name: "See all updates" }));
    expect(spotlight()).toBeNull();
    expect(calls.close).toBeGreaterThan(0);
    expect(state()).toBe("open");

    remount({ announce: "spotlight" });
    expect(spotlight()).toBeNull();
  });

  it("closes with its close button, Esc or cancel, leaving the panel shut", () => {
    for (const close of ["button", "esc", "cancel"] as const) {
      localStorage.clear();
      remount({ announce: "spotlight" });
      const dialog = spotlight() as HTMLDialogElement;
      if (close === "button") {
        fireEvent.click(within(dialog).getByRole("button", { name: "Dismiss" }));
      } else if (close === "esc") {
        fireEvent.keyDown(dialog, { key: "Escape" });
      } else {
        fireEvent(dialog, new Event("cancel", { cancelable: true }));
      }
      expect(spotlight(), close).toBeNull();
      expect(state()).toBe("closed");
    }
  });
});
