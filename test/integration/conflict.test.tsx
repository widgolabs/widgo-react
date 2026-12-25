import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Conflict, type ConflictVariant } from "../../src/conflict";
import {
  base,
  fields,
  frame,
  mine,
  part,
  parts,
  props,
  setUpConflict,
  show,
  slow,
  tearDownConflict,
  text,
  theirs,
} from "../helpers/conflict";

beforeEach(setUpConflict);
afterEach(() => {
  tearDownConflict();
  vi.restoreAllMocks();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const radio = (field: string, name: RegExp) =>
  within(screen.getByRole("radiogroup", { name: field })).getByRole("radio", { name });
const press = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
const variants: ConflictVariant[] = ["sides", "swap", "steps"];
const free = { mine: { ...base, city: "Rome" } };

describe("showing up", () => {
  it("renders nothing without a conflict, or when nothing clashes", async () => {
    const { again } = await show({ theirs: undefined });
    expect(part("panel")).toBeNull();
    await again(free);
    expect(part("panel")).toBeNull();
    expect(document.querySelector("[data-widgo-cf]")).toBeNull();
  });

  it("opens as a modal dialog named after who changed it, and takes focus", async () => {
    await show({ author: "Kim", at: "2026-12-26T09:30:00Z" });
    const dialog = screen.getByRole("dialog", { name: "Kim changed this too" });
    expect(dialog).toBe(part("panel"));
    expect(dialog.getAttribute("data-state")).toBe("open");
    expect(document.activeElement).toBe(dialog);
    expect(text(part("text"))).toMatch(/^Saved Dec 26, 2026, .*\. Choose/);
  });

  it("does without who and when, and takes a time in words as it is", async () => {
    const { again } = await show();
    expect(screen.getByRole("dialog", { name: "Someone else changed this too" })).toBeTruthy();
    expect(text(part("text"))).toBe("Choose what to keep. Nothing is saved until you do.");
    await again({ at: "2 minutes ago" });
    expect(text(part("header"))).toContain("Saved 2 minutes ago.");
  });

  for (const variant of variants) {
    for (const placement of ["dialog", "inline"] as const) {
      it(`shows ${variant} as ${placement}, under StrictMode too`, async () => {
        await show({ variant, placement }, true);
        const root = document.querySelector("[data-widgo-cf]") as HTMLElement;
        expect(root.dataset.variant).toBe(variant);
        expect(root.dataset.placement).toBe(placement);
        expect(part("panel").tagName).toBe(placement === "dialog" ? "DIALOG" : "SECTION");
        expect(part("panel").getAttribute("data-state")).toBe("open");
        expect(text(part("count"))).toBe("3 choices left");
      });
    }
  }

  it("inline is a named region that leaves focus alone and is announced", async () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await show({ placement: "inline" });
    expect(screen.getByRole("region", { name: "Someone else changed this too" })).toBe(
      part("panel"),
    );
    expect(document.activeElement).toBe(field);
    expect(part("note").getAttribute("aria-live")).toBe("polite");
    expect(text(part("note"))).toBe("Someone else changed this too");
  });

  it("passes on the theme, the class and unstyled", async () => {
    await show({ theme: "dark", className: "mine", unstyled: true });
    const root = document.querySelector("[data-widgo-cf]") as HTMLElement;
    expect(root.dataset.theme).toBe("dark");
    expect(root.className).toBe("mine");
    expect(root.dataset.styled).toBe("false");
  });
});

describe("saving", () => {
  it("is blocked while choices are left: says how many and goes to the first", async () => {
    const onResolve = vi.fn();
    await show({ onResolve });
    const save = button("Save");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(save.getAttribute("aria-describedby") as string)).toBe(
      part("count"),
    );
    expect(part("count").getAttribute("role")).toBe("status");
    fireEvent.click(radio("Name", /^Yours/));
    expect(text(part("count"))).toBe("2 choices left");
    const before = part("count").firstElementChild;
    await press(save);
    expect(onResolve).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(radio("Phone", /^Yours/));
    // The same words in a new element, so they are read out again.
    expect(part("count").firstElementChild).not.toBe(before);
    expect(text(part("count"))).toBe("2 choices left");
  });

  it("hands over the merged record and what was chosen, then closes", async () => {
    const onResolve = vi.fn();
    const onOpenChange = vi.fn();
    const onCancel = vi.fn();
    await show({ onResolve, onOpenChange, onCancel });
    fireEvent.click(radio("Name", /^Yours/));
    fireEvent.click(radio("Phone", /^Theirs/));
    fireEvent.click(radio("Notes", /^Theirs/));
    expect(text(part("count"))).toBe("All settled");
    expect(button("Save").hasAttribute("aria-disabled")).toBe(false);
    await press(button("Save"));
    expect(onResolve).toHaveBeenCalledTimes(1);
    const [merged, details] = onResolve.mock.calls[0] as [unknown, { choices: unknown }];
    expect(merged).toEqual({
      name: "Ada M. Berg",
      phone: "555 0199",
      city: "Rome",
      note: "Call before noon, ask for Ada",
      vip: true,
    });
    expect(details.choices).toEqual({
      name: { from: "mine", value: "Ada M. Berg" },
      phone: { from: "theirs", value: "555 0199" },
      note: { from: "theirs", value: "Call before noon, ask for Ada" },
    });
    expect(part("panel")).toBeNull();
    expect(onOpenChange.mock.calls).toEqual([[false]]);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("shows that it is saving, once, with the choices locked", async () => {
    const { onResolve, done } = slow();
    await show({ onResolve, prefer: "mine" });
    fireEvent.click(button("Save"));
    const saving = button("Saving");
    expect(saving.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(saving);
    expect(onResolve).toHaveBeenCalledTimes(1);
    expect(button("Use all theirs").closest("fieldset")?.disabled).toBe(true);
    expect(saving.closest("fieldset")).toBeNull();
    await done();
    expect(part("panel")).toBeNull();
  });

  it("keeps the choices when it fails, says so, and tries again", async () => {
    const { onResolve, fail, done } = slow();
    await show({ onResolve, prefer: "mine" });
    fireEvent.click(radio("Name", /^Theirs/));
    fireEvent.click(button("Save"));
    expect(text(part("note"))).toBe("");
    await fail();
    expect(text(part("note"))).toBe("That didn't save. Your choices are still here.");
    expect((radio("Name", /^Theirs/) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(button("Try again"));
    await done();
    expect(onResolve).toHaveBeenCalledTimes(2);
    expect(part("panel")).toBeNull();
  });

  it("shows up when saving without a question fails", async () => {
    const { onResolve, fail } = slow();
    await show({ ...free, onResolve, autoResolve: true });
    expect(onResolve).toHaveBeenCalledTimes(1);
    expect(part("panel")).toBeNull();
    await fail();
    await frame();
    expect(text(part("note"))).toBe("That didn't save. Your choices are still here.");
    expect(button("Try again")).toBeTruthy();
  });

  it("comes back if it was closed during a save that then fails", async () => {
    const { onResolve, fail } = slow();
    const onOpenChange = vi.fn();
    const onCancel = vi.fn();
    await show({ onResolve, prefer: "mine", onOpenChange, onCancel });
    fireEvent.click(button("Save"));
    fireEvent.click(button("Close"));
    await frame();
    expect(part("panel")).toBeNull();
    // They have been handed over to be saved: nothing was cancelled.
    expect(onCancel).not.toHaveBeenCalled();
    await fail();
    await frame();
    expect(part("panel")).not.toBeNull();
    expect(onOpenChange.mock.calls).toEqual([[false], [true]]);
  });

  it("copes with being unmounted while a save runs", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { onResolve, done } = slow();
    const { unmount } = await show({ onResolve, prefer: "mine" });
    fireEvent.click(button("Save"));
    unmount();
    await done({ theirs: { ...theirs, name: "Later" } });
    expect(error).not.toHaveBeenCalled();
  });
});

describe("closing", () => {
  it("by Escape, the button or Back to editing hands the choices so far to the host", async () => {
    for (const close of [
      () => fireEvent.keyDown(part("panel"), { key: "Escape" }),
      () => fireEvent.click(button("Close")),
      () => fireEvent.click(button("Back to editing")),
      () => fireEvent(part("panel"), new Event("cancel", { cancelable: true })),
    ]) {
      const onCancel = vi.fn();
      const onOpenChange = vi.fn();
      const opener = document.createElement("button");
      document.body.append(opener);
      opener.focus();
      const { unmount } = await show({ onCancel, onOpenChange });
      fireEvent.click(radio("Name", /^Yours/));
      act(() => void close());
      await frame();
      expect(part("panel")).toBeNull();
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onCancel.mock.calls[0]?.[0]).toMatchObject({
        choices: { name: { from: "mine", value: "Ada M. Berg" } },
      });
      expect(onOpenChange.mock.calls).toEqual([[false]]);
      expect(document.activeElement).toBe(opener);
      unmount();
    }
  });

  it("isn't done by a press on the backdrop", async () => {
    await show();
    fireEvent.click(part("panel"), { clientX: 1, clientY: 1 });
    expect(part("panel").getAttribute("data-state")).toBe("open");
  });

  it("stays closed for this conflict, and opens for the next", async () => {
    const { again } = await show();
    fireEvent.click(button("Close"));
    await again({ theirs: { ...theirs, name: "Ada B" } });
    expect(part("panel")).toBeNull();
    await again({ theirs: undefined });
    await again({});
    expect(part("panel")).not.toBeNull();
  });

  it("follows `open`, and keeps the choices while hidden", async () => {
    const onOpenChange = vi.fn();
    const { again } = await show({ open: true, onOpenChange });
    fireEvent.click(radio("Name", /^Yours/));
    fireEvent.click(button("Close"));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(part("panel").getAttribute("data-state")).toBe("open");
    await again({ open: false });
    expect(part("panel")).toBeNull();
    await again({ open: true });
    expect(text(part("count"))).toBe("2 choices left");
  });

  it("closes when the host drops the conflict, with its content still there on the way out", async () => {
    const style = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ transitionDuration: "0.2s" } as CSSStyleDeclaration);
    const { again } = await show();
    await again({ theirs: undefined });
    expect(part("panel").getAttribute("data-state")).toBe("closed");
    expect(screen.getAllByRole("radiogroup", { hidden: true })).toHaveLength(3);
    act(() => void part("panel").dispatchEvent(new Event("transitionend")));
    expect(part("panel")).toBeNull();
    style.mockRestore();
  });

  it("puts focus back after an inline one, if it was inside", async () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    await show({ placement: "inline" });
    button("Close").focus();
    fireEvent.click(button("Close"));
    expect(document.activeElement).toBe(opener);
  });
});

