import { Conflict } from "@widgo/react/conflict";
import {
  conflicted,
  createOutbox,
  Outbox,
  type OutboxItem,
  type OutboxLabels,
  refused,
  useOutbox,
} from "@widgo/react/outbox";
import "@widgo/react/conflict.css";
import "@widgo/react/outbox.css";
import { type FormEvent, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?variant=, ?position=, ?theme=, ?dir=rtl, ?long (labels as long as German
// makes them, and values without a space in them), ?open, ?at=foot (`inline` at the end of the
// page), ?keep=name (keeps the changes in localStorage under that name), ?api (sends with a real
// request to /api/changes, which the e2e suite answers), ?warn (asks before leaving) and ?state=.
// Without a state the page works: change something. The states: one and waiting (offline), failing
// (requests get no answer), sending, needs (one of everything), failed, conflict, held, ask, many,
// sent.
const params = new URLSearchParams(location.search);
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";

const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};
const theme = one("theme", ["light", "dark"] as const);
if (theme) document.documentElement.style.colorScheme = theme;
const state = one("state", [
  "one",
  "waiting",
  "failing",
  "sending",
  "needs",
  "failed",
  "conflict",
  "held",
  "ask",
  "many",
  "sent",
] as const);
const long = params.has("long");
const variant = one("variant", ["pill", "bar", "inline"] as const);

type Contact = { name: string; phone: string };
type Change =
  | { kind: "check"; id: string; passed: boolean }
  | { kind: "note"; text: string }
  | { kind: "contact"; version: number; base: Contact; mine: Contact };

// ---- A server, small enough to live in the page ----

const loaded: Contact = { name: "Ada Berg", phone: "+47 555 0142" };
/** What Jonas saved in the meantime. */
const newer: Contact = { name: "Ada Berg", phone: "+47 555 0101" };
const clash = state === "conflict" || state === "needs" || state === "held" || state === "ask";
const server = {
  version: clash ? 2 : 1,
  contact: clash ? newer : loaded,
  checks: { wiring: true } as Record<string, boolean>,
  notes: ["Keys are with the caretaker, ground floor."],
};

const never = () => new Promise<void>(() => {});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send({ id, payload }: OutboxItem<Change>, { signal }: { signal: AbortSignal }) {
  if (params.has("api")) {
    const answer = await fetch("/api/changes", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": id },
      body: JSON.stringify(payload),
      signal,
    });
    if (answer.status === 422) throw refused(await answer.text());
    if (answer.status === 409) throw conflicted();
    if (!answer.ok) throw new Error(`${answer.status}`);
  } else {
    if (state === "failing") throw new TypeError("Failed to fetch");
    if (state === "sending" || state === "many") return never();
    // The states that are about an answer have it at once.
    await wait(clash || state === "failed" ? 0 : 1200);
  }
  if (payload.kind === "note" && payload.text.length > 200) {
    throw refused("A note can be up to 200 characters.");
  }
  if (payload.kind === "check" && payload.id === "exits" && state) {
    throw refused("This inspection was closed yesterday.");
  }
  if (payload.kind === "contact") {
    if (payload.version !== server.version) throw conflicted("Jonas changed this contact too.");
    server.version++;
    server.contact = payload.mine;
  } else if (payload.kind === "note") server.notes = [...server.notes, payload.text];
  else server.checks = { ...server.checks, [payload.id]: payload.passed };
}

// What the host saw, read by the e2e suite.
const log = { errors: [] as string[] };
const outbox = createOutbox<Change>({
  send,
  storageKey: params.get("keep") ?? undefined,
  warnOnLeave: params.has("warn"),
  onStorageError: (error) => log.errors.push(String(error)),
});

Object.assign(window, { outbox, outboxLog: log });

// ---- The states ----

const word = "https://plumbline.example/a-very-long-address-without-a-single-break-in-it";
const offline = () =>
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
const check = (id: string, title: string, passed: boolean) =>
  outbox.add({
    label: `${title}: ${passed ? "passed" : "failed"}`,
    payload: { kind: "check", id, passed },
    key: `check-${id}`,
    replace: true,
  });
