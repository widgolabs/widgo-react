import { Feedback, type FeedbackResult } from "@widgo/react/feedback";
import "@widgo/react/feedback.css";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?placement=, ?scale=, ?points=, ?followUp=, ?reveal=, ?position=start,
// ?animation=, ?surface=, ?theme=, ?dir=rtl, ?open (starts open), ?fail (the first send rejects) and ?slow
// (sends take 800ms).
// Without ?placement the page shows an inline card, a popover and a modal opened by a button.
const params = new URLSearchParams(location.search);
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";

const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};

const common = {
  scale: one("scale", ["thumbs", "faces", "stars", "numbers", "nps", "none"] as const),
  points: params.has("points") ? Number(params.get("points")) : undefined,
  followUp: one("followUp", ["comment", "tags", "both", "none"] as const),
  reveal: one("reveal", ["always", "after-rating"] as const),
  position: one("position", ["end", "start"] as const),
  surface: one("surface", ["solid", "glow", "frosted"] as const),
  animation: one("animation", ["pop", "burst", "bounce", "none"] as const),
  theme: one("theme", ["light", "dark"] as const),
  tags: ["Waiting time", "Staff", "Cleanliness", "Parking"],
};

let failures = params.has("fail") ? 1 : 0;
const results: FeedbackResult[] = [];
// Exposed for the e2e suite, which reads what the host received.
(window as unknown as { feedbackResults: FeedbackResult[] }).feedbackResults = results;

async function save(result: FeedbackResult): Promise<void> {
  if (params.has("slow")) await new Promise((r) => setTimeout(r, 800));
  if (failures > 0) {
    failures--;
    throw new Error("offline");
  }
  results.push(result);
}

function ModalDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" id="open-modal" onClick={() => setOpen(true)}>
        Rate your visit
      </button>
      <Feedback
        {...common}
        placement="modal"
        scale={common.scale ?? "stars"}
        open={open}
        onOpenChange={setOpen}
        onSubmit={save}
      />
    </>
  );
}

const placement = one("placement", [
  "inline",
  "popover",
  "modal",
  "drawer",
  "banner",
  "tab",
] as const);

function App() {
  if (placement === "modal") return <ModalDemo />;
  if (placement) {
    return (
      <Feedback
        {...common}
        placement={placement}
        defaultOpen={params.has("open") || undefined}
        onSubmit={save}
      />
    );
  }
  return (
    <>
      <Feedback {...common} scale={common.scale ?? "faces"} onSubmit={save} />
      <Feedback {...common} placement="popover" onSubmit={save} />
      <ModalDemo />
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
