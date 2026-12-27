import { WhileAway, type WhileAwayItem } from "@widgo/react/away";
import "@widgo/react/away.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { groupsOf, itemsOf, words } from "./away-data";

// Development switches:
// - look: ?summary=, ?list=, ?placement=, ?position=, ?surface=, ?theme=, ?max=, ?unstyled,
//   ?dir=rtl, and ?lang=de (long words) or ?lang=ar (which also sets the direction);
// - state: ?gone=<hours> pretends the visitor left that long ago (on every load), ?first forgets
//   them, ?items=none, one, loading (never arrive) or late (after a second), ?min=<minutes>,
//   ?at=<ms> is the server's clock that the items are dated back from, ?server keeps the last
//   visit on a pretend server instead of in the widget's storage.
// Without ?gone or ?first the page behaves as in production.
const params = new URLSearchParams(location.search);
const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};
const number = (key: string): number | undefined =>
  params.has(key) ? Number(params.get(key)) : undefined;

const KEY = "loomhouse-away";
const SERVER = "loomhouse-server";
const lang = one("lang", ["de", "ar"] as const) ?? "en";
const theme = one("theme", ["light", "dark"] as const);
const text = words[lang];
const html = document.documentElement;
html.lang = lang;
if (theme) html.dataset.theme = theme;
if (lang === "ar" || params.get("dir") === "rtl") html.dir = "rtl";

const pretendGone = (hours: number) => {
  const at = Date.now() - hours * 36e5;
  localStorage.setItem(KEY, JSON.stringify({ a: at, w: null }));
  localStorage.setItem(SERVER, new Date(at).toISOString());
};
if (params.has("first")) {
  localStorage.removeItem(KEY);
  localStorage.removeItem(SERVER);
}
const gone = number("gone");
if (gone !== undefined) pretendGone(gone);

// What the host received, read by the e2e suite.
const log = { dismissed: 0, actions: [] as string[], saved: [] as string[] };
Object.assign(window, { awayLog: log });

const all = itemsOf(text, number("at") ?? Date.now(), (id) => log.actions.push(id));
const which = one("items", ["none", "one", "loading", "late"] as const);
const answer = which === "none" ? [] : which === "one" ? all.slice(0, 1) : all;

/** `value` after a while, like an answer from the network. */
function useLater<T>(value: T, ms: number): T | undefined {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (ms === Number.POSITIVE_INFINITY) return;
    const timer = setTimeout(() => setArrived(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return arrived ? value : undefined;
}

const WAIT = { loading: Number.POSITIVE_INFINITY, late: 1000 };

function App() {
  const late = useLater<WhileAwayItem[]>(answer, WAIT[which as keyof typeof WAIT] ?? 0);
  const hosted = params.has("server");
  const [server] = useState(() => (hosted ? localStorage.getItem(SERVER) : null));
  const lastSeen = useLater(server, 200);
  return (
    <>
      <header className="top">
        <strong>Loomhouse</strong>
        <nav aria-label="Main">
          <a href="#home" aria-current="page">
            Home
          </a>
          <a href="#orders">Orders</a>
          <a href="#products">Products</a>
          <a href="#lookbooks">Lookbooks</a>
        </nav>
      </header>
      <main>
        <h1>{text.greeting}</h1>
        <WhileAway
          items={which === "late" || which === "loading" ? late : answer}
          groups={groupsOf(text)}
          storageKey={KEY}
          summary={one("summary", ["counts", "written"] as const)}
          text={text.text}
          list={one("list", ["grouped", "events", "single"] as const)}
          placement={one("placement", ["inline", "corner"] as const)}
          position={one("position", ["end", "start"] as const)}
          surface={one("surface", ["solid", "glow", "frosted"] as const)}
          theme={theme}
          max={number("max")}
          minAway={params.has("min") ? Number(params.get("min")) * 6e4 : undefined}
          labels={text.labels}
          locale={lang}
          unstyled={params.has("unstyled")}
          onDismiss={() => log.dismissed++}
          {...(hosted && {
            lastSeen,
            onLastSeen: (at: Date) => {
              log.saved.push(at.toISOString());
              localStorage.setItem(SERVER, at.toISOString());
            },
          })}
        />
        <section className="orders" aria-label="To ship today">
          <h2>To ship today</h2>
          <table>
            <tbody>
              {[
                ["1042", "Ines Duarte", "€212.00"],
                ["1045", "Sam Whitlock", "€126.50"],
                ["1047", "Noor Haddad", "€84.00"],
                ["1039", "Elif Kaya", "€58.00"],
                ["1036", "Ben Achterberg", "€310.00"],
              ].map(([id, name, total]) => (
                <tr key={id}>
                  <td>{id}</td>
                  <td>{name}</td>
                  <td>{total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="demo">
          Demo:{" "}
          <button
            type="button"
            onClick={() => {
              pretendGone(14);
              // A plain reload would stamp this visit over the pretended one as the page goes.
              location.search = `${location.search.replace(/[?&]gone=[^&]*/, "")}&gone=14`;
            }}
          >
            come back 14 hours later
          </button>
        </p>
      </main>
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
