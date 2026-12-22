import { Changelog, type ChangelogEntry, useChangelog } from "@widgo/react/changelog";
import "@widgo/react/changelog.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?placement=, ?layout=, ?launcher=, ?announce=, ?position=,
// ?surface=, ?theme=, ?dir=rtl, ?empty (no entries), and ?reset (forgets what was seen on
// load; the page's "Forget what I saw" button does the same at any time).
const params = new URLSearchParams(location.search);
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";
const KEY = "ledgerly-updates";
if (params.has("reset")) localStorage.removeItem(KEY);

const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};

// Dates relative to today, so the first-visit window always holds the same three entries.
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

const entries: ChangelogEntry[] = params.has("empty")
  ? []
  : [
      {
        id: "dark-mode",
        date: daysAgo(2),
        title: "Dark mode",
        tag: "New",
        body: (
          <p>
            Every screen now follows your system theme. Switch it any time from Settings →
            Appearance.
          </p>
        ),
        image: { src: "/changelog/dark-mode.svg", alt: "The invoice list in dark mode" },
        href: "#dark-mode",
      },
      {
        id: "faster-search",
        date: daysAgo(6),
        title: "Search that keeps up with you",
        tag: "Improved",
        body: (
          <p>Results appear as you type, and you can search by client, amount or invoice number.</p>
        ),
        image: { src: "/changelog/search.svg", alt: "" },
      },
      {
        id: "pdf-fix",
        date: daysAgo(12),
        title: "PDF totals line up again",
        tag: "Fix",
        body: <p>Long client names no longer push the totals column off the page.</p>,
      },
      {
        id: "reports",
        date: daysAgo(35),
        title: "Monthly reports",
        tag: "New",
        body: (
          <ul>
            <li>Revenue by month and by client</li>
            <li>Export to CSV in one click</li>
          </ul>
        ),
        image: { src: "/changelog/reports.svg", alt: "A bar chart of monthly revenue" },
        href: "#reports",
      },
      {
        id: "reminders",
        date: daysAgo(60),
        title: "Automatic payment reminders",
        body: <p>Choose when Ledgerly nudges a client about an unpaid invoice.</p>,
      },
      {
        id: "currencies",
        date: daysAgo(95),
        title: "Thirty new currencies",
        tag: "New",
        body: <p>Invoice in your client's currency; totals convert at the day's rate.</p>,
      },
    ];

const seen: string[][] = [];
// Exposed for the e2e suite, which reads what the host received.
Object.assign(window, { changelogSeen: seen });

function App() {
  const launcher = one("launcher", ["icon", "tab", "none"] as const);
  // The host's own button, for launcher=none.
  const menu = useChangelog(entries, { storageKey: KEY });
  return (
    <>
      <p>
        {launcher === "none" && (
          <button type="button" onClick={() => menu.setOpen(true)}>
            What's new{menu.unread > 0 ? ` (${menu.unread})` : ""}
          </button>
        )}{" "}
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem(KEY);
            location.reload();
          }}
        >
          Forget what I saw
        </button>
      </p>
      <Changelog
        entries={entries}
        storageKey={KEY}
        placement={one("placement", ["popover", "drawer", "modal"] as const)}
        layout={one("layout", ["timeline", "cards", "compact"] as const)}
        launcher={launcher}
        announce={one("announce", ["none", "toast", "spotlight"] as const)}
        position={one("position", ["end", "start"] as const)}
        surface={one("surface", ["solid", "glow", "frosted"] as const)}
        theme={one("theme", ["light", "dark"] as const)}
        moreHref="#changelog"
        onSeen={(ids) => seen.push(ids)}
        {...(launcher === "none" ? { open: menu.open, onOpenChange: menu.setOpen } : {})}
      />
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
