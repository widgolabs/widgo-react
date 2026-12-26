import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../src/impact";
import { Impact, type ImpactAnswer, type ImpactGroup } from "../../src/impact";
import {
  apollo,
  frame,
  groups,
  invoices,
  issues,
  movable,
  part,
  parts,
  people,
  press,
  props,
  setUpImpact,
  show,
  slow,
  stuck,
  tearDownImpact,
  text,
} from "../helpers/impact";

beforeEach(setUpImpact);
afterEach(tearDownImpact);

const root = () => document.querySelector("[data-widgo-im]") as HTMLElement;
const confirm = () => part("confirm");
const cancel = () => part("cancel");
const hint = () => text(part("hint"));
const off = () => confirm().getAttribute("aria-disabled") === "true";

describe("@widgo/react/impact", () => {
  it("exports the component and the hook", () => {
    expect(Object.keys(api).sort()).toEqual(["Impact", "useImpact"]);
  });
});

describe("the dialog", () => {
  it("names what is deleted, and what goes with it", async () => {
    await show();
    const dialog = screen.getByRole("dialog", { name: "Delete Apollo?" });
    expect(dialog.dataset.state).toBe("open");
    expect(dialog.tagName).toBe("DIALOG");
    expect(root().dataset).toMatchObject({
      variant: "summary",
      placement: "dialog",
      styled: "true",
    });
    const described = (dialog.getAttribute("aria-describedby") as string)
      .split(" ")
      .map((id) => text(document.getElementById(id)));
    expect(described.join(" ").trim()).toBe(
      "2 issues will be deleted. Invoices will stay. 4 people will lose access. 1 link will change.",
    );
  });

  it("is nothing without a target", async () => {
    const load = vi.fn();
    const { again } = await show({ target: undefined, load });
    expect(root()).toBeNull();
    await again({ target: null, load });
    await again({ target: [], load });
    await again({ target: apollo, open: false, load });
    expect(root()).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("claims neither that there is a way back nor that there is none", async () => {
    const { again } = await show();
    expect(text(part("panel"))).not.toMatch(/restore|undone/);
    await again({ permanent: true });
    expect(text(part("text"))).toBe("This can't be undone.");
    await again({ permanent: true, restore: "You can restore it for 30 days." });
    expect(text(part("text"))).toBe("You can restore it for 30 days.");
  });

  it("counts several targets and names them", async () => {
    await show({
      target: ["Apollo", "Borealis", "Cassini"].map((name) => ({ id: name, name })),
      labels: { titleMany: { one: "Delete {count} project?", other: "Delete {count} projects?" } },
    });
    expect(screen.getByRole("dialog", { name: "Delete 3 projects?" })).toBeTruthy();
    expect(text(part("targets"))).toBe("Apollo, Borealis, and Cassini");
  });

  it("begins on Cancel, and gives the focus back", async () => {
    const opener = document.body.appendChild(document.createElement("button"));
    opener.focus();
    const onOpenChange = vi.fn();
    const { again } = await show({ onOpenChange });
    expect(document.activeElement).toBe(cancel());
    await press(cancel());
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
    await again({ target: undefined });
    expect(root()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("is cancelled by Escape, but not by one that ends a composition, nor by the backdrop", async () => {
    const onOpenChange = vi.fn();
    await show({ onOpenChange });
    fireEvent.keyDown(cancel(), { key: "Escape", isComposing: true });
    fireEvent.click(part("panel"));
    fireEvent.mouseDown(part("panel"));
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.keyDown(cancel(), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
    await frame();
    expect(root()).toBeNull();
  });

  it("is cancelled by the browser's own way back", async () => {
    const onOpenChange = vi.fn();
    await show({ onOpenChange });
    const event = new Event("cancel", { cancelable: true });
    act(() => void part("panel").dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes by itself without open, and opens again for the same target later", async () => {
    const { again } = await show();
    await press(cancel());
    expect(root()).toBeNull();
    await again({});
    expect(root()).toBeNull();
    await again({ target: undefined });
    await again({});
    expect(root()).not.toBeNull();
  });

  it("follows open where the host has it", async () => {
    const onOpenChange = vi.fn();
    const { again } = await show({ open: true, onOpenChange });
    await press(cancel());
    expect(part("panel").dataset.state).toBe("open");
    await again({ open: false, onOpenChange });
    expect(root()).toBeNull();
  });

  it("keeps the last target on show while it closes", async () => {
    const { again } = await show();
    // As long as the closing transition takes.
    const style = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ transitionDuration: "0.18s" } as CSSStyleDeclaration);
    await again({ target: undefined, groups: undefined });
    expect(part("panel").dataset.state).toBe("closed");
    expect(text(part("title"))).toBe("Delete Apollo?");
    expect(parts("row").length).toBeGreaterThan(0);
    act(() => void part("panel").dispatchEvent(new Event("transitionend", { bubbles: true })));
    expect(root()).toBeNull();
    style.mockRestore();
  });

  it("ignores an Enter that is still held down from opening it", async () => {
    const onOpenChange = vi.fn();
    await show({ onOpenChange });
    const held = fireEvent.keyDown(cancel(), { key: "Enter", repeat: true });
    // Prevented, so the browser makes no click of it.
    expect(held).toBe(false);
    expect(fireEvent.keyDown(cancel(), { key: "Enter" })).toBe(true);
  });

  it("changes every word, the theme, the class and the styling", async () => {
    await show({
      labels: { title: "{name} löschen?", cancel: "Abbrechen", confirm: "Löschen" },
      theme: "dark",
      className: "mine",
      unstyled: true,
    });
    expect(text(part("title"))).toBe("Apollo löschen?");
    expect([cancel(), confirm()].map(text)).toEqual(["Abbrechen", "Löschen"]);
    expect(root().className).toBe("mine");
    expect(root().dataset).toMatchObject({ theme: "dark", styled: "false" });
  });
});

describe("in the page", () => {
  it("is a named region that takes no focus", async () => {
    await show({ placement: "inline" });
    const region = screen.getByRole("region", { name: "Delete Apollo?" });
    expect(region.tagName).toBe("SECTION");
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(region, { key: "Escape" });
    expect(root()).not.toBeNull();
  });

  it("has a Cancel only where there is something to cancel", async () => {
    const { again } = await show({ placement: "inline" });
    expect(cancel()).toBeNull();
    const onOpenChange = vi.fn();
    await again({ placement: "inline", onOpenChange });
    await press(cancel());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("loading", () => {
  it("shows a skeleton and waits, then reads out what it found", async () => {
    const { fn, done } = slow<ImpactGroup[]>();
    const onConfirm = vi.fn();
    await show({ load: fn as never, onConfirm });
    expect(fn.mock.calls[0]?.[0]).toEqual(apollo);
    expect(part("skeleton").getAttribute("aria-hidden")).toBe("true");
    expect(hint()).toBe("Checking what goes with it");
    expect(off()).toBe(true);
    await press(confirm());
    expect(onConfirm).not.toHaveBeenCalled();
    await done(groups);
    expect(part("skeleton")).toBeNull();
    expect(off()).toBe(false);
    expect(hint()).toBe("");
    expect(text(document.querySelector('[data-widgo-sr][aria-live="polite"]'))).toContain(
      "2 issues will be deleted.",
    );
  });

  it("reads out eight groups, and counts the ones after that", async () => {
    await show({ groups: Array.from({ length: 11 }, (_, i) => ({ ...invoices, id: `${i}` })) });
    const said = text(document.querySelector('[data-widgo-sr][aria-live="polite"]'));
    expect(said?.match(/Invoices will stay\./g)).toHaveLength(8);
    expect(said).toMatch(/ 3 more\.$/);
    expect(parts("row")).toHaveLength(11);
  });

  it("says when it failed, and offers to try again", async () => {
    const { fn, done, fail } = slow<ImpactGroup[]>();
    const onConfirm = vi.fn();
    await show({ load: fn as never, onConfirm });
    await fail();
    expect(text(part("news"))).toBe("We couldn't check what goes with it. Try again");
    expect(off()).toBe(true);
    await press(confirm());
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(part("retry"));
    await press(part("retry"));
    expect(part("skeleton")).not.toBeNull();
    // The button that was pressed is gone; the keyboard isn't.
    expect(part("panel").contains(document.activeElement)).toBe(true);
    await done([invoices]);
    expect(text(part("news"))).toBe("");
    expect(off()).toBe(false);
  });

  it("may be deleted blind only where the host allows it", async () => {
    const onConfirm = vi.fn();
    const load = () => Promise.reject(new Error("offline"));
    await show({ load, onConfirm, allowUnknown: true });
    expect(text(part("news"))).toBe(
      "We couldn't check what goes with it. You can still delete it, without knowing. Try again",
    );
    await press(confirm());
    expect(onConfirm).toHaveBeenCalledWith({ choices: {}, groups: [], known: false });
  });

  it("lets the last target win", async () => {
    const { fn, done, signals } = slow<ImpactGroup[]>();
    const { again } = await show({ load: fn as never });
    await again({ target: { id: "b", name: "Borealis" } });
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
    await done([invoices], 1);
    await done(groups, 0);
    expect(text(part("title"))).toBe("Delete Borealis?");
    expect(parts("row")).toHaveLength(1);
  });

  it("aborts on close and on unmount, and passes the target it was given", async () => {
    const { fn, signals } = slow<ImpactGroup[]>();
    const both = [apollo, { id: "b", name: "Borealis" }];
    const { again, unmount } = await show({ load: fn as never, target: both });
    expect(fn.mock.calls[0]?.[0]).toEqual(both);
    await press(cancel());
    expect(signals[0]?.aborted).toBe(true);
    await again({ target: undefined });
    await again({});
    expect(signals[1]?.aborted).toBe(false);
    unmount();
    expect(signals[1]?.aborted).toBe(true);
  });

  it("loads once for real under StrictMode", async () => {
    const { fn, signals, done } = slow<ImpactGroup[]>();
    await show({ load: fn as never }, true);
    expect(signals.filter((s) => !s.aborted)).toHaveLength(1);
    await done(groups);
    expect(parts("row")).toHaveLength(4);
  });

  it("says when nothing goes with it", async () => {
    await show({ groups: [] });
    expect(text(part("nothing"))).toBe("Nothing else goes with it.");
    expect(off()).toBe(false);
  });
});

describe("confirming with a button", () => {
  it("is busy, runs once, and closes when it is done", async () => {
    const { fn, done } = slow<undefined>();
    const onOpenChange = vi.fn();
    await show({ onConfirm: fn as never, onOpenChange });
    await press(confirm());
    expect(text(confirm())).toBe("Deleting");
    expect(off()).toBe(true);
    await press(confirm());
    // What was sent can't be taken back, so there is no pretending it can.
    expect(cancel().getAttribute("aria-disabled")).toBe("true");
    await press(cancel());
    fireEvent.keyDown(confirm(), { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
    await done(undefined);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
    await frame();
    expect(root()).toBeNull();
  });

  it("keeps everything when it fails", async () => {
    const { fn, fail, done } = slow<undefined>();
    await show({ onConfirm: fn as never, groups: [movable] });
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: select.options[2]?.value } });
    await press(confirm());
    await fail();
    expect(text(part("news"))).toBe("That didn't work. What you chose is still here.");
    expect(select.selectedOptions[0]?.text).toBe("Borealis");
    await press(confirm());
    expect(text(part("news"))).toBe("");
    await done(undefined);
    expect(fn.mock.calls.map((c) => (c as unknown[])[0])).toEqual(
      Array(2).fill({
        choices: { issues: { option: "move", target: "borealis" } },
        groups: [movable],
        known: true,
      }),
    );
  });

  it("shows what is new when the server says it changed, and asks again", async () => {
    const onConfirm = vi.fn(
      async (): Promise<ImpactAnswer | undefined> =>
        onConfirm.mock.calls.length > 1
          ? undefined
          : { groups: [{ ...issues, count: 9 }, invoices, people, { ...people, id: "guests" }] },
    );
    await show({ onConfirm });
    await press(confirm());
    expect(text(part("news"))).toBe("This has changed in the meantime. Please look again.");
    expect(parts("tag").map(text)).toEqual(["Updated", "New"]);
    expect(text(parts("row")[0])).toContain("9 issues");
    expect(off()).toBe(false);
    await press(confirm());
    await frame();
    expect(onConfirm).toHaveBeenCalledTimes(2);
    expect(root()).toBeNull();
  });

  it("doesn't take the second half of a double click for an answer to what is new", async () => {
    const onConfirm = vi.fn(async () => ({ groups: [people] }));
    await show({ onConfirm });
    await press(confirm(), { detail: 1 });
    await press(confirm(), { detail: 2 });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("leaves a panel alone that was unmounted while it was busy", async () => {
    const { fn, done } = slow<undefined>();
    const onOpenChange = vi.fn();
    const { unmount } = await show({ onConfirm: fn as never, onOpenChange });
    await press(confirm());
    unmount();
    await done(undefined);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes for the target it deleted, not for the next one", async () => {
    const { fn, done } = slow<undefined>();
    const onOpenChange = vi.fn();
    const { again } = await show({ onConfirm: fn as never, onOpenChange });
    await press(confirm());
    await again({ target: { id: "b", name: "Borealis" }, onOpenChange });
    await done(undefined);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(text(part("title"))).toBe("Delete Borealis?");
    expect(off()).toBe(false);
  });

  it("says what blocks it, and where to go", async () => {
    const onConfirm = vi.fn();
    const { again } = await show({ groups: [issues, stuck], onConfirm });
    expect(hint()).toBe("Something has to be sorted out first");
    expect(confirm().getAttribute("aria-describedby")).toBe(part("hint").id);
    expect(text(part("reason"))).toBe("2 payouts are still on their way. See payouts");
    const link = screen.getByRole("link", { name: "See payouts" });
    expect(link.getAttribute("href")).toBe("/payouts");
    await press(confirm());
    expect(document.activeElement).toBe(link);
    expect(onConfirm).not.toHaveBeenCalled();
    await again({
      groups: [{ ...stuck, blocking: { reason: "No.", href: "javascript:alert(1)" } }],
    });
    expect(part("reason").querySelector("a")).toBeNull();
  });
});

describe("on a server", () => {
  it("renders nothing, and hydrates without a mismatch", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const load = vi.fn(async () => groups);
    for (const placement of ["dialog", "inline"] as const) {
      const ui = (
        <StrictMode>
          <Impact {...props({ placement, load })} />
        </StrictMode>
      );
      const html = renderToString(ui);
      expect(html).toBe("");
      expect(load).not.toHaveBeenCalled();
      const host = document.body.appendChild(document.createElement("div"));
      host.innerHTML = html;
      const app = await act(async () => hydrateRoot(host, ui));
      await frame();
      expect(host.querySelector("[data-widgo-im-panel]")).not.toBeNull();
      await act(async () => app.unmount());
      load.mockClear();
    }
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

function App({ remove }: { remove: () => Promise<void> }) {
  const [target, setTarget] = useState<typeof apollo>();
  return (
    <>
      <button type="button" onClick={() => setTarget(apollo)}>
        Delete project
      </button>
      <Impact
        target={target}
        groups={groups}
        onConfirm={remove}
        onOpenChange={() => setTarget(undefined)}
      />
    </>
  );
}

describe("in an app", () => {
  it("needs one piece of state", async () => {
    const remove = vi.fn(async () => {});
    render(<App remove={remove} />);
    const opener = screen.getByRole("button", { name: "Delete project" });
    for (let i = 0; i < 2; i++) {
      opener.focus();
      await press(opener);
      await frame();
      await press(confirm());
      await frame();
      expect(root()).toBeNull();
      expect(document.activeElement).toBe(opener);
    }
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
