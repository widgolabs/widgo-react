import { Checklist, type ChecklistStep } from "@widgo/react/checklist";
import "@widgo/react/checklist.css";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?placement=, ?layout=, ?progress=, ?done=, ?position=, ?surface=,
// ?theme=, ?dir=rtl, ?complete (every step done), and ?reset (forgets the dismissal and the
// completion on load; the page's "Show it again" button does the same at any time).
const params = new URLSearchParams(location.search);
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";
const KEY = "ledgerly-onboarding";
if (params.has("reset")) localStorage.removeItem(KEY);

const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};

// What the host received, read by the e2e suite.
const log = { completed: 0, dismissed: 0, actions: [] as string[] };
Object.assign(window, { checklistLog: log });

type Id = "logo" | "client" | "invoice" | "bank" | "team";
const all = params.has("complete");

function App() {
  const [done, setDone] = useState<Record<Id, boolean>>({
    logo: true,
    client: all,
    invoice: all,
    bank: all,
    team: false,
  });
  const steps: ChecklistStep[] = [
    {
      id: "logo",
      title: "Add your logo",
      description: "It goes on every invoice and reminder you send.",
      action: { label: "Upload logo", href: "#settings/branding" },
      done: done.logo,
    },
    {
      id: "client",
      title: "Add your first client",
      description: "A name and an email address are enough to start.",
      action: { label: "Add client", onClick: () => log.actions.push("client") },
      done: done.client,
    },
    {
      id: "invoice",
      title: "Send your first invoice",
      description: "Pick a client, add a line or two, and press send.",
      action: { label: "New invoice", onClick: () => log.actions.push("invoice") },
      done: done.invoice,
    },
    {
      id: "bank",
      title: "Connect a bank account",
      description: "Payments land here, and Ledgerly marks invoices paid for you.",
      action: { label: "Connect", href: "#settings/bank" },
      done: done.bank,
    },
    {
      id: "team",
      title: "Invite your team",
      description: "Accountants and colleagues can help with the books.",
      action: { label: "Invite", onClick: () => log.actions.push("team") },
      optional: true,
      done: done.team,
    },
  ];
  return (
    <>
      <fieldset>
        <legend>Pretend the visitor did it</legend>
        {steps.map((s) => (
          <label key={s.id} style={{ display: "block" }}>
            <input
              type="checkbox"
              checked={s.done}
              onChange={(e) => setDone((d) => ({ ...d, [s.id]: e.target.checked }))}
            />{" "}
            {s.title}
          </label>
        ))}
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem(KEY);
            location.reload();
          }}
        >
          Show it again
        </button>
      </fieldset>
      <Checklist
        steps={steps}
        storageKey={KEY}
        placement={one("placement", ["inline", "floating", "drawer", "modal"] as const)}
        layout={one("layout", ["list", "accordion", "split"] as const)}
        progress={one("progress", ["bar", "ring", "count"] as const)}
        done={one("done", ["check", "strike"] as const)}
        position={one("position", ["end", "start"] as const)}
        surface={one("surface", ["solid", "glow", "frosted"] as const)}
        theme={one("theme", ["light", "dark"] as const)}
        description="A few minutes now saves hours at month end."
        onComplete={() => log.completed++}
        onDismiss={() => log.dismissed++}
      />
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
