import {
  Impact,
  type ImpactDetails,
  type ImpactGroup,
  type ImpactItem,
  type ImpactLabels,
  type ImpactPlural,
  type ImpactTarget,
} from "@widgo/react/impact";
import "@widgo/react/impact.css";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?variant=, ?placement=, ?confirm=, ?claim= (what is said about getting it
// back: restore, permanent or none), ?theme=, ?dir=rtl, ?long (labels as long as German makes
// them, and names without a space in them), ?many=N (N more groups), ?allow (may be deleted without
// knowing the impact) and ?state=. Without a state the page is a list of projects: delete one, or
// tick some. The states: open, loading, unknown (it couldn't be loaded), names (a group unfolded),
// more (its next names), morefailed, chosen (the way out taken), ready (nothing left to answer),
// blocked, several (three projects at once), typed (the name half typed), armed (`hold`, pressed
// once), busy, failed, changed (the server knows better), nothing, huge (10,000 names at once).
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
  "loading",
  "unknown",
  "names",
  "more",
  "morefailed",
  "chosen",
  "ready",
  "blocked",
  "several",
  "typed",
  "armed",
  "busy",
  "failed",
  "changed",
  "nothing",
  "huge",
] as const);
const variant = one("variant", ["summary", "checks", "tree"] as const);
const inline = params.get("placement") === "inline";
const confirm = one("confirm", ["button", "type", "hold"] as const);
const claim = one("claim", ["restore", "permanent", "none"] as const) ?? "restore";
const long = params.has("long");
const many = Number(params.get("many")) || 0;

// What the host received, read by the e2e suite.
const log = {
  confirmed: [] as ImpactDetails[],
  open: [] as boolean[],
  loads: 0,
  aborted: 0,
};
Object.assign(window, { impactLog: log });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unbroken = "a-very-long-name-without-a-single-break-in-it-as-an-import-would-make-it";

type Project = ImpactTarget & { lead: string; issues: number };
const projects: Project[] = [
  { id: "atlas", name: long ? `Atlas-${unbroken}` : "Atlas", lead: "Marit", issues: 1284 },
  { id: "borealis", name: "Borealis", lead: "Jonas", issues: 212 },
  { id: "compass", name: "Compass", lead: "Priya", issues: 96 },
  { id: "dune", name: "Dune", lead: "Elin", issues: 0 },
];

const words = (one: string, other: string, longer: string): ImpactPlural =>
  long ? `{count} ${longer}` : { one: `{count} ${one}`, other: `{count} ${other}` };
const TITLES = [
  "Export keeps the old font",
  "Search misses archived notes",
  "Rename the plans page",
];
const issue = (i: number): ImpactItem => ({
  id: `issue${i}`,
  label: long && i === 1 ? unbroken : (TITLES[i % TITLES.length] as string),
  detail: `HAL-${i}`,
  href: `#hal-${i}`,
});
const issues = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => issue(from + i + 1));

function impact(targets: readonly ImpactTarget[]): ImpactGroup[] {
  const total = projects
    .filter((p) => targets.some((t) => t.id === p.id))
    .reduce((sum, p) => sum + p.issues, 0);
  if (state === "nothing" || !total) return [];
  const groups: ImpactGroup[] = [
    {
      id: "issues",
      label: words("issue", "issues", "Vorgangsbeschreibungen"),
      count: state === "huge" ? 10_000 : total,
      effect: "deleted",
      ...(state === "huge" ? { items: issues(0, 10_000) } : { more: 0 }),
    },
    {
      id: "milestones",
      label: words("milestone", "milestones", "Zwischenzielvereinbarungen"),
      effect: "deleted",
      items: [
        { id: "beta", label: "Public beta", detail: "4 March", children: issues(0, 3) },
        {
          id: "launch",
          label: "Launch",
          detail: "18 May",
          children: [
            { id: "press", label: "Press kit", children: issues(3, 5) },
            { id: "site", label: "New site" },
          ],
        },
      ],
    },
    {
      id: "files",
      label: words("file", "files", "Dateianhänge"),
      count: 48,
      effect: "deleted",
      more: 0,
      options: [
        { id: "delete", label: long ? "Unwiderruflich mitlöschen" : "Delete them" },
        {
          id: "move",
          label: long ? "Verschieben in ein anderes Projekt" : "Move to…",
          targets: projects
            .filter((p) => !targets.some((t) => t.id === p.id))
            .map((p) => ({ id: p.id, label: p.name })),
        },
      ],
    },
    {
      id: "automations",
      label: words("automation", "automations", "Arbeitsablaufautomatisierungen"),
      effect: "changed",
      note: "They stop until they are given another project.",
      items: [
        { id: "triage", label: "Triage new issues" },
        { id: "digest", label: "Weekly digest" },
      ],
    },
    {
      id: "people",
      label: words("person", "people", "Projektmitarbeiterinnen"),
      effect: "loses-access",
      items: [
        { id: "marit", label: "Marit Solberg", detail: "Lead" },
        { id: "jonas", label: "Jonas Lund", detail: "Editor" },
        { id: "sam", label: "Sam Okafor", detail: "Editor" },
        { id: "wen", label: "Wen Li", detail: "Guest" },
      ],
    },
    { id: "invoices", label: long ? "Rechnungsunterlagen" : "Invoices", effect: "kept" },
    ...Array.from(
      { length: many },
      (_, i): ImpactGroup => ({
        id: `extra${i}`,
        label: `{count} of kind ${i + 1}`,
        count: i + 1,
        effect: (["deleted", "changed", "loses-access", "kept"] as const)[i % 4] ?? "deleted",
      }),
    ),
  ];
  if (state === "blocked") {
    groups.push({
      id: "subscription",
      label: "Subscription",
      effect: "deleted",
      blocking: {
        reason: "It has to be cancelled before its project can go.",
        href: "#billing",
        link: "Open billing",
      },
    });
  }
  return groups;
}

