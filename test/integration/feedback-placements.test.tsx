import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Feedback, type FeedbackProps } from "../../src/feedback";

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };
const originalMatchMedia = window.matchMedia;
let media: Record<string, boolean>;
let calls: { show: number; showModal: number; close: number };

beforeEach(() => {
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
  Object.assign(proto, original);
  window.matchMedia = originalMatchMedia;
});

const frame = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));

function mount(props: Partial<FeedbackProps> = {}) {
  const onSubmit = props.onSubmit ?? vi.fn();
  const view = render(<Feedback {...props} onSubmit={onSubmit} />);
  const root = () => document.querySelector("[data-widgo-fb]") as HTMLElement;
  const panel = () => document.querySelector("[data-widgo-fb-panel]") as HTMLElement;
  return { ...view, onSubmit, root, panel };
}

describe("Feedback inline", () => {
  it("is a named card in the flow with no launcher or close, and keeps the thanks", () => {
    const { root, panel, onSubmit } = mount({ followUp: "none" });
    expect(root().getAttribute("data-placement")).toBe("inline");
    expect(root().getAttribute("data-styled")).toBe("true");
    expect(root().getAttribute("data-state")).toBe("open");
    expect(panel().tagName).toBe("SECTION");
    expect(screen.getByRole("region", { name: "Feedback" })).toBe(panel());
    expect(document.querySelector("[data-widgo-launcher]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close feedback" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    expect(onSubmit).toHaveBeenCalledWith({ scale: "thumbs", rating: 1 });
    expect(screen.getByText("Thanks for your feedback.", { selector: "p" })).toBeTruthy();
  });

  it("passes the scale, labels and attributes through", () => {
    const { root } = mount({
      scale: "faces",
      points: 3,
      labels: { title: "Rate us", faces3: ["Sad", "Meh", "Happy"] },
      surface: "frosted",
      theme: "dark",
      position: "start",
      unstyled: true,
      className: "mine",
    });
    expect(screen.getByRole("region", { name: "Rate us" })).toBeTruthy();
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual([
      "Sad",
      "Meh",
      "Happy",
    ]);
    expect(root().getAttribute("data-surface")).toBe("frosted");
    expect(root().getAttribute("data-theme")).toBe("dark");
    expect(root().getAttribute("data-position")).toBe("start");
    expect(root().getAttribute("data-styled")).toBe("false");
    expect(root().className).toBe("mine");
  });

  it("exposes the press animation on the root and defaults to pop", () => {
    const { unmount, root } = mount();
    expect(root().getAttribute("data-animation")).toBe("pop");
    unmount();
    expect(mount({ animation: "bounce" }).root().getAttribute("data-animation")).toBe("bounce");
  });
});

describe("Feedback popover", () => {
  it("opens from the launcher, names it by state, and closes with Esc back to the launcher", async () => {
    const onOpenChange = vi.fn();
    const { root, panel } = mount({ placement: "popover", onOpenChange });
    const launcher = screen.getByRole("button", { name: "Give feedback" });
    expect(launcher.getAttribute("aria-expanded")).toBe("false");
    expect(launcher.getAttribute("aria-controls")).toBe(panel().id);
    expect(panel().tagName).toBe("DIALOG");
    expect(panel().getAttribute("aria-labelledby")).toBe(
      screen.getByRole("heading", { name: "Feedback", hidden: true }).id,
    );
    expect(root().getAttribute("data-state")).toBe("closed");

    fireEvent.click(launcher);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(calls.show).toBe(1);
    expect(root().getAttribute("data-state")).toBe("open");
    await frame();
    expect(panel().getAttribute("data-state")).toBe("open");
    expect(launcher.getAttribute("aria-label")).toBe("Close feedback");
    // Focus lands on the scale's tab stop.
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Bad" }));

    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(panel().hasAttribute("open")).toBe(false);
    expect(panel().getAttribute("data-state")).toBe("closed");
    expect(document.activeElement).toBe(launcher);
  });

  it("closes from its close button and ignores other keys and composing Esc", async () => {
    const { panel } = mount({ placement: "popover", defaultOpen: true });
    await frame();
    expect(panel().hasAttribute("open")).toBe(true);
    fireEvent.keyDown(panel(), { key: "a" });
    fireEvent.keyDown(panel(), { key: "Escape", isComposing: true });
    expect(panel().hasAttribute("open")).toBe(true);
    fireEvent.click(document.querySelector("[data-widgo-fb-close]") as HTMLElement);
    expect(panel().hasAttribute("open")).toBe(false);
  });

  it("opens as a modal sheet on a small screen, closing on a backdrop tap", async () => {
    media["(max-width: 639px)"] = true;
    const { root, panel } = mount({ placement: "popover" });
    fireEvent.click(screen.getByRole("button", { name: "Give feedback" }));
    expect(calls.showModal).toBe(1);
    expect(root().hasAttribute("data-fullscreen")).toBe(true);
    fireEvent.click(panel(), { clientX: 10, clientY: -5 });
    expect(panel().hasAttribute("open")).toBe(false);
    expect(root().hasAttribute("data-fullscreen")).toBe(false);
  });

  it("shows a fresh form when reopened after thanks", async () => {
    const { panel } = mount({ placement: "popover", followUp: "none", defaultOpen: true });
    await frame();
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    expect(screen.getByText("Thanks for your feedback.", { selector: "p" })).toBeTruthy();
    fireEvent.keyDown(panel(), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Give feedback" }));
    expect(screen.getByRole("radiogroup")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Good" }).getAttribute("aria-checked")).toBe("false");
  });

  it("keeps an unfinished form across close and open", async () => {
    const { panel } = mount({ placement: "popover", defaultOpen: true });
    await frame();
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    fireEvent.keyDown(panel(), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Give feedback" }));
    expect(screen.getByRole("radio", { name: "Good" }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("Feedback tab", () => {
  it("is a launcher showing the title, opening the same panel", () => {
    const { root, panel } = mount({ placement: "tab", position: "start" });
    const tab = screen.getByRole("button", { name: "Give feedback" });
    expect(tab.textContent).toBe("Feedback");
    expect(tab.hasAttribute("data-widgo-launcher")).toBe(true);
    expect(root().getAttribute("data-position")).toBe("start");
    fireEvent.click(tab);
    expect(calls.show).toBe(1);
    expect(panel().hasAttribute("open")).toBe(true);
  });
});

describe("Feedback modal and drawer", () => {
  it("opens a modal from the host's open prop and asks to close on Esc", () => {
    const onOpenChange = vi.fn();
    const { panel, rerender } = mount({ placement: "modal", open: true, onOpenChange });
    expect(document.querySelector("[data-widgo-launcher]")).toBeNull();
    expect(calls.showModal).toBe(1);
    const event = new Event("cancel", { cancelable: true });
    fireEvent(panel(), event);
    expect(event.defaultPrevented).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    // Controlled: it stays open until the host says otherwise.
    expect(panel().hasAttribute("open")).toBe(true);
    rerender(<Feedback placement="modal" open={false} onSubmit={vi.fn()} />);
    expect(panel().hasAttribute("open")).toBe(false);
  });

  it("ignores a cancel bubbling from inside, and closes on a backdrop click", () => {
    const { panel } = mount({ placement: "modal", defaultOpen: true });
    const inner = new Event("cancel", { cancelable: true, bubbles: true });
    fireEvent(screen.getByRole("radiogroup"), inner);
    expect(panel().hasAttribute("open")).toBe(true);
    fireEvent.click(screen.getByRole("radiogroup"));
    expect(panel().hasAttribute("open")).toBe(true);
    fireEvent.click(panel());
    expect(panel().hasAttribute("open")).toBe(true);
    fireEvent.click(panel(), { clientX: -5, clientY: 10 });
    expect(panel().hasAttribute("open")).toBe(false);
  });

  it("docks a drawer to its side as a modal dialog, and a click in its empty space keeps it", () => {
    const { root, panel } = mount({ placement: "drawer", position: "start", defaultOpen: true });
    vi.spyOn(panel(), "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 800));
    fireEvent.click(panel(), { clientX: 200, clientY: 700 });
    expect(panel().hasAttribute("open")).toBe(true);
    fireEvent.click(panel(), { clientX: 600, clientY: 300 });
    expect(panel().hasAttribute("open")).toBe(false);
    expect(calls.showModal).toBe(1);
    expect(root().getAttribute("data-placement")).toBe("drawer");
    expect(root().getAttribute("data-position")).toBe("start");
  });

  it("returns focus to whatever opened it", async () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <>
        <button type="button">Rate</button>
        <Feedback placement="modal" open={false} onSubmit={onSubmit} />
      </>,
    );
    const opener = screen.getByRole("button", { name: "Rate" });
    opener.focus();
    rerender(
      <>
        <button type="button">Rate</button>
        <Feedback placement="modal" open onSubmit={onSubmit} />
      </>,
    );
    await frame();
    expect(document.activeElement).not.toBe(opener);
    rerender(
      <>
        <button type="button">Rate</button>
        <Feedback placement="modal" open={false} onSubmit={onSubmit} />
      </>,
    );
    expect(document.activeElement).toBe(opener);
  });
});

describe("Feedback banner", () => {
  it("shows by default as a named region and the dismiss button hides it", () => {
    const onOpenChange = vi.fn();
    const { panel } = mount({ placement: "banner", onOpenChange });
    expect(panel().tagName).toBe("SECTION");
    expect(panel().hidden).toBe(false);
    expect(screen.getByRole("region", { name: "Feedback" })).toBe(panel());
    fireEvent.click(screen.getByRole("button", { name: "Close feedback" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(panel().hidden).toBe(true);
  });

  it("starts hidden with defaultOpen false", () => {
    const { panel } = mount({ placement: "banner", defaultOpen: false });
    expect(panel().hidden).toBe(true);
  });
});