describe("a newer version while open", () => {
  it("keeps the choices that still apply and names the fields to look at", async () => {
    const { again } = await show();
    fireEvent.click(radio("Name", /^Yours/));
    fireEvent.click(radio("Phone", /^Yours/));
    await again({ theirs: { ...theirs, name: "Ada Bjork", city: "Bern" } });
    expect(text(part("note"))).toBe("This was changed again. Please look at Name and City.");
    expect(text(part("count"))).toBe("3 choices left");
    expect((radio("Phone", /^Yours/) as HTMLInputElement).checked).toBe(true);
    expect(parts("new").map((el) => text(el.parentElement))).toEqual(["Name New", "City New"]);
  });

  it("says so when every choice still applies", async () => {
    const { again } = await show({ prefer: "mine" });
    await again({ theirs: { ...theirs, vip: false } });
    expect(text(part("note"))).toBe("This was changed again. Your choices still apply.");
  });

  it("comes from the save's answer too", async () => {
    const { onResolve, done } = slow();
    await show({ onResolve, prefer: "mine", author: "Kim" });
    fireEvent.click(button("Save"));
    await done({ theirs: { ...theirs, name: "Ada Bjork" }, author: "Sam" });
    expect(screen.getByRole("dialog", { name: "Sam changed this too" })).toBeTruthy();
    expect(text(part("note"))).toBe("This was changed again. Please look at Name.");
  });

  it("keeps focus inside when the focused field is gone", async () => {
    const { again } = await show();
    radio("Name", /^Yours/).focus();
    await again({ theirs: { ...theirs, name: base.name } });
    expect(document.activeElement).toBe(part("panel"));
  });

  it("can still be saved when no clash is left", async () => {
    const onResolve = vi.fn();
    const { again } = await show({ onResolve });
    await again({ theirs: { ...base, vip: true } });
    expect(text(part("count"))).toBe("All settled");
    await press(button("Save"));
    expect(onResolve.mock.calls[0]?.[0]).toEqual({ ...mine, vip: true });
  });
});