const german: Partial<ImpactLabels> = {
  title: "Projekt „{name}“ wirklich löschen?",
  permanent: "Dieser Vorgang kann nicht rückgängig gemacht werden.",
  loading: "Abhängigkeiten werden ermittelt",
  unknown: "Die Abhängigkeiten konnten nicht ermittelt werden.",
  retry: "Erneut versuchen",
  blocking: "Zuerst zu klären",
  decide: "Entscheidung erforderlich",
  deleted: "Wird gelöscht",
  changed: "Wird verändert",
  losesAccess: "Zugriffsberechtigungen entfallen",
  kept: "Bleibt erhalten",
  willBeDeleted: "{group} werden unwiderruflich gelöscht",
  willChange: "{group} werden verändert",
  willLoseAccess: "{group} verlieren die Zugriffsberechtigung",
  willStay: "{group} bleiben erhalten",
  whatAbout: "Was soll mit {group} geschehen?",
  choose: "Bitte auswählen…",
  shown: "{shown} von insgesamt {total}",
  more: "Weitere Einträge anzeigen",
  fresh: "Neu hinzugekommen",
  updated: "Zwischenzeitlich geändert",
  outdated: "Die Abhängigkeiten haben sich zwischenzeitlich geändert. Bitte erneut überprüfen.",
  failed: "Das Löschen ist fehlgeschlagen. Die Auswahl ist noch vorhanden.",
  blocked: "Zuerst muss etwas geklärt werden",
  left: { one: "Noch {count} Angabe erforderlich", other: "Noch {count} Angaben erforderlich" },
  type: "Zur Bestätigung bitte {name} eingeben",
  hold: "Zum Löschen gedrückt halten",
  again: "Zum Löschen erneut drücken",
  confirm: "Projekt endgültig löschen",
  busy: "Projekt wird gelöscht",
  cancel: "Vorgang abbrechen",
};

