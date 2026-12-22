import { act, cleanup, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ChangelogEntry, useChangelog } from "../../src/changelog";
import { EntryList, formatDate, safeUrl, sortEntries } from "../../src/changelog/entries";
import { defaultChangelogLabels } from "../../src/changelog/labels";
import { changelogTracker, forgetChangelogTrackers } from "../../src/core/changelog";

const DAY = 864e5;
const NOW = Date.parse("2026-12-22T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);

const entries: ChangelogEntry[] = [
  { id: "old", date: daysAgo(40), title: "Exports" },
  {
    id: "dark",
    date: daysAgo(2),
    title: "Dark mode",
    body: <p>Follows your system.</p>,
    tag: "New",
    image: { src: "/dark.png", alt: "The dark theme" },
    href: "/changelog/dark",
  },
  { id: "fix", date: daysAgo(5), title: "Faster search", href: "javascript:alert(1)" },
];

beforeEach(() => {
  localStorage.clear();
  forgetChangelogTrackers();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function list(layout: "timeline" | "cards" | "compact", unread: string[] = []) {
  return render(
    <EntryList
      entries={sortEntries(entries)}
      layout={layout}
      unread={new Set(unread)}
      labels={defaultChangelogLabels}
      locale="en-US"
    />,
  );
}

describe("sortEntries and formatDate", () => {
  it("sorts newest first, with dates that don't parse last, without touching the input", () => {
    const input = [...entries, { id: "bad", date: "soon", title: "Bad" }];
    expect(sortEntries(input).map((e) => e.id)).toEqual(["dark", "fix", "old", "bad"]);
    expect(input[0]?.id).toBe("old");
  });

  it("formats an ISO date as that calendar day, and a Date in local time", () => {
    expect(formatDate("2026-12-20", "en-US")).toEqual(["Dec 20, 2026", "2026-12-20"]);
    const date = new Date(2026, 0, 5, 10);
    expect(formatDate(date, "en-US")).toEqual(["Jan 5, 2026", date.toISOString()]);
    expect(formatDate("2026-12-20T23:30:00Z", "en-US")[1]).toBe("2026-12-20T23:30:00Z");
    expect(formatDate("soon", "en-US")).toEqual(["soon", undefined]);
  });

  it("allows http, https, mailto, tel and relative links, nothing else", () => {
    expect(safeUrl("/a")).toBe("/a");
    expect(safeUrl("https://x.dev/a")).toBe("https://x.dev/a");
    expect(safeUrl("mailto:a@b.c")).toBe("mailto:a@b.c");
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl(" java\tscript:alert(1)")).toBeUndefined();
    expect(safeUrl("data:text/html,x")).toBeUndefined();
    expect(safeUrl("http://[")).toBeUndefined();
    expect(safeUrl(undefined)).toBeUndefined();
    expect(safeUrl("mailto:a@b.c", true)).toBeUndefined();
    expect(safeUrl("blob:https://x.dev/1", true)).toBe("blob:https://x.dev/1");
  });
});

describe("EntryList", () => {
  it("timeline: a list of entries with a date, tag, title, body, lazy image and read more", () => {
    list("timeline", ["dark"]);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    const dark = items[0] as HTMLElement;
    expect(dark.getAttribute("data-unread")).toBe("");
    expect(items[1]?.hasAttribute("data-unread")).toBe(false);
    const time = dark.querySelector("time") as HTMLTimeElement;
    expect(time.dateTime).toBe(daysAgo(2));
    expect(time.textContent).toBe("Dec 20, 2026");
    expect(within(dark).getByText("New", { selector: "[data-widgo-cl-tag]" })).toBeTruthy();
    expect(within(dark).getByRole("heading", { name: /Dark mode/ })).toBeTruthy();
    expect(within(dark).getByText("Follows your system.")).toBeTruthy();
    const img = within(dark).getByRole("img", { name: "The dark theme" });
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("decoding")).toBe("async");
    expect(within(dark).getByRole("link", { name: "Read more" }).getAttribute("href")).toBe(
      "/changelog/dark",
    );
    // The unread entry tells screen readers too.
    expect(within(dark).getByText("New", { selector: "[data-widgo-sr]" })).toBeTruthy();
    // The unsafe link is dropped.
    expect(within(items[1] as HTMLElement).queryByRole("link")).toBeNull();
    const parts = [...dark.querySelectorAll("[data-widgo-cl-date],[data-widgo-cl-image]")];
    expect(parts.map((p) => p.tagName)).toEqual(["TIME", "IMG"]);
  });

  it("cards: the image comes first", () => {
    list("cards");
    const dark = screen.getAllByRole("listitem")[0] as HTMLElement;
    const first = dark.querySelector("[data-widgo-cl-image],[data-widgo-cl-date]");
    expect(first?.tagName).toBe("IMG");
  });

  it("compact: a thumbnail, the title as the row's link and no read more", () => {
    list("compact");
    const dark = screen.getAllByRole("listitem")[0] as HTMLElement;
    expect(within(dark).getByRole("link", { name: "Dark mode" }).getAttribute("href")).toBe(
      "/changelog/dark",
    );
    expect(within(dark).queryByRole("link", { name: "Read more" })).toBeNull();
    expect(dark.querySelector("[data-widgo-cl-image]")?.getAttribute("loading")).toBe("lazy");
    expect(within(dark).getByText("Follows your system.")).toBeTruthy();
    const plain = screen.getAllByRole("listitem")[2] as HTMLElement;
    expect(within(plain).queryByRole("link")).toBeNull();
    expect(within(plain).getByRole("heading", { name: "Exports" })).toBeTruthy();
  });

  it("drops an unsafe image", () => {
    render(
      <EntryList
        entries={[
          { id: "a", date: daysAgo(1), title: "A", image: { src: "javascript:x", alt: "x" } },
        ]}
        layout="timeline"
        unread={new Set()}
        labels={defaultChangelogLabels}
      />,
    );
    expect(document.querySelector("img")).toBeNull();
  });
});

describe("useChangelog", () => {
  it("counts the unread entries and shares them with a tracker on the same key", () => {
    const { result } = renderHook(() => useChangelog(entries));
    expect(result.current.unread).toBe(2);
    expect(result.current.open).toBe(false);
    act(() => changelogTracker().markSeen(entries));
    expect(result.current.unread).toBe(0);
  });

  it("opens and closes, and marks everything seen on request", () => {
    const { result } = renderHook(() =>
      useChangelog(entries, { storageKey: "mine", unreadDays: 60, defaultOpen: true }),
    );
    expect(result.current.open).toBe(true);
    expect(result.current.unread).toBe(3);
    act(() => result.current.setOpen(false));
    expect(result.current.open).toBe(false);
    act(() => result.current.markSeen());
    expect(result.current.unread).toBe(0);
    expect(localStorage.getItem("mine")).not.toBeNull();
  });

  it("without storage keeps its count for this page only", () => {
    const { result } = renderHook(() => useChangelog(entries, { storageKey: null }));
    act(() => result.current.markSeen());
    expect(result.current.unread).toBe(0);
    expect(localStorage.length).toBe(0);
  });
});