describe("what was combined", () => {
  it("is counted, and listed when opened", async () => {
    await show();
    const details = part("combined") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(text(details.querySelector("summary"))).toBe("2 other changes were combined");
    expect([...details.querySelectorAll("li")].map(text)).toEqual([
      "City Rome Yours",
      "VIP Yes Theirs",
    ]);
  });

  it("is in the order of the fields, not of the record", async () => {
    await show({ fields: [...fields].reverse() });
    const items = [...part("combined").querySelectorAll("li")];
    expect(items.map(text)).toEqual(["VIP Yes Theirs", "City Rome Yours"]);
  });

  it("is in the singular for one, and not there for none", async () => {
    const { again } = await show({ theirs: { ...theirs, vip: false } });
    expect(text(part("combined").querySelector("summary"))).toBe("1 other change was combined");
    await again({ theirs: { ...theirs, vip: false }, mine: { ...mine, city: base.city } });
    expect(part("combined")).toBeNull();
  });
});

describe("a deleted record", () => {
  for (const variant of variants) {
    it(`offers to keep mine or accept it, in ${variant}`, async () => {
      const onResolve = vi.fn();
      await show({ variant, onResolve, theirs: null, author: "Kim" });
      expect(screen.getByRole("dialog", { name: "Kim deleted this" })).toBeTruthy();
      expect([...part("list").querySelectorAll("li")].map(text)).toEqual([
        "Name Ada M. Berg",
        "Phone Empty",
        "City Rome",
        "Notes Call after noon",
      ]);
      await press(button("Keep mine"));
      expect(onResolve.mock.calls[0]?.[0]).toEqual(mine);
    });
  }

  it("is accepted with null", async () => {
    const onResolve = vi.fn();
    await show({ onResolve, theirs: null });
    expect(screen.getByRole("dialog", { name: "This was deleted" })).toBeTruthy();
    await press(button("Accept the deletion"));
    expect(onResolve.mock.calls[0]?.[0]).toBeNull();
    expect(part("panel")).toBeNull();
  });
});