/** Presses its way into a state that takes more than props to get to. */
async function play() {
  const panel = '[data-widgo-im-panel][data-state="open"]';
  const find = async (selector: string) => {
    for (let i = 0; i < 200; i++) {
      const el = document.querySelector<HTMLElement>(`${panel} ${selector}`);
      if (el && !document.getAnimations().length) return el;
      await wait(20);
    }
    throw new Error(`no ${selector}`);
  };
  const press = async (selector: string) => (await find(selector)).click();
  const write = (input: HTMLInputElement, text: string) => {
    // React looks at the setter, and would take a plain assignment for its own.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const choose = async () => {
    const select = (await find("select")) as HTMLSelectElement;
    select.value = "1:0";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const settle = async () => {
    await choose();
    for (const box of document.querySelectorAll<HTMLElement>(`${panel} [type="checkbox"]`)) {
      box.click();
    }
    const field = document.querySelector<HTMLInputElement>(`${panel} [data-widgo-im-type] input`);
    if (field) write(field, projects[0]?.name ?? "");
  };
  const row = "[data-widgo-im-section=deleted] [data-widgo-im-row]:first-child";
  const names =
    variant === "checks"
      ? "[data-widgo-im-row]:nth-child(2) [data-widgo-im-toggle]"
      : `${row} [data-widgo-im-toggle]`;

  if (state === "names" || state === "huge") await press(names);
  if (state === "more" || state === "morefailed") {
    await press(names);
    await press("[data-widgo-im-tail] button");
  }
  if (state === "chosen") await choose();
  if (state === "typed") {
    write((await find("[data-widgo-im-type] input")) as HTMLInputElement, "Atl");
  }
  if (/ready|armed|busy|failed|changed/.test(state ?? "") && state !== "morefailed") {
    await settle();
    if (state === "ready") return;
    await press("[data-widgo-im-confirm]");
    if (confirm === "hold" && state !== "armed") await press("[data-widgo-im-confirm]");
  }
}

function App() {
  const [list, setList] = useState(projects);
  const [ticked, setTicked] = useState<readonly string[]>(["borealis", "compass"]);
  const [deleting, setDeleting] = useState<readonly ImpactTarget[] | null>(
    !state ? null : state === "several" ? projects.slice(0, 3) : projects.slice(0, 1),
  );
  const [status, setStatus] = useState("");
  const [tries, setTries] = useState(0);
  const chosen = list.filter((p) => ticked.includes(p.id));

  const ask = (
    <Impact
      target={deleting}
      variant={variant}
      placement={inline ? "inline" : "dialog"}
      confirm={confirm}
      load={async (targets, { signal }) => {
        log.loads++;
        signal.addEventListener("abort", () => log.aborted++);
        await wait(state === "loading" ? 1e9 : state ? 0 : 500);
        if (state === "unknown" && log.loads < 3) throw new Error("offline");
        return impact(targets);
      }}
      loadMore={async (group, cursor) => {
        const from = Number(cursor);
        await wait(state ? 0 : 400);
        if (state === "morefailed" && from) throw new Error("offline");
        const to = Math.min(from + (group.id === "files" ? 48 : 20), group.count ?? 0);
        const items =
          group.id === "files"
            ? Array.from({ length: 48 }, (_, i) => ({
                id: `file${i}`,
                label: `Sketch ${i + 1}.pdf`,
              }))
            : issues(from, to);
        return to < (group.count ?? 0) ? { items, more: to } : { items };
      }}
      allowUnknown={params.has("allow")}
      restore={
        claim === "restore"
          ? long
            ? "Die Wiederherstellung ist innerhalb von 30 Tagen über die Projekteinstellungen möglich."
            : `You can restore ${(deleting?.length ?? 0) > 1 ? "them" : "it"} for 30 days.`
          : undefined
      }
      permanent={claim === "permanent"}
      locale={long ? "de" : "en"}
      theme={theme}
      labels={long ? german : undefined}
      onConfirm={async (details) => {
        log.confirmed.push(details);
        setTries(tries + 1);
        await wait(state === "busy" ? 1e9 : state ? 50 : 700);
        if (state === "failed" && !tries) throw new Error("offline");
        if (state === "changed" && !tries) {
          return {
            groups: [
              ...details.groups.map((g) => (g.id === "issues" ? { ...g, count: 1291 } : g)),
              {
                id: "guests",
                label: words("guest", "guests", "Gastzugänge"),
                effect: "loses-access",
                items: [{ id: "ada", label: "Ada Brandt", detail: "Invited today" }],
              },
            ],
          };
        }
        const gone = (deleting ?? []).map((t) => t.id);
        setList(list.filter((p) => !gone.includes(p.id)));
        setTicked([]);
        setStatus(gone.length > 1 ? `${gone.length} projects deleted.` : "Project deleted.");
      }}
      onOpenChange={(open) => {
        log.open.push(open);
        if (!open) setDeleting(null);
      }}
    />
  );

  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="#top">
            Halyard
          </a>
          <nav aria-label="Main">
            <a href="#inbox">Inbox</a>
            <a href="#projects" aria-current="page">
              Projects
            </a>
            <a href="#people">People</a>
          </nav>
          <span className="me">Elin</span>
        </div>
      </header>
      {inline ? (
        <main className="wrap">
          <div className="head">
            <div>
              <h1>Atlas settings</h1>
              <p>Led by Marit · 1,284 issues</p>
            </div>
          </div>
          <section className="card pad" aria-label="General">
            <h2>General</h2>
            <label className="field">
              Project name
              <input defaultValue="Atlas" />
            </label>
          </section>
          <section className="card pad" aria-label="Danger zone">
            <h2>Danger zone</h2>
            <p>Deleting a project takes what is in it along.</p>
            <div className="zone">
              {!deleting && (
                <button
                  className="quiet"
                  type="button"
                  onClick={() => setDeleting(projects.slice(0, 1))}
                >
                  Delete this project
                </button>
              )}
              {ask}
            </div>
            <p role="status">{status}</p>
          </section>
        </main>
      ) : (
        <main className="wrap">
          <div className="head">
            <div>
              <h1>Projects</h1>
              <p role="status">{status || `${list.length} projects in this workspace`}</p>
            </div>
            <button
              className="quiet"
              type="button"
              disabled={!chosen.length}
              onClick={() => setDeleting(chosen)}
            >
              Delete selected
            </button>
          </div>
          <ul className="card list">
            {list.map((p) => (
              <li key={p.id}>
                <input
                  id={p.id}
                  type="checkbox"
                  checked={ticked.includes(p.id)}
                  onChange={(e) =>
                    setTicked(
                      e.target.checked ? [...ticked, p.id] : ticked.filter((id) => id !== p.id),
                    )
                  }
                />
                <label htmlFor={p.id}>
                  {p.name}
                  <small>
                    {p.lead} · {p.issues.toLocaleString("en")} issues
                  </small>
                </label>
                <button
                  className="quiet"
                  type="button"
                  aria-label={`Delete ${p.name}`}
                  onClick={() => setDeleting([p])}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          {ask}
        </main>
      )}
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void play();
