import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useWhileAway,
  WhileAway,
  type WhileAwayGroup,
  type WhileAwayItem,
  type WhileAwayProps,
} from "../../src/away";
import { forgetAwayTrackers } from "../../src/core/away";

const MIN = 6e4;
const HOUR = 60 * MIN;
const NOW = Date.parse("2026-12-25T09:00:00Z");
const LEFT = NOW - 14 * HOUR;
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString();

const groups: Record<string, WhileAwayGroup> = {
  comments: {
    label: "Comments",
    count: { one: "comment", other: "comments" },
    icon: <i data-testid="bubble" />,
  },
  orders: { label: "Orders", count: { one: "order", other: "orders" } },
  jobs: { label: "Jobs" },
};

const items: WhileAwayItem[] = [
  { id: "seen", date: ago(20), title: "Seen before leaving", group: "jobs" },
  { id: "c1", date: ago(1), title: "Mara replied", group: "comments", href: "/files#c1" },
  { id: "c2", date: ago(2), title: "Jon replied", group: "comments", meta: "Lookbook" },
  {
    id: "o1",
    date: ago(6),
    title: "Order 1042 needs an address",
    group: "orders",
    importance: 1,
    image: { src: "/order.png" },
    action: { label: "Fix address", href: "/orders/1042" },
  },
  { id: "c3", date: ago(8), title: "Ana replied", group: "comments" },
];

const leftAt = (a: number, w: [number, number] | null = null) =>
  localStorage.setItem("widgo-away", JSON.stringify({ a, w }));
const stored = () => JSON.parse(localStorage.getItem("widgo-away") ?? "null");