const note = (text: string) =>
  outbox.add({ label: "Note", detail: text, payload: { kind: "note", text } });
const contact = (mine: Contact) =>
  outbox.add({
    label: long ? `Kontaktdaten der Ansprechpartnerin ${word}` : "Contact details",
    detail: mine.phone,
    payload: { kind: "contact", version: 1, base: loaded, mine },
    key: "contact",
  });

async function start() {
  if (!state) return;
  if (state === "failed" || state === "needs" || state === "ask") {
    check("exits", long ? "Notausgangsbeschilderung im Treppenhaus" : "Emergency exits", true);
  }
  if (state === "failed") note("x".repeat(201));
  if (clash) contact({ ...loaded, phone: "+47 555 0177" });
  if (state !== "failing" && state !== "sending" && state !== "sent") {
    // What has an answer has it by now; the rest is left waiting.
    await wait(50);
    offline();
  }
  if (state === "held") contact({ ...loaded, name: "Ada Berg-Lund" });
  if (state === "many") for (let i = 1; i <= 120; i++) note(`Photo ${i} of the roof`);
  if (/waiting|failing|sending|needs|ask|sent/.test(state)) {
    check("handrails", "Handrails", false);
    note(long ? word : "The third step is loose.");
  }
  if (/one|waiting|failing|sending/.test(state)) contact({ ...loaded, phone: "+47 555 0177" });
  if (state === "ask") {
    while (!document.querySelector("[data-state=open] [data-widgo-ob-action=ask]")) await wait(20);
    document.querySelector<HTMLElement>("[data-widgo-ob-action=ask]")?.click();
  }
}

const german: Partial<OutboxLabels> = {
  waiting: {
    one: "{count} Änderung wartet auf die Übertragung",
    other: "{count} Änderungen warten auf die Übertragung",
  },
  sending: {
    one: "{count} Änderung wird gerade übertragen",
    other: "{count} Änderungen werden gerade übertragen",
  },
  needs: {
    one: "{count} Änderung benötigt eine Entscheidung",
    other: "{count} Änderungen benötigen eine Entscheidung",
  },
  sent: "Alle Änderungen wurden übertragen",
  empty: "Keine ausstehenden Änderungen vorhanden",
  saved: "Alles gespeichert",
  saving: "Wird gespeichert",
  waitingShort: "{count} ausstehende Änderungen",
  needsShort: "{count} Entscheidungen erforderlich",
  offline: "Keine Internetverbindung. Die Übertragung erfolgt, sobald sie wiederhergestellt ist.",
  failing: "Der Server ist zurzeit nicht erreichbar. Weitere Versuche folgen automatisch.",
  kept: "Auf diesem Gerät gespeichert, auch wenn diese Seite geschlossen wird.",
  unkept: "Diese Seite bitte bis zum Abschluss der Übertragung geöffnet lassen.",
  itemWaiting: "Wartet auf die Übertragung",
  itemSending: "Wird übertragen",
  itemFailed: "Nicht übertragen",
  itemConflict: "Zwischenzeitlich geändert",
  itemHeld: "Wartet auf die vorhergehende Änderung",
  more: "und {count} weitere Änderungen",
  retry: "Erneut versuchen",
  retryAll: "Alle Änderungen erneut übertragen",
  tryNow: "Jetzt sofort erneut versuchen",
  review: "Unterschiede überprüfen",
  discard: "Änderung verwerfen",
  ask: "Soll diese Änderung wirklich verworfen werden?",
  keep: "Änderung behalten",
  close: "Schließen",
};

// ---- The page ----

const CHECKS = [
  { id: "wiring", title: "Wiring", hint: "Every distribution board, with its cover off" },
  { id: "exits", title: "Emergency exits", hint: "Signs lit, doors open outward" },
  { id: "handrails", title: "Handrails", hint: "Both sides, fixed at every post" },
  { id: "alarms", title: "Smoke alarms", hint: "One on each landing, tested" },
  { id: "roof", title: "Roof access", hint: "Hatch locked, ladder in place" },
];

