import {
  ConsentGate,
  type ConsentRecord,
  CookieConsent,
  createConsent,
} from "@widgo/react/consent";
import "@widgo/react/consent.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?placement=, ?layout=, ?trigger=, ?side=, ?position=, ?surface=,
// ?theme=, ?dir=rtl, ?customize=0, ?storage=cookie, ?required-only, and ?reset (forgets the
// stored choice on load; the page's "Forget my choice" button does the same at any time).
const params = new URLSearchParams(location.search);
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";

const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};

const consent = createConsent({
  categories: params.has("required-only")
    ? [{ id: "necessary", label: "Necessary", required: true }]
    : [
        {
          id: "necessary",
          label: "Necessary",
          description: "Sign-in, security and your cookie choices.",
          required: true,
        },
        { id: "analytics", label: "Analytics", description: "Anonymous visit counts." },
        { id: "marketing", label: "Marketing", description: "Ads on other sites." },
      ],
  version: "2026-12",
  storage: params.get("storage") === "cookie" ? "cookie" : "local",
});
if (params.has("reset")) consent.reset();

const records: ConsentRecord[] = [];
// Exposed for the e2e suite, which reads what the host received.
Object.assign(window, { consent, consentRecords: records });

function App() {
  return (
    <>
      <p>
        <button type="button" onClick={() => consent.open()}>
          Cookie settings
        </button>{" "}
        <button type="button" onClick={() => consent.reset()}>
          Forget my choice
        </button>
      </p>
      <ConsentGate
        consent={consent}
        category="marketing"
        fallback={<p data-testid="video">Accept marketing cookies to see the ward tour.</p>}
      >
        <p data-testid="video">Ward tour video</p>
      </ConsentGate>
      <CookieConsent
        consent={consent}
        placement={one("placement", ["bar", "card", "modal"] as const)}
        layout={one("layout", ["list", "cards", "accordion"] as const)}
        trigger={one("trigger", ["none", "icon", "link"] as const)}
        side={one("side", ["bottom", "top"] as const)}
        position={one("position", ["end", "start"] as const)}
        surface={one("surface", ["solid", "glow", "frosted"] as const)}
        theme={one("theme", ["light", "dark"] as const)}
        customize={params.get("customize") !== "0"}
        onChange={(record) => records.push(record)}
      >
        <a href="#policy">Cookie policy</a>
      </CookieConsent>
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