describe("labels", () => {
  it("can all be replaced", async () => {
    await show({
      author: "Kim",
      locale: "de",
      labels: {
        titleBy: "{author} hat das auch geändert",
        left: { one: "Noch {count} Entscheidung", other: "Noch {count} Entscheidungen" },
        combined: "{count} kombiniert",
      },
    });
    expect(screen.getByRole("dialog", { name: "Kim hat das auch geändert" })).toBeTruthy();
    expect(text(part("count"))).toBe("Noch 3 Entscheidungen");
    expect(text(part("combined").querySelector("summary"))).toBe("2 kombiniert");
  });
});

describe("server rendering", () => {
  it("renders nothing on the server and opens after hydration without a mismatch", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const recoverable = vi.fn();
    const app = () => <Conflict {...props({ at: new Date(0) })} />;
    const container = document.createElement("div");
    expect(renderToString(app())).toBe("");
    document.body.append(container);
    const root = await act(async () =>
      hydrateRoot(container, app(), { onRecoverableError: recoverable }),
    );
    await frame();
    expect(part("panel").getAttribute("data-state")).toBe("open");
    expect(error).not.toHaveBeenCalled();
    expect(recoverable).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});

describe("idle", () => {
  it("adds no listeners or timers to the page, open or closed", async () => {
    const spies = [
      vi.spyOn(window, "addEventListener"),
      vi.spyOn(document, "addEventListener"),
      vi.spyOn(globalThis, "setInterval"),
    ];
    render(<Conflict {...props()} />);
    // React itself adds listeners to its container, never to these two.
    const added = spies.flatMap((s) => s.mock.calls.map(([type]) => type));
    expect(added.filter((t) => t !== "error" && t !== "selectionchange")).toEqual([]);
    await frame();
  });
});
