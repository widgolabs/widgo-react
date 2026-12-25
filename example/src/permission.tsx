import {
  Permission,
  type PermissionGuides,
  type PermissionItem,
  type PermissionKind,
  type PermissionLabels,
} from "@widgo/react/permission";
import "@widgo/react/permission.css";
import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BROWSERS, pressesFor, pretendBrowser, pretendState, STATES } from "./permission-states";

// Development switches: ?placement=, ?ask=, ?hint=, ?surface=, ?theme=, ?dir=rtl, ?lang=de,
// ?for=camera,microphone,location,notifications, ?take=no (leaves the stream), ?remember,
// ?state= (any state, with the browser stubbed) and ?browser= (whose steps to show). Without
// ?state the browser's real prompts are used.
const params = new URLSearchParams(location.search);
const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};
const state = one("state", STATES);
const theme = one("theme", ["light", "dark"] as const);
const placement = one("placement", ["dialog", "strip", "block"] as const) ?? "dialog";
const german = params.get("lang") === "de";
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";
if (theme) document.documentElement.style.colorScheme = theme;

const REASONS: Record<PermissionKind, string> = {
  camera: "So your team can see you.",
  microphone: "So your team can hear you.",
  location: "To list the meeting rooms closest to you.",
  notifications: "To tell you when a guest arrives.",
};
const GERMAN_REASONS: Record<PermissionKind, string> = {
  camera: "Damit Ihre Teammitglieder Sie während der Besprechung sehen können.",
  microphone: "Damit Ihre Teammitglieder Sie während der Besprechung hören können.",
  location: "Damit wir Ihnen die nächstgelegenen Besprechungsräume anzeigen können.",
  notifications: "Damit wir Sie über die Ankunft Ihrer Gäste benachrichtigen können.",
};
const kinds = (params.get("for")?.split(",") ?? ["camera", "microphone"]).filter(
  (k): k is PermissionKind => k in REASONS,
);
const permissions: PermissionItem[] = kinds.map((name) => ({
  name,
  reason: (german ? GERMAN_REASONS : REASONS)[name],
}));

const GERMAN: Partial<PermissionLabels> = {
  camera: "Kamera",
  microphone: "Mikrofon",
  location: "Standort",
  notifications: "Benachrichtigungen",
  and: "und",
  title: "{permission} für diese Besprechung einschalten",
  allow: "Zugriff erlauben",
  allowAll: "Zugriff auf {permission} erlauben",
  later: "Vielleicht später",
  close: "Schließen",
  hintTitle: "Wählen Sie „Zulassen“",
  hintText: "Ihr Browser fragt nach dem Zugriff auf {permission}.",
  hintAllow: "Zulassen",
  blockedTitle: "Blockierung für {permission} aufheben",
  blockedText:
    "Der Zugriff ist für diese Website blockiert. Sobald Sie ihn einschalten, geht es hier automatisch weiter.",
  help: "Anleitung anzeigen",
  confirm: "Ich habe die Berechtigungen aktualisiert",
  stillBlocked: "Der Zugriff ist weiterhin blockiert. Bitte überprüfen Sie die Schritte.",
  reload: "Falls Sie ihn bereits eingeschaltet haben, laden Sie diese Seite neu.",
  tagAllowed: "Zugelassen",
  tagBlocked: "Blockiert",
};
const GERMAN_GUIDES: PermissionGuides = {
  chrome: {
    steps: [
      "Wählen Sie links in der Adressleiste das Symbol „Websiteinformationen anzeigen“ aus.",
      "Schalten Sie {permission} ein. Falls der Eintrag fehlt, öffnen Sie die Website-Einstellungen.",
    ],
    drawing: "sliders",
  },
};

const stub = state && pretendState(state, kinds);
const browser = one("browser", BROWSERS);
if (browser) pretendBrowser(browser);

// What the host received, read by the e2e suite.
const log = {
  granted: 0,
  dismissed: 0,
  statuses: [] as string[],
  latitude: undefined as number | undefined,
};
Object.assign(window, { permissionLog: log, permissionStub: stub });

const SCENE = kinds.includes("camera") || kinds.includes("microphone");

function App() {
  const [open, setOpen] = useState(!!state);
  const [stream, setStream] = useState<MediaStream>();
  const [done, setDone] = useState(false);
  useEffect(() => () => stream?.getTracks().forEach((t) => void t.stop()), [stream]);
  const show = useCallback(
    (video: HTMLVideoElement | null) => {
      if (video && stream) video.srcObject = stream;
    },
    [stream],
  );

  return (
    <main>
      <div>
        <h1>
          {SCENE
            ? "Weekly planning"
            : kinds.includes("location")
              ? "Rooms near you"
              : "Your visitors"}
        </h1>
        <p className="quiet">
          {SCENE
            ? "Starts at 10:00 · Priya, Tomás and 4 others are here"
            : kinds.includes("location")
              ? "12 rooms are free this morning"
              : "3 guests are expected today"}
        </p>
      </div>
      {placement !== "dialog" && widget()}
      {SCENE && (
        <div className="stage">
          {stream ? <video ref={show} autoPlay playsInline muted /> : "Your camera is off"}
        </div>
      )}
      {placement === "dialog" && (
        <button type="button" className="join" onClick={() => setOpen(true)}>
          {SCENE ? "Join with camera" : kinds.includes("location") ? "Find a room" : "Notify me"}
        </button>
      )}
      {done && <p className="quiet">You're all set.</p>}
      {placement === "dialog" && widget()}
    </main>
  );

  function widget() {
    return (
      <Permission
        permissions={permissions}
        placement={placement}
        ask={one("ask", ["reasons", "picture", "plain"] as const)}
        hint={one("hint", ["drawing", "arrow", "none"] as const)}
        surface={one("surface", ["solid", "glow", "frosted"] as const)}
        theme={theme}
        open={placement === "dialog" ? open : undefined}
        onOpenChange={setOpen}
        storageKey={params.has("remember") ? "roundtable-permission" : null}
        labels={german ? GERMAN : undefined}
        guides={german ? GERMAN_GUIDES : undefined}
        onStatusChange={(s) => log.statuses.push(s.status)}
        onDismiss={() => log.dismissed++}
        onGrant={(grant) => {
          log.granted++;
          log.latitude = grant.position?.coords.latitude;
          setDone(true);
          if (params.get("take") !== "no") setStream(grant.takeStream());
        }}
      />
    );
  }
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

/** Presses the widget's main button as often as the state in the URL needs. */
async function reach(presses: number) {
  const find = (scope: string) =>
    document.querySelector<HTMLElement>(`${scope} [data-widgo-pm-allow]`);
  const wait = async (scope: string) => {
    while (!find(scope)) await new Promise((r) => setTimeout(r, 20));
    return find(scope);
  };
  const inPage = "[data-widgo-pm-inline]";
  const inDialog = "[data-widgo-pm-panel]";
  // In the page, a blocked state opens its steps with a press of its own.
  if (placement !== "dialog" && params.has("guide")) (await wait(inPage))?.click();
  for (let i = 0; i < presses; i++) {
    (await wait(state === "still" || placement === "dialog" ? inDialog : inPage))?.click();
  }
}
void reach(pressesFor(state));
