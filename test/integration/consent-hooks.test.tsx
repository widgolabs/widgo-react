import { act, cleanup, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsentGate, createConsent, useConsent } from "../../src/consent";
import type { Consent } from "../../src/core/consent";

const categories = [
  { id: "necessary", label: "Necessary", required: true },
  { id: "analytics", label: "Analytics" },
];

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function Has({ consent, id }: { consent: Consent; id: string }) {
  return <p>{String(useConsent(consent, id))}</p>;
}

function Decided({ consent }: { consent: Consent }) {
  return <p>{String(useConsent(consent).decided)}</p>;
}

describe("useConsent", () => {
  it("returns the state and follows changes", () => {
    const consent = createConsent({ categories });
    render(<Decided consent={consent} />);
    expect(screen.getByText("false")).toBeTruthy();
    act(() => consent.acceptAll());
    expect(screen.getByText("true")).toBeTruthy();
  });

  it("returns has(id) and follows changes", () => {
    const consent = createConsent({ categories });
    render(
      <>
        <Has consent={consent} id="analytics" />
        <Has consent={consent} id="necessary" />
      </>,
    );
    expect(screen.getAllByText(/true|false/).map((p) => p.textContent)).toEqual(["false", "true"]);
    act(() => consent.save({ analytics: true }));
    expect(screen.getAllByText("true")).toHaveLength(2);
  });
});

describe("ConsentGate", () => {
  it("renders the fallback until the category is granted", () => {
    const consent = createConsent({ categories });
    render(
      <ConsentGate consent={consent} category="analytics" fallback={<p>Blocked</p>}>
        <p>Video</p>
      </ConsentGate>,
    );
    expect(screen.getByText("Blocked")).toBeTruthy();
    expect(screen.queryByText("Video")).toBeNull();
    act(() => consent.acceptAll());
    expect(screen.getByText("Video")).toBeTruthy();
    act(() => consent.rejectAll());
    expect(screen.queryByText("Video")).toBeNull();
  });

  it("renders nothing without a fallback", () => {
    const consent = createConsent({ categories });
    const { container } = render(
      <ConsentGate consent={consent} category="analytics">
        <p>Video</p>
      </ConsentGate>,
    );
    expect(container.innerHTML).toBe("");
  });

  it("hydrates server markup without a mismatch, then shows what was granted", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const recoverable = vi.fn();
    const app = (consent: Consent) => (
      <ConsentGate consent={consent} category="analytics" fallback={<p>Blocked</p>}>
        <p>Video</p>
      </ConsentGate>
    );
    // The server knows nothing about this visitor.
    const html = renderToString(
      app(createConsent({ categories, storage: { get: () => null, set() {} } })),
    );
    expect(html).toContain("Blocked");
    createConsent({ categories }).acceptAll();
    const consent = createConsent({ categories });
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const root = await act(async () =>
      hydrateRoot(container, app(consent), { onRecoverableError: recoverable }),
    );
    expect(recoverable).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(container.textContent).toBe("Video");
    act(() => root.unmount());
  });
});
