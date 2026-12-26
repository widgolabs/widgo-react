import { Conflict, type ConflictField, type ConflictLabels } from "@widgo/react/conflict";
import "@widgo/react/conflict.css";
import { type FormEvent, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?variant=, ?placement=, ?prefer=, ?theme=, ?dir=rtl, ?long (labels as long
// as German makes them, and values without a space in them), ?many=N (N more fields that clash) and
// ?state=. Without a state the page is a plain form: change something and save it. The states:
// open, settled, combined (its list unfolded), menu (`swap`), other (writing a third version),
// next and review (`steps`), saving, failed, again (a newer version arrives), deleted, clean
// (nothing clashes, so nothing is asked).
const params = new URLSearchParams(location.search);
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";

const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};
const theme = one("theme", ["light", "dark"] as const);
if (theme) document.documentElement.style.colorScheme = theme;
const state = one("state", [
  "open",
  "settled",
  "combined",
  "menu",
  "other",
  "next",
  "review",
  "saving",
  "failed",
  "again",
  "deleted",
  "clean",
] as const);
const long = params.has("long");
const many = Number(params.get("many")) || 0;

// What the host received, read by the e2e suite.
const log = { resolved: [] as unknown[], cancelled: [] as unknown[], open: [] as boolean[] };
Object.assign(window, { conflictLog: log });

type Client = {
  name: string;
  company: string;
  phone: string | null;
  email: string;
  renewal: Date;
  budget: number;
  tags: string[];
  notes: string;
};
const word = long
  ? "https://tidewater.example/a-very-long-address-without-a-single-break-in-it"
  : "";
const more = (value: string) =>
  Object.fromEntries(Array.from({ length: many }, (_, i) => [`extra${i}`, `${value} ${i + 1}`]));

const loaded: Client = {
  name: "Marit Solberg",
  company: "Solberg & Lund",
  phone: "+47 555 0142",
  email: "marit@solberg.example",
  renewal: new Date(2027, 2, 1),
  budget: 24000,
  tags: ["Retail"],
  notes: "Prefers a call before noon. Send the renewal quote in January.",
  ...more("Before"),
};
/** What this person typed before the page was opened, for the states that start in the middle. */
const typed: Client = {
  ...loaded,
  phone: "+47 555 0177",
  renewal: new Date(2027, 3, 15),
  notes: `Prefers a call after lunch. Send the renewal quote in January. ${word}`.trim(),
  company: "Solberg, Lund & Co",
  ...more("Yours"),
};
/** What Jonas saved in the meantime. */
const saved: Client = {
  ...loaded,
  phone: null,
  renewal: new Date(2027, 4, 1),
  notes: `Prefers a call before noon. Send the renewal quote in early February, with ${word || "the new prices"}.`,
  budget: 30000,
  tags: ["Retail", "Nordics"],
  ...more("Theirs"),
};
const newest: Client = { ...saved, phone: "+47 555 0101", email: "hello@solberg.example" };
const clean: Client = { ...loaded, budget: 30000 };

const money = (n: number) =>
  n.toLocaleString("en", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const day = (d: Date) => d.toLocaleDateString("en", { dateStyle: "long" });
const suffix = long ? " der Ansprechpartnerin" : "";
const fields: ConflictField<Client>[] = [
  { key: "name", label: `Name${suffix}`, editable: true },
  { key: "company", label: `Company${suffix}` },
  { key: "phone", label: `Phone${suffix}`, editable: true },
  { key: "email", label: `Email${suffix}` },
  { key: "renewal", label: long ? "Vertragsverlängerungsdatum" : "Renewal", format: day },
  { key: "budget", label: "Budget", format: money },
  { key: "tags", label: "Tags", format: (tags) => tags.join(", ") },
  { key: "notes", label: "Notes", editable: true },
  ...Array.from({ length: many }, (_, i) => ({
    key: `extra${i}` as "name",
    label: `Extra ${i + 1}`,
  })),
];
const german: Partial<ConflictLabels> = {
  title: "Dieser Datensatz wurde zwischenzeitlich geändert",
  titleBy: "{author} hat diesen Datensatz zwischenzeitlich ebenfalls geändert",
  intro: "Bitte auswählen, was übernommen werden soll. Bis dahin wird nichts gespeichert.",
  when: "Gespeichert: {when}.",
  mine: "Eigene Änderung",
  theirs: "Zwischenzeitliche Änderung",
  allMine: "Alle eigenen Änderungen übernehmen",
  allTheirs: "Alle zwischenzeitlichen Änderungen übernehmen",
  other: "Stattdessen etwas anderes eintragen",
  empty: "Kein Eintrag vorhanden",
  left: { one: "Noch {count} Entscheidung offen", other: "Noch {count} Entscheidungen offen" },
  ready: "Alles entschieden",
  combined: "{count} weitere Änderungen wurden automatisch zusammengeführt",
  save: "Zusammengeführten Stand speichern",
  cancel: "Zurück zur Bearbeitung",
  pick: "Bitte eine Fassung auswählen",
  step: "Entscheidung {current} von {total}",
  back: "Vorherige Entscheidung",
  next: "Nächste Entscheidung",
  review: "Noch einmal überprüfen",
  change: "Auswahl ändern",
  unset: "Noch nicht entschieden",
  deletedBy: "{author} hat diesen Datensatz zwischenzeitlich gelöscht",
  deletedIntro: "Es gibt noch nicht gespeicherte Änderungen.",
  keepMine: "Eigene Fassung behalten",
  accept: "Löschung übernehmen",
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Presses its way into a state that takes more than props to get to. */
async function play() {
  const press = async (selector: string) => {
    for (let i = 0; i < 100; i++) {
      const el = document.querySelector<HTMLElement>(`[data-state="open"] ${selector}`);
      // A menu is placed once, so not while the panel under it is still coming in.
      if (el && !document.getAnimations().length) return el.click();
      await wait(20);
    }
  };
  if (state === "combined") await press("summary");
  if (state === "menu") await press("[data-widgo-cf-swap]");
  if (state === "next") await press("[data-widgo-cf-save]");
  if (state === "review") {
    while (!document.querySelector("[data-widgo-cf-review]")) await press("[data-widgo-cf-save]");
  }
  if (state === "other") {
    if (params.get("variant") === "swap") {
      await press("[data-widgo-cf-swap]");
      await press("[data-widgo-cf-item]:last-child");
    } else await press('[data-widgo-cf-choice="other"] input');
  }
  if (state === "saving" || state === "failed" || state === "again") {
    // Before it is there it would look like a step, and be pressed twice.
    while (!document.querySelector("[data-widgo-cf-save]")) await wait(20);
    while (!document.querySelector("[data-widgo-cf-save][aria-describedby]")) {
      await press("[data-widgo-cf-save]");
    }
    await press("[data-widgo-cf-save][aria-describedby]");
  }
}

function App() {
  const [base, setBase] = useState(loaded);
  const [form, setForm] = useState(state ? typed : loaded);
  // The version the server refused the save for, as soon as there is one.
  const [newer, setNewer] = useState<Client | null | undefined>(
    !state ? undefined : state === "deleted" ? null : state === "clean" ? clean : saved,
  );
  const [server, setServer] = useState<Client | null>(newer === undefined ? saved : newer);
  const [tries, setTries] = useState(0);
  const [status, setStatus] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    setStatus("");
    if (server === base) setStatus("Nothing has changed.");
    else setNewer(server);
  }
  async function onResolve(merged: Client | null, details: unknown) {
    log.resolved.push({ merged, details });
    setTries(tries + 1);
    await wait(state === "saving" ? 1e9 : 400);
    if (state === "failed" && tries === 0) throw new Error("offline");
    if (state === "again" && tries === 0)
      return { theirs: newest, author: "Priya", at: new Date() };
    const next = merged ?? loaded;
    setServer(next);
    setBase(next);
    setForm(next);
    setNewer(undefined);
    setStatus(merged ? "Saved." : "The client stays deleted.");
  }
  const text = (key: "name" | "company" | "phone" | "email") => ({
    value: form[key] ?? "",
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });
  const settle = (
    <Conflict
      base={base}
      mine={form}
      theirs={newer}
      author="Jonas"
      at={new Date(2026, 11, 26, 10, 24)}
      fields={fields}
      variant={one("variant", ["sides", "swap", "steps"] as const)}
      placement={one("placement", ["dialog", "inline"] as const)}
      prefer={
        one("prefer", ["mine", "theirs"] as const) ??
        // Not after the first try, so what a newer version brings up is still to choose.
        (!tries && /settled|saving|failed|again/.test(state ?? "") ? "mine" : undefined)
      }
      autoResolve
      locale={long ? "de" : "en"}
      theme={theme}
      labels={long ? german : undefined}
      onResolve={onResolve}
      onOpenChange={(open) => {
        log.open.push(open);
        // Back in the form: the next save asks again.
        if (!open) setNewer(undefined);
      }}
      onCancel={(details) => {
        log.cancelled.push(details);
        setStatus("Not saved yet.");
      }}
    />
  );

  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="#top">
            Tidewater
          </a>
          <nav aria-label="Main">
            <a href="#clients" aria-current="page">
              Clients
            </a>
            <a href="#invoices">Invoices</a>
            <a href="#reports">Reports</a>
          </nav>
          <span className="me">Elin</span>
        </div>
      </header>
      <main className="wrap">
        <div className="head">
          <div>
            <h1>{base.name}</h1>
            <p>Client since 2021 · Renews {day(base.renewal)}</p>
          </div>
        </div>
        <div className="cols">
          <div>
            {params.get("placement") === "inline" && newer !== undefined ? (
              settle
            ) : (
              <form className="card" onSubmit={submit}>
                <label>
                  Name
                  <input {...text("name")} />
                </label>
                <label>
                  Company
                  <input {...text("company")} />
                </label>
                <label>
                  Phone
                  <input type="tel" {...text("phone")} />
                </label>
                <label>
                  Email
                  <input type="email" {...text("email")} />
                </label>
                <label className="wide">
                  Notes
                  <textarea
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </label>
                <div className="wide actions">
                  <button className="save" type="submit">
                    Save changes
                  </button>
                  <p role="status">{status}</p>
                </div>
              </form>
            )}
          </div>
          <aside className="card">
            <h2>Recent activity</h2>
            <ul>
              <li>
                <b>Invoice 2041 paid</b>18 December
              </li>
              <li>
                <b>Call with Marit</b>11 December
              </li>
              <li>
                <b>Quote sent</b>2 December
              </li>
            </ul>
          </aside>
        </div>
      </main>
      {params.get("placement") !== "inline" && settle}
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void play();
