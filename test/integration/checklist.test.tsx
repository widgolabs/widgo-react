import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Checklist, type ChecklistProps, type ChecklistStep } from "../../src/checklist";
import { forgetChecklistTrackers } from "../../src/core/checklist";

const steps: ChecklistStep[] = [
  { id: "logo", title: "Add your logo", done: true },
  {
    id: "client",
    title: "Add your first client",
    description: "Name and email are enough.",
    action: { label: "Add client" },
    done: false,
  },
  { id: "bank", title: "Connect a bank", done: false },
  { id: "team", title: "Invite your team", optional: true, done: false },
];
const allDone = steps.map((s) => ({ ...s, done: !s.optional }));

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };
const originalMatchMedia = window.matchMedia;
let media: Record<string, boolean>;
let calls: { show: number; showModal: number };

beforeEach(() => {
  localStorage.clear();
  forgetChecklistTrackers();
  media = {};
  calls = { show: 0, showModal: 0 };
  proto.show = function (this: HTMLDialogElement) {
    calls.show++;
    this.setAttribute("open", "");
  };
  proto.showModal = function (this: HTMLDialogElement) {
    calls.showModal++;
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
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
const root = () => document.querySelector("[data-widgo-ck]") as HTMLElement;
const panel = () => document.querySelector("[data-widgo-ck-panel]") as HTMLElement;
const pill = () => screen.getByRole("button", { name: /^Get started, / });
const live = () => document.querySelector("[data-widgo-ck] [aria-live]") as HTMLElement;

function mount(props: Partial<ChecklistProps> = {}) {
  return render(<Checklist steps={steps} {...props} />);
}

describe("Checklist inline", () => {
  it("renders a named card with progress, steps and a dismiss control", () => {
    mount();
    const el = root();
    expect(el.getAttribute("data-placement")).toBe("inline");
    expect(el.getAttribute("data-layout")).toBe("list");
    expect(el.getAttribute("data-progress")).toBe("bar");
    expect(el.getAttribute("data-done")).toBe("check");
    expect(el.getAttribute("data-position")).toBe("end");
    expect(el.getAttribute("data-surface")).toBe("solid");
    expect(el.getAttribute("data-styled")).toBe("true");
    expect(el.hasAttribute("data-complete")).toBe(false);
    expect(panel().tagName).toBe("SECTION");
    expect(screen.getByRole("region", { name: "Get started" })).toBe(panel());
    const bar = screen.getByRole("progressbar", { name: "Get started" });
    expect(bar.getAttribute("aria-valuetext")).toBe("1 of 3 done");
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.queryByRole("button", { expanded: false })).toBeNull();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
  });

  it("takes the heading, description, styles and labels from props", () => {
    mount({
      title: "Set up Ledgerly",
      description: "Five minutes, tops.",
      layout: "accordion",
      progress: "ring",
      done: "strike",
      position: "start",
      surface: "frosted",
      theme: "dark",
      unstyled: true,
      className: "mine",
      dismissible: false,
      labels: { progress: "{done}/{total} erledigt" },
    });
    const el = root();
    expect(el.className).toBe("mine");
    expect(el.getAttribute("data-styled")).toBe("false");
    expect(el.getAttribute("data-layout")).toBe("accordion");
    expect(el.getAttribute("data-progress")).toBe("ring");
    expect(el.getAttribute("data-done")).toBe("strike");
    expect(el.getAttribute("data-position")).toBe("start");
    expect(el.getAttribute("data-surface")).toBe("frosted");
    expect(el.getAttribute("data-theme")).toBe("dark");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Set up Ledgerly");
    expect(screen.getByText("Five minutes, tops.")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuetext")).toBe("1/3 erledigt");
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("passes step actions to the host", () => {
    const onStepAction = vi.fn();
    mount({ onStepAction });
    fireEvent.click(screen.getByRole("button", { name: "Add client" }));
    expect(onStepAction).toHaveBeenCalledWith(steps[1]);
  });

  it("renders nothing on the server, so a dismissed checklist never flashes", () => {
    expect(renderToString(<Checklist steps={steps} />)).toBe("");
  });
});

describe("Checklist progress and completion", () => {
  it("follows the host's done flags, announces steps turning done, and completes once", () => {
    const onComplete = vi.fn();
    const view = mount({ onComplete });
    expect(live().textContent).toBe("");
    const next = steps.map((s) => (s.id === "client" ? { ...s, done: true } : s));
    view.rerender(<Checklist steps={next} onComplete={onComplete} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("2");
    expect(live().textContent).toBe("Add your first client done. 2 of 3 done.");
    expect(onComplete).not.toHaveBeenCalled();

    view.rerender(<Checklist steps={allDone} onComplete={onComplete} />);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(root().hasAttribute("data-complete")).toBe(true);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("You're all set");
    expect(live().textContent).toBe("Connect a bank done. 3 of 3 done.");

    // Undone and done again: progress follows, completion doesn't fire twice.
    view.rerender(<Checklist steps={steps} onComplete={onComplete} />);
    expect(root().hasAttribute("data-complete")).toBe(false);
    view.rerender(<Checklist steps={allDone} onComplete={onComplete} />);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("fires onComplete once per storage key, across remounts and strict mode", () => {
    const onComplete = vi.fn();
    const first = render(
      <StrictMode>
        <Checklist steps={allDone} onComplete={onComplete} />
      </StrictMode>,
    );
    expect(onComplete).toHaveBeenCalledTimes(1);
    first.unmount();
    forgetChecklistTrackers();
    render(<Checklist steps={allDone} onComplete={onComplete} />);
    expect(onComplete).toHaveBeenCalledTimes(1);
    cleanup();
    render(<Checklist steps={allDone} storageKey="other" onComplete={onComplete} />);
    expect(onComplete).toHaveBeenCalledTimes(2);
  });

  it("is not complete with only optional steps", () => {
    const onComplete = vi.fn();
    mount({ steps: [{ id: "a", title: "A", optional: true, done: true }], onComplete });
    expect(root().hasAttribute("data-complete")).toBe(false);
    expect(onComplete).not.toHaveBeenCalled();
  });
});

describe("Checklist dismissal", () => {
  it("hides for good, stores it and tells the host", () => {
    const onDismiss = vi.fn();
    const view = mount({ onDismiss });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(root()).toBeNull();
    expect(JSON.parse(localStorage.getItem("widgo-checklist") as string)).toEqual({
      d: true,
      c: false,
    });
    view.unmount();
    forgetChecklistTrackers();
    mount();
    expect(root()).toBeNull();
  });

  it("with a null key lasts for the mount only", () => {
    const view = mount({ storageKey: null });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(root()).toBeNull();
    expect(localStorage.length).toBe(0);
    view.unmount();
    mount({ storageKey: null });
    expect(root()).not.toBeNull();
  });
});

describe("Checklist floating", () => {
  it("shows a pill with the title and progress; it opens a popover and Esc returns focus", async () => {
    const onOpenChange = vi.fn();
    mount({ placement: "floating", onOpenChange });
    const button = pill();
    expect(button.getAttribute("aria-label")).toBe("Get started, 1 of 3 done");
    expect(button.hasAttribute("data-widgo-ck-pill")).toBe(true);
    expect(button.textContent).toBe("Get started1/3");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe(panel().id);
    expect(panel().tagName).toBe("DIALOG");
    expect(panel().hasAttribute("open")).toBe(false);
    expect(root().getAttribute("data-state")).toBe("closed");
    // Never opens by itself.
    await frame();
    expect(panel().hasAttribute("open")).toBe(false);

    button.focus();
    fireEvent.click(button);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(calls.show).toBe(1);
    expect(calls.showModal).toBe(0);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.getAttribute("aria-label")).toBe("Get started, 1 of 3 done");
    expect(root().getAttribute("data-state")).toBe("open");
    expect(screen.getByRole("dialog", { name: "Get started" })).toBe(panel());
    await frame();
    expect(panel().getAttribute("data-state")).toBe("open");
    expect(document.activeElement).toBe(panel());

    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(root().getAttribute("data-state")).toBe("closed");
    expect(document.activeElement).toBe(button);
  });

  it("the close button closes it; the pill toggles", () => {
    mount({ placement: "floating" });
    fireEvent.click(pill());
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(root().getAttribute("data-state")).toBe("closed");
    fireEvent.click(pill());
    fireEvent.click(pill());
    expect(root().getAttribute("data-state")).toBe("closed");
  });

  it("becomes a modal bottom sheet on a small screen", () => {
    media["(max-width: 639px)"] = true;
    mount({ placement: "floating" });
    fireEvent.click(pill());
    expect(calls.showModal).toBe(1);
    expect(root().hasAttribute("data-fullscreen")).toBe(true);
    expect(document.querySelector("[data-widgo-sheet-handle]")).not.toBeNull();
  });

  it("names the pill with the open label when the title is empty, and says complete", () => {
    const view = mount({ placement: "floating", title: "" });
    expect(screen.getByRole("button", { name: "Open checklist, 1 of 3 done" })).toBeTruthy();
    view.rerender(<Checklist steps={allDone} placement="floating" />);
    expect(screen.getByRole("button", { name: "You're all set, 3 of 3 done" })).toBeTruthy();
  });

  it("dismissing from the open panel hides everything", () => {
    mount({ placement: "floating", defaultOpen: true });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(root()).toBeNull();
  });
});

function ControlledHost() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Show
      </button>
      <Checklist steps={steps} placement="modal" open={open} onOpenChange={setOpen} />
    </>
  );
}

describe("Checklist drawer and modal", () => {
  it.each(["drawer", "modal"] as const)("%s opens modally and a backdrop click closes", (p) => {
    mount({ placement: p });
    fireEvent.click(pill());
    expect(calls.showModal).toBe(1);
    const el = panel();
    el.getBoundingClientRect = () => ({ left: 100, right: 300, top: 100, bottom: 300 }) as DOMRect;
    // A click inside the box's own empty space is not a backdrop click.
    fireEvent.click(el, { clientX: 150, clientY: 150 });
    expect(root().getAttribute("data-state")).toBe("open");
    fireEvent.click(screen.getByText("Connect a bank"));
    expect(root().getAttribute("data-state")).toBe("open");
    fireEvent.click(el, { clientX: 10, clientY: 10 });
    expect(root().getAttribute("data-state")).toBe("closed");
  });

  it("a popover ignores clicks on itself", () => {
    mount({ placement: "floating" });
    fireEvent.click(pill());
    fireEvent.click(panel(), { clientX: -10, clientY: -10 });
    expect(root().getAttribute("data-state")).toBe("open");
  });

  it("closes on the dialog's cancel, but not on one bubbling from inside", () => {
    mount({ placement: "modal", defaultOpen: true });
    const inner = document.createElement("input");
    panel().append(inner);
    fireEvent(inner, new Event("cancel", { bubbles: true, cancelable: true }));
    expect(root().getAttribute("data-state")).toBe("open");
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(panel(), cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(root().getAttribute("data-state")).toBe("closed");
  });

  it("follows a controlled open state", () => {
    render(<ControlledHost />);
    expect(root().getAttribute("data-state")).toBe("closed");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(root().getAttribute("data-state")).toBe("open");
    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(root().getAttribute("data-state")).toBe("closed");
  });

  it("stays open under a controlled true, whatever the user does", () => {
    const onOpenChange = vi.fn();
    mount({ placement: "drawer", open: true, onOpenChange });
    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(root().getAttribute("data-state")).toBe("open");
  });
});