beforeEach(() => {
  localStorage.clear();
  forgetAwayTrackers();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  leftAt(LEFT);
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ui = (props: Partial<WhileAwayProps> = {}) => (
  <StrictMode>
    <WhileAway items={items} groups={groups} locale="en" {...props} />
  </StrictMode>
);
const mount = (props?: Partial<WhileAwayProps>) => render(ui(props));
const reload = (props?: Partial<WhileAwayProps>) => {
  cleanup();
  forgetAwayTrackers();
  return mount(props);
};
const frame = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
const root = () => document.querySelector("[data-widgo-aw]") as HTMLElement | null;
const card = () => screen.queryByRole("region", { name: "While you were away" });
const names = () =>
  [...document.querySelectorAll("[data-widgo-aw-name]")].map((n) => n.textContent);
const dismiss = () => fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

describe("WhileAway", () => {
  it("greets a returning visitor with how long, the counts and what happened", async () => {
    mount();
    const el = within(card() as HTMLElement);
    expect(el.getByRole("heading", { level: 2, name: "While you were away" })).toBeTruthy();
    expect(el.getByText("14 hours since your last visit")).toBeTruthy();
    expect(el.queryByText("Seen before leaving")).toBeNull();
    expect(root()?.getAttribute("data-state")).toBe("closed");
    await frame();
    expect(root()?.getAttribute("data-state")).toBe("open");
  });

  it("shows nothing at all on a first visit, after a short break or with nothing to say", () => {
    localStorage.clear();
    const { container } = mount();
    expect(container.innerHTML).toBe("");

    leftAt(NOW - HOUR);
    expect(reload().container.innerHTML).toBe("");

    leftAt(LEFT);
    expect(reload({ items: [items[0] as WhileAwayItem] }).container.innerHTML).toBe("");
    leftAt(LEFT);
    expect(reload({ items: [] }).container.innerHTML).toBe("");
  });

  it("waits for late items and keeps the digest across reloads until dismissed", () => {
    mount({ items: undefined });
    expect(card()).toBeNull();
    vi.setSystemTime(NOW + MIN);
    const { rerender } = reload({ items: undefined });
    expect(card()).toBeNull();
    rerender(ui());
    expect(card()).not.toBeNull();
    vi.setSystemTime(NOW + 2 * MIN);
    reload();
    expect(card()).not.toBeNull();
    dismiss();
    expect(card()).toBeNull();
    reload();
    expect(card()).toBeNull();
  });

  it("shows items that replace an empty cached list, also under strict mode", () => {
    const { rerender } = mount({ items: [] });
    expect(card()).toBeNull();
    rerender(ui());
    expect(card()).not.toBeNull();
  });

  it("calls onDismiss and leaves nothing behind", () => {
    const onDismiss = vi.fn();
    const { container } = mount({ onDismiss });
    dismiss();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(container.innerHTML).toBe("");
    expect(stored()).toEqual({ a: NOW, w: null });
  });

  it("goes when another tab dismissed it", () => {
    mount();
    leftAt(NOW);
    act(() => {
      window.dispatchEvent(new Event("storage"));
    });
    expect(card()).toBeNull();
  });

  it("keeps the visitor's place in the page when focus was inside", async () => {
    render(
      <div>
        {ui()}
        <button type="button">Next</button>
      </div>,
    );
    await frame();
    screen.getByRole("button", { name: "Dismiss" }).focus();
    dismiss();
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(root());
    expect(root()?.getAttribute("data-state")).toBe("parked");
    act(() => screen.getByRole("button", { name: "Next" }).focus());
    expect(root()).toBeNull();
  });

  it("says what happened, politely", async () => {
    mount();
    const status = document.querySelector("[aria-live=polite]") as HTMLElement;
    expect(status.textContent).toBe("");
    await waitFor(() =>
      expect(status.textContent).toBe("While you were away. 1 order, 3 comments"),
    );
  });

  it("folds up the gap of a flex column", () => {
    const { container } = render(
      <div style={{ display: "flex", flexDirection: "column", rowGap: "24px" }}>{ui()}</div>,
    );
    expect(container.firstElementChild).not.toBeNull();
    expect(root()?.style.getPropertyValue("--widgo-aw-gap")).toBe("24px");
  });

  it("passes the look on as attributes", () => {
    mount({
      className: "host",
      surface: "frosted",
      theme: "dark",
      unstyled: true,
      placement: "corner",
      position: "start",
      list: "events",
      summary: "written",
    });
    const el = root() as HTMLElement;
    expect(el.className).toBe("host");
    expect({ ...el.dataset }).toMatchObject({
      surface: "frosted",
      theme: "dark",
      styled: "false",
      placement: "corner",
      position: "start",
      list: "events",
      summary: "written",
    });
  });
});

describe("summary", () => {
  it("counts every group with something in it, in the order of the list", () => {
    mount({ max: 1 });
    const pairs = [...document.querySelectorAll("[data-widgo-aw-count]")].map((c) => [
      c.querySelector("dt")?.textContent,
      c.querySelector("dd")?.textContent,
    ]);
    expect(pairs).toEqual([
      ["order", "1"],
      ["comments", "3"],
    ]);
  });

  it("names a group without words by its label, or by itself", () => {
    mount({
      items: [
        { id: "a", date: ago(1), title: "Export ready", group: "jobs" },
        { id: "b", date: ago(2), title: "Paid", group: "Payments" },
      ],
    });
    expect([...document.querySelectorAll("dt")].map((d) => d.textContent)).toEqual([
      "Jobs",
      "Payments",
    ]);
  });

  it("shows the host's text, and never makes one up", () => {
    const { rerender } = mount({ summary: "written", text: <b>Quiet night.</b> });
    expect(screen.getByText("Quiet night.")).toBeTruthy();
    expect(document.querySelector("dl")).toBeNull();
    rerender(ui({ summary: "written" }));
    expect(document.querySelector("[data-widgo-aw-text]")).toBeNull();
    expect(document.querySelector("dl")).toBeNull();
  });
});

describe("list", () => {
  it("ties names together when the host's ids and group names have spaces", () => {
    const own = [
      { id: "job 1", date: ago(1), title: "Export ready", group: "Finished jobs" },
      { id: "job 2", date: ago(2), title: "Import ready", group: "Finished jobs" },
    ].map((i) => ({ ...i, action: { label: "Open" } }));
    mount({ items: own });
    expect(screen.getByRole("list", { name: "Finished jobs" })).toBeTruthy();
    reload({ items: own, list: "events" });
    const describedBy = screen
      .getAllByRole("button", { name: "Open" })
      .map((b) => document.getElementById(b.getAttribute("aria-describedby") ?? "")?.textContent);
    expect(describedBy).toEqual(["Export ready", "Import ready"]);
    for (const el of document.querySelectorAll("[id]")) expect(el.id).not.toMatch(/\s/);
  });

  it("grouped: headings over rows, with times and links but no actions", () => {
    mount();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Orders",
      "Comments",
    ]);
    expect(names()).toEqual([
      "Order 1042 needs an address",
      "Mara replied",
      "Jon replied",
      "Ana replied",
    ]);
    expect(screen.getByRole("link", { name: "Mara replied" }).getAttribute("href")).toBe(
      "/files#c1",
    );
    expect(screen.queryByRole("link", { name: "Fix address" })).toBeNull();
    const time = document.querySelector("time") as HTMLElement;
    expect(time.getAttribute("datetime")).toBe(ago(6));
    expect(time.textContent).toMatch(/6.*ago/);
    expect(screen.getByText("Lookbook")).toBeTruthy();
    expect(screen.getAllByTestId("bubble")).toHaveLength(1);
  });

  it("events: a tile per row, its own action, and the group's icon as a stand-in", () => {
    const onClick = vi.fn();
    mount({
      list: "events",
      items: [
        ...items,
        {
          id: "job",
          date: ago(3),
          title: "Export ready",
          group: "jobs",
          icon: <i data-testid="own" />,
          action: { label: "Download", onClick },
        },
      ],
    });
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
    const link = screen.getByRole("link", { name: "Fix address" });
    expect(link.getAttribute("href")).toBe("/orders/1042");
    // Several rows can say "Reply": the title tells them apart.
    const described = document.getElementById(link.getAttribute("aria-describedby") as string);
    expect(described?.textContent).toBe("Order 1042 needs an address");
    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    const img = document.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("/order.png");
    expect(img.getAttribute("alt")).toBe("");
    expect(screen.getByTestId("own")).toBeTruthy();
    expect(screen.getAllByTestId("bubble")).toHaveLength(3);
  });

  it("keeps a detail in another script in its own order", () => {
    mount();
    expect(document.querySelector("[data-widgo-aw-meta]")?.tagName).toBe("BDI");
  });

  it("events: no tiles when no row has a picture", () => {
    mount({
      list: "events",
      items: [{ id: "a", date: ago(1), title: "Export ready", group: "jobs" }],
    });
    expect(document.querySelector("[data-widgo-aw-media]")).toBeNull();
  });

  it("single: only the most important item with one button; the rest on request", () => {
    mount({ list: "single", max: 3 });
    expect(names()).toEqual(["Order 1042 needs an address"]);
    expect(screen.getByRole("link", { name: "Fix address" })).toBeTruthy();
    expect(screen.getByText("Orders")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "3 more" }));
    expect(names()).toHaveLength(4);
  });

  it("caps the rows, and N more toggles the rest in place", () => {
    mount({ max: 2 });
    expect(names()).toEqual(["Order 1042 needs an address", "Mara replied"]);
    const more = screen.getByRole("button", { name: "2 more" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    more.focus();
    fireEvent.click(more);
    expect(names()).toHaveLength(4);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(more.textContent).toBe("Show less");
    expect(document.activeElement).toBe(more);
    fireEvent.click(more);
    expect(names()).toHaveLength(2);
  });

  it("has no N more when everything fits, and always shows at least one row", () => {
    mount({ max: 4 });
    expect(document.querySelector("[data-widgo-aw-more]")).toBeNull();
    reload({ max: 0 });
    expect(names()).toHaveLength(1);
  });

  it("glides the list between the two heights, unless motion is reduced", () => {
    const animate = vi
      .spyOn(Element.prototype, "animate")
      .mockImplementation(() => ({ finish: () => {} }) as Animation);
    let height = 100;
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => {
      height += 50;
      return height;
    });
    try {
      mount({ max: 2 });
      expect(animate).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "2 more" }));
      expect(animate).toHaveBeenCalledTimes(1);
      expect(animate.mock.calls[0]?.[0]).toMatchObject({ height: ["150px", "200px"] });

      vi.stubGlobal("matchMedia", () => ({ matches: true }));
      fireEvent.click(screen.getByRole("button", { name: "Show less" }));
      expect(animate).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("drops unsafe URLs but keeps the words", () => {
    const evil = "java\tscript:alert(1)";
    const onClick = vi.fn();
    mount({
      list: "events",
      items: [
        {
          id: "x",
          date: ago(1),
          title: "Hello",
          group: "jobs",
          href: evil,
          image: { src: "data:image/svg+xml,<svg/>" },
          action: { label: "Open", href: evil, onClick },
        },
      ],
    });
    expect(document.querySelector("a")).toBeNull();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("Hello")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("corner", () => {
  it("never takes focus, isn't a dialog, and Esc inside dismisses it", () => {
    render(
      <div>
        <input aria-label="Search" />
        {ui({ placement: "corner" })}
      </div>,
    );
    const search = screen.getByRole("textbox", { name: "Search" });
    search.focus();
    expect(card()).not.toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(search);
    fireEvent.keyDown(search, { key: "Escape" });
    expect(card()).not.toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: "Dismiss" }), { key: "Escape" });
    expect(card()).toBeNull();
  });

  it("leaves Esc alone inline, where the page may use it", () => {
    mount();
    fireEvent.keyDown(screen.getByRole("button", { name: "Dismiss" }), { key: "Escape" });
    expect(card()).not.toBeNull();
  });
});

