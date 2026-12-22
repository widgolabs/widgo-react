import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultConsentLabels } from "../../src/consent/labels";
import { Preferences } from "../../src/consent/preferences";
import type { ConsentLayout } from "../../src/consent/types";
import { type ConsentCategory, createConsent } from "../../src/core/consent";

const categories: ConsentCategory[] = [
  { id: "necessary", label: "Necessary", description: "Sign-in and security.", required: true },
  { id: "analytics", label: "Analytics", description: "Anonymous usage stats." },
  { id: "marketing", label: "Marketing" },
];

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function mount(layout: ConsentLayout = "list", cats = categories) {
  const consent = createConsent({ categories: cats });
  const onClose = vi.fn();
  const view = render(
    <Preferences
      consent={consent}
      layout={layout}
      labels={defaultConsentLabels}
      titleId="t"
      onClose={onClose}
    />,
  );
  return { ...view, consent, onClose };
}

const sw = (name: string) => screen.getByRole("switch", { name });

describe("Preferences", () => {
  it("lists every category, with switches off and a fixed note on required ones", () => {
    const { container } = mount();
    expect(screen.getByRole("heading", { name: "Cookie preferences" }).id).toBe("t");
    expect(container.querySelectorAll("[data-widgo-cc-category]")).toHaveLength(3);
    expect(screen.queryByRole("switch", { name: "Necessary" })).toBeNull();
    expect(screen.getByText("Always on").hasAttribute("data-widgo-cc-required")).toBe(true);
    expect(sw("Analytics").getAttribute("aria-checked")).toBe("false");
    expect(sw("Marketing").getAttribute("aria-checked")).toBe("false");
    expect(sw("Analytics").hasAttribute("data-widgo-cc-switch")).toBe(true);
    // The description describes the switch.
    const desc = document.getElementById(sw("Analytics").getAttribute("aria-describedby") ?? "");
    expect(desc?.textContent).toBe("Anonymous usage stats.");
    expect(sw("Marketing").hasAttribute("aria-describedby")).toBe(false);
    expect(container.querySelector("[data-widgo-cc-categories]")?.getAttribute("data-layout")).toBe(
      "list",
    );
  });

  it("toggles a switch and saves only on Save choices", () => {
    const { consent } = mount();
    fireEvent.click(sw("Analytics"));
    expect(sw("Analytics").getAttribute("aria-checked")).toBe("true");
    expect(consent.get().decided).toBe(false);
    fireEvent.click(sw("Analytics"));
    fireEvent.click(sw("Marketing"));
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }));
    expect(consent.get().categories).toEqual({
      necessary: true,
      analytics: false,
      marketing: true,
    });
  });

  it("offers reject all and accept all in the footer, styled alike", () => {
    const { consent } = mount();
    fireEvent.click(sw("Analytics"));
    const reject = screen.getByRole("button", { name: "Reject all" });
    const accept = screen.getByRole("button", { name: "Accept all" });
    expect(reject.parentElement).toBe(accept.parentElement);
    expect(reject.parentElement?.hasAttribute("data-widgo-cc-actions")).toBe(true);
    fireEvent.click(reject);
    expect(consent.has("analytics")).toBe(false);
    expect(consent.get().decided).toBe(true);
    fireEvent.click(accept);
    expect(consent.has("marketing")).toBe(true);
  });

  it("starts from the current choices", () => {
    const consent = createConsent({ categories });
    consent.save({ marketing: true });
    render(
      <Preferences
        consent={consent}
        layout="cards"
        labels={defaultConsentLabels}
        titleId="t"
        onClose={() => {}}
      />,
    );
    expect(sw("Analytics").getAttribute("aria-checked")).toBe("false");
    expect(sw("Marketing").getAttribute("aria-checked")).toBe("true");
  });

  it("closes without saving", () => {
    const { consent, onClose } = mount();
    fireEvent.click(sw("Analytics"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(consent.get().decided).toBe(false);
  });

  it("cards: one bordered card per category", () => {
    const { container } = mount("cards");
    expect(container.querySelector("[data-widgo-cc-categories]")?.getAttribute("data-layout")).toBe(
      "cards",
    );
    expect(screen.getByText("Sign-in and security.")).toBeTruthy();
  });

  it("accordion: rows expand to show the description, with the switch on the row", () => {
    mount("accordion");
    const row = screen.getByRole("button", { name: "Analytics" });
    expect(row.getAttribute("aria-expanded")).toBe("false");
    const panel = document.getElementById(row.getAttribute("aria-controls") ?? "") as HTMLElement;
    expect(panel.hidden).toBe(true);
    expect(panel.textContent).toBe("Anonymous usage stats.");
    fireEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    // The switch is named by the row and is separate from it.
    expect(sw("Analytics").getAttribute("aria-checked")).toBe("false");
    fireEvent.click(sw("Analytics"));
    expect(row.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(row);
    expect(panel.hidden).toBe(true);
    // A category without a description has nothing to expand.
    expect(screen.queryByRole("button", { name: "Marketing" })).toBeNull();
    expect(sw("Marketing")).toBeTruthy();
  });

  it("shows a single OK when every category is required", () => {
    const { consent } = mount("list", [{ id: "necessary", label: "Necessary", required: true }]);
    expect(screen.queryByRole("button", { name: "Accept all" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject all" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(consent.get().decided).toBe(true);
  });
});