function App() {
  // The server's values with everything that is still waiting on top, so a discarded change
  // is gone from the page as well.
  const pending = useOutbox(outbox, (s) => s.items).map((i) => i.payload);
  const checks = { ...server.checks };
  let details = server.contact;
  for (const p of pending) {
    if (p.kind === "check") checks[p.id] = p.passed;
    if (p.kind === "contact") details = p.mine;
  }
  const notes = [
    ...server.notes,
    ...pending.flatMap((p) => (p.kind === "note" ? [p.text] : [])),
  ].slice(0, 6);
  const [review, setReview] = useState<OutboxItem<Change>>();
  const settling = review?.payload.kind === "contact" ? review.payload : undefined;

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const mine = { name: String(data.get("name")), phone: String(data.get("phone")) };
    outbox.add({
      label: "Contact details",
      detail: mine.phone,
      payload: { kind: "contact", version: server.version, base: server.contact, mine },
      key: "contact",
      replace: true,
    });
  }
  function write(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get("note")).trim();
    if (text) note(text);
    e.currentTarget.reset();
  }
  const widget = (
    <Outbox
      outbox={outbox}
      variant={variant}
      position={one("position", ["start", "end", "top", "bottom"] as const)}
      defaultOpen={params.has("open") || state === "ask"}
      onReview={setReview}
      locale={long ? "de" : "en"}
      theme={theme}
      labels={long ? german : undefined}
    />
  );
  const inline = variant === "inline";
  const foot = params.get("at") === "foot";

  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="#top">
            Plumbline
          </a>
          <nav aria-label="Main">
            <a href="#inspections" aria-current="page">
              Inspections
            </a>
            <a href="#buildings">Buildings</a>
          </nav>
          <div className="side">
            {inline && !foot && widget}
            <span className="me">Elin</span>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="head">
          <h1>Harbour Street 14</h1>
          <p>Yearly inspection · Due 30 December</p>
        </div>
        <div className="cols">
          <section className="card" aria-label="Checks">
            <ul className="checks">
              {CHECKS.map(({ id, title, hint }) => (
                <li key={id}>
                  <div>
                    {title}
                    <small>{hint}</small>
                  </div>
                  {/* biome-ignore lint/a11y/useSemanticElements: two toggles in a row, not a form */}
                  <div className="pick" role="group" aria-label={title}>
                    {[true, false].map((passed) => (
                      <button
                        key={`${passed}`}
                        type="button"
                        aria-pressed={checks[id] === passed}
                        onClick={() => check(id, title, passed)}
                      >
                        {passed ? "Pass" : "Fail"}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <div>
            <section className="card">
              <h2>Contact on site</h2>
              {/* Keyed, so the fields show what was settled. */}
              <form key={details.name + details.phone} onSubmit={save}>
                <label>
                  Name
                  <input name="name" defaultValue={details.name} />
                </label>
                <label>
                  Phone
                  <input name="phone" type="tel" defaultValue={details.phone} />
                </label>
                <button className="save" type="submit">
                  Save contact
                </button>
              </form>
            </section>
            <section className="card">
              <h2>Notes</h2>
              <ul className="notes">
                {notes.map((text, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: notes are only ever added
                  <li key={i}>{text}</li>
                ))}
              </ul>
              <form onSubmit={write}>
                <label>
                  New note
                  <textarea name="note" />
                </label>
                <button className="save" type="submit">
                  Add note
                </button>
              </form>
            </section>
          </div>
        </div>
      </main>
      {inline && foot && <footer className="wrap foot">{widget}</footer>}
      {!inline && widget}
      {review && settling && (
        <Conflict
          base={settling.base}
          mine={settling.mine}
          theirs={server.contact}
          author="Jonas"
          fields={[
            { key: "name", label: "Name", editable: true },
            { key: "phone", label: "Phone", editable: true },
          ]}
          theme={theme}
          onResolve={(merged) => {
            // From the version it was settled against, so the server takes it this time.
            const { version, contact: base } = server;
            if (merged) outbox.amend(review.id, { kind: "contact", version, base, mine: merged });
            else outbox.discard(review.id);
          }}
          onOpenChange={(open) => {
            if (!open) setReview(undefined);
          }}
        />
      )}
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void start();