describe("words", () => {
  it("takes every label, plural and format from the host's language", async () => {
    mount({
      locale: "de",
      max: 1,
      groups: {
        comments: { label: "Kommentare", count: { one: "Kommentar", other: "Kommentare" } },
        orders: { label: "Bestellungen", count: { one: "Bestellung", other: "Bestellungen" } },
      },
      labels: {
        title: "Während Ihrer Abwesenheit",
        duration: "{duration} nicht hier",
        more: { one: "{n} weiterer Eintrag", other: "{n} weitere Einträge" },
        less: "Weniger anzeigen",
        dismiss: "Schließen",
      },
    });
    const el = within(screen.getByRole("region", { name: "Während Ihrer Abwesenheit" }));
    expect(el.getByText("14 Stunden nicht hier")).toBeTruthy();
    expect(el.getByText("Bestellung")).toBeTruthy();
    expect(el.getByText("Bestellungen")).toBeTruthy();
    expect(document.querySelector("time")?.textContent).toMatch(/^vor 6/);
    expect(el.getByRole("button", { name: "Schließen" })).toBeTruthy();
    fireEvent.click(el.getByRole("button", { name: "3 weitere Einträge" }));
    expect(el.getByRole("button", { name: "Weniger anzeigen" })).toBeTruthy();
  });
});

describe("the host's record", () => {
  it("does nothing while loading, then shows from the host's time and stores nothing", () => {
    localStorage.clear();
    const onLastSeen = vi.fn();
    const { rerender } = mount({ onLastSeen });
    expect(card()).toBeNull();
    expect(onLastSeen).not.toHaveBeenCalled();
    rerender(ui({ onLastSeen, lastSeen: new Date(LEFT).toISOString() }));
    expect(card()).not.toBeNull();
    expect(onLastSeen).not.toHaveBeenCalled();
    dismiss();
    expect(card()).toBeNull();
    expect(onLastSeen).toHaveBeenCalledTimes(1);
    expect(onLastSeen).toHaveBeenCalledWith(new Date(NOW));
    rerender(ui({ onLastSeen, lastSeen: NOW }));
    expect(card()).toBeNull();
    expect(onLastSeen).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });

  it("closes when the host learns of a later visit elsewhere", () => {
    const { rerender } = mount({ lastSeen: LEFT });
    expect(card()).not.toBeNull();
    rerender(ui({ lastSeen: new Date(NOW - MIN) }));
    expect(card()).toBeNull();
  });

  it("reads null as a first visit", () => {
    mount({ lastSeen: null });
    expect(card()).toBeNull();
  });
});

function Host({ data }: { data?: WhileAwayItem[] }) {
  const away = useWhileAway(data);
  return (
    <p>
      <output>{away.items.map((i) => i.id).join(" ") || "none"}</output>
      <span>{`${away.from?.toISOString()} ${away.to?.toISOString()}`}</span>
      <button type="button" onClick={away.dismiss}>
        Clear
      </button>
    </p>
  );
}

describe("useWhileAway", () => {
  it("gives the items, the absence and a dismissal shared with the component", () => {
    render(
      <>
        <Host data={items} />
        {ui()}
      </>,
    );
    expect(screen.getByText("o1 c1 c2 c3")).toBeTruthy();
    expect(screen.getByText(`${ago(14)} ${ago(0)}`)).toBeTruthy();
    expect(card()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("none")).toBeTruthy();
    expect(screen.getByText("undefined undefined")).toBeTruthy();
    expect(card()).toBeNull();
  });

  it("without items only keeps track of the visitor", () => {
    render(<Host />);
    expect(screen.getByText("none")).toBeTruthy();
    expect(stored()).toEqual({ a: NOW, w: [LEFT, NOW] });
  });
});

describe("server rendering", () => {
  it("renders nothing, then hydrates into the card without a mismatch", async () => {
    expect(renderToString(ui())).toBe("");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const onRecoverableError = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const app = await act(async () => hydrateRoot(container, ui(), { onRecoverableError }));
    expect(card()).not.toBeNull();
    // Reported from the start of the older window, though hydration first saw a first visit.
    expect(stored().w).toEqual([LEFT, NOW]);
    expect(error).not.toHaveBeenCalled();
    expect(onRecoverableError).not.toHaveBeenCalled();
    act(() => app.unmount());
  });

  it("keeps a digest that is already open when hydrating a second absence", async () => {
    leftAt(NOW - 10 * HOUR, [NOW - 30 * HOUR, NOW - 20 * HOUR]);
    const container = document.createElement("div");
    document.body.append(container);
    const app = await act(async () => hydrateRoot(container, ui()));
    expect(stored().w).toEqual([NOW - 30 * HOUR, NOW]);
    expect(screen.getByText("Seen before leaving")).toBeTruthy();
    act(() => app.unmount());
  });
});
