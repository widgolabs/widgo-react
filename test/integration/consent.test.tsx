import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CookieConsent, type CookieConsentProps, createConsent } from "../../src/consent";
import type { ConsentCategory } from "../../src/core/consent";

const categories: ConsentCategory[] = [
  { id: "necessary", label: "Necessary", description: "Sign-in and security.", required: true },
  { id: "analytics", label: "Analytics", description: "Anonymous usage stats." },
  { id: "marketing", label: "Marketing", description: "Ads on other sites." },
];

const proto = HTMLDialogElement.prototype;
const original = { show: proto.show, showModal: proto.showModal, close: proto.close };
let calls: { showModal: number; close: number };

beforeEach(() => {
  localStorage.clear();
  calls = { showModal: 0, close: 0 };
  proto.showModal = function (this: HTMLDialogElement) {
    calls.showModal++;
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    calls.close++;
    this.removeAttribute("open");
  };
});

afterEach(() => {
  cleanup();
  Object.assign(proto, original);
  vi.restoreAllMocks();
});

function mount(props: Partial<CookieConsentProps> = {}, cats = categories) {
  const consent = props.consent ?? createConsent({ categories: cats });
  const onChange = props.onChange ?? vi.fn();
  const view = render(<CookieConsent {...props} consent={consent} onChange={onChange} />);
  const root = () => document.querySelector("[data-widgo-cc]") as HTMLElement | null;
  const banner = () => document.querySelector("[data-widgo-cc-banner]") as HTMLElement | null;
  const prefs = () => document.querySelector("[data-widgo-cc-prefs]") as HTMLElement | null;
  return { ...view, consent, onChange, root, banner, prefs };
}

const button = (name: string) => screen.getByRole("button", { name });
const status = () => screen.getByRole("status");

describe("CookieConsent: the no-flash rule", () => {
  it("renders nothing on the server", () => {
    const consent = createConsent({ categories });
    expect(renderToString(<CookieConsent consent={consent} />)).toBe("");
  });

  it("renders nothing for a visitor who already chose", () => {
    createConsent({ categories }).acceptAll();
    const { root, banner } = mount();
    expect(banner()).toBeNull();
    expect(root()?.getAttribute("data-state")).toBe("closed");
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("shows the banner to an undecided visitor once mounted", () => {
    const { banner, root } = mount();
    expect(banner()).not.toBeNull();
    expect(root()?.getAttribute("data-state")).toBe("open");
  });

  it("asks again after a reset", () => {
    createConsent({ categories }).acceptAll();
    const { consent, banner } = mount();
    expect(banner()).toBeNull();
    act(() => consent.reset());
    expect(banner()).not.toBeNull();
  });
});

describe("CookieConsent banner", () => {
  it("is a card region named by its title, with the defaults on the root", () => {
    const { root, banner } = mount();
    const r = root() as HTMLElement;
    expect(r.getAttribute("data-placement")).toBe("card");
    expect(r.getAttribute("data-side")).toBe("bottom");
    expect(r.getAttribute("data-position")).toBe("end");
    expect(r.getAttribute("data-layout")).toBe("list");
    expect(r.getAttribute("data-surface")).toBe("solid");
    expect(r.getAttribute("data-styled")).toBe("true");
    expect(r.hasAttribute("data-theme")).toBe(false);
    expect(screen.getByRole("region", { name: "Cookies" })).toBe(banner());
    expect(banner()?.tagName).toBe("SECTION");
    expect(
      screen.getByText(/We use cookies to run this site/).hasAttribute("data-widgo-cc-message"),
    ).toBe(true);
    expect(calls.showModal).toBe(0);
  });

  it("puts reject, accept and customise in one row, reject and accept alike", () => {
    mount();
    const reject = button("Reject all");
    const accept = button("Accept all");
    const row = reject.parentElement as HTMLElement;
    expect(row.hasAttribute("data-widgo-cc-actions")).toBe(true);
    expect([...row.children].map((b) => b.textContent)).toEqual([
      "Reject all",
      "Accept all",
      "Customise",
    ]);
    const shape = (el: Element) =>
      [...el.attributes].map((a) => a.name.replace(/-(reject|accept)$/, "")).join();
    expect(shape(reject)).toBe(shape(accept));
    expect(screen.queryByRole("button", { name: /close/i })).toBeNull();
  });

  it("passes the props, labels and children through", () => {
    const { root } = mount({
      placement: "bar",
      side: "top",
      position: "start",
      layout: "accordion",
      surface: "frosted",
      theme: "dark",
      unstyled: true,
      className: "mine",
      labels: { title: "Biscuits", accept: "Yes please" },
      children: <a href="/cookies">Cookie policy</a>,
    });
    const r = root() as HTMLElement;
    expect(r.className).toBe("mine");
    expect(r.getAttribute("data-placement")).toBe("bar");
    expect(r.getAttribute("data-side")).toBe("top");
    expect(r.getAttribute("data-position")).toBe("start");
    expect(r.getAttribute("data-layout")).toBe("accordion");
    expect(r.getAttribute("data-surface")).toBe("frosted");
    expect(r.getAttribute("data-theme")).toBe("dark");
    expect(r.getAttribute("data-styled")).toBe("false");
    expect(screen.getByRole("region", { name: "Biscuits" })).toBeTruthy();
    expect(button("Yes please")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cookie policy" })).toBeTruthy();
  });

  it("drops Customise with customize={false}", () => {
    mount({ customize: false });
    expect(screen.queryByRole("button", { name: "Customise" })).toBeNull();
    expect(button("Reject all")).toBeTruthy();
  });

  it("shows a single OK when every category is required", () => {
    const { consent } = mount({}, [{ id: "necessary", label: "Necessary", required: true }]);
    expect(screen.queryByRole("button", { name: "Accept all" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Customise" })).toBeNull();
    fireEvent.click(button("OK"));
    expect(consent.get().decided).toBe(true);
  });

  it("accept all stores the choice, closes, announces and reports it", () => {
    const { consent, banner, onChange, root } = mount();
    expect(status().textContent).toBe("");
    fireEvent.click(button("Accept all"));
    expect(consent.has("analytics")).toBe(true);
    expect(banner()).toBeNull();
    expect(root()?.getAttribute("data-state")).toBe("closed");
    expect(status().textContent).toBe("Your cookie choices were saved.");
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(consent.record());
  });

  it("reject all is as easy as accept", () => {
    const { consent, banner, onChange } = mount();
    fireEvent.click(button("Reject all"));
    expect(consent.get().decided).toBe(true);
    expect(consent.has("analytics")).toBe(false);
    expect(banner()).toBeNull();
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        categories: { necessary: true, analytics: false, marketing: false },
      }),
    );
  });

  it("reports choices made through the store, but not the stored one on mount", () => {
    createConsent({ categories }).acceptAll();
    const { consent, onChange } = mount();
    expect(onChange).not.toHaveBeenCalled();
    act(() => consent.rejectAll());
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("ignores Escape on a bar or card banner", () => {
    const { consent, banner } = mount();
    fireEvent.keyDown(button("Accept all"), { key: "Escape" });
    expect(banner()).not.toBeNull();
    expect(consent.get().decided).toBe(false);
  });

  it("keeps the banner mounted until its exit transition ends", () => {
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      transitionDuration: "0.2s",
    } as CSSStyleDeclaration);
    const { banner } = mount();
    const el = banner() as HTMLElement;
    // Role queries read the computed style, so the button is found by its part.
    fireEvent.click(el.querySelector("[data-widgo-cc-accept]") as HTMLElement);
    expect(banner()).toBe(el);
    expect(el.getAttribute("data-state")).toBe("closed");
    fireEvent.transitionEnd(el);
    expect(banner()).toBeNull();
  });
});

describe("CookieConsent modal", () => {
  it("puts focus on the dialog itself, not on the first link inside", () => {
    const { banner } = mount({
      placement: "modal",
      children: <a href="/cookies">Cookie policy</a>,
    });
    expect(document.activeElement).toBe(banner());
  });

  it("is a modal dialog that Escape, cancel and a stray close can't dismiss", () => {
    const { banner, consent } = mount({ placement: "modal" });
    const dialog = banner() as HTMLDialogElement;
    expect(dialog.tagName).toBe("DIALOG");
    expect(calls.showModal).toBe(1);
    expect(screen.getByRole("dialog", { name: "Cookies" })).toBe(dialog);
    fireEvent.keyDown(dialog, { key: "Escape" });
    const cancel = new Event("cancel", { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(dialog.hasAttribute("open")).toBe(true);
    // A browser that closes it anyway gets it reopened.
    dialog.removeAttribute("open");
    fireEvent(dialog, new Event("close"));
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(consent.get().decided).toBe(false);
  });

  it("customise shows the preferences in place, and Escape goes back to the banner", () => {
    const { banner, prefs, consent } = mount({ placement: "modal" });
    const customise = button("Customise");
    customise.focus();
    fireEvent.click(customise);
    expect(prefs()).toBeNull();
    expect(screen.getByRole("dialog", { name: "Cookie preferences" })).toBe(banner());
    expect(document.querySelector("[data-widgo-cc-body]")?.hasAttribute("hidden")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("switch", { name: "Analytics" }));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(consent.get().open).toBe(false);
    expect(consent.get().decided).toBe(false);
    expect(screen.getByRole("dialog", { name: "Cookies" })).toBe(banner());
    expect(document.activeElement).toBe(button("Customise"));
  });

  it("closes on a choice, and the trigger reopens it as the preferences", () => {
    const { banner, consent } = mount({ placement: "modal", trigger: "link" });
    fireEvent.click(button("Customise"));
    fireEvent.click(screen.getByRole("switch", { name: "Marketing" }));
    fireEvent.click(button("Save choices"));
    expect(consent.has("marketing")).toBe(true);
    expect(banner()).toBeNull();
    const trigger = button("Cookie settings");
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Cookie preferences" })).toBe(banner());
    expect(screen.getByRole("switch", { name: "Marketing" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    const cancel = new Event("cancel", { cancelable: true });
    act(() => {
      banner()?.dispatchEvent(cancel);
    });
    expect(cancel.defaultPrevented).toBe(true);
    expect(banner()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("CookieConsent preferences from a bar or card", () => {
  it("customise opens them as a modal dialog over the banner", () => {
    const { prefs, banner } = mount();
    const customise = button("Customise");
    customise.focus();
    fireEvent.click(customise);
    const dialog = prefs() as HTMLDialogElement;
    expect(dialog.tagName).toBe("DIALOG");
    expect(calls.showModal).toBe(1);
    expect(screen.getByRole("dialog", { name: "Cookie preferences" })).toBe(dialog);
    expect(document.activeElement).toBe(screen.getByRole("switch", { name: "Analytics" }));
    expect(banner()).not.toBeNull();
  });

  it("Escape and close leave without saving, and focus goes back to Customise", () => {
    const { prefs, consent, banner } = mount({ placement: "bar" });
    button("Customise").focus();
    fireEvent.click(button("Customise"));
    fireEvent.click(screen.getByRole("switch", { name: "Analytics" }));
    fireEvent.keyDown(prefs() as HTMLElement, { key: "Escape" });
    expect(prefs()).toBeNull();
    expect(consent.get().decided).toBe(false);
    expect(banner()).not.toBeNull();
    expect(document.activeElement).toBe(button("Customise"));

    fireEvent.click(button("Customise"));
    // A fresh draft each time.
    expect(screen.getByRole("switch", { name: "Analytics" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    fireEvent.click(button("Close"));
    expect(prefs()).toBeNull();
    expect(consent.get().decided).toBe(false);

    fireEvent.click(button("Customise"));
    const cancel = new Event("cancel", { cancelable: true });
    act(() => {
      prefs()?.dispatchEvent(cancel);
    });
    expect(cancel.defaultPrevented).toBe(true);
    expect(prefs()).toBeNull();
  });

  it("a choice there closes the preferences and the banner, and focus returns to the page", () => {
    const outside = document.createElement("button");
    document.body.append(outside);
    const { prefs, banner, consent } = mount();
    outside.focus();
    button("Customise").focus();
    fireEvent.click(button("Customise"));
    fireEvent.click(screen.getByRole("switch", { name: "Analytics" }));
    fireEvent.click(button("Save choices"));
    expect(consent.get().categories).toEqual({
      necessary: true,
      analytics: true,
      marketing: false,
    });
    expect(prefs()).toBeNull();
    expect(banner()).toBeNull();
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("leaves focus alone when it is on the page", () => {
    const outside = document.createElement("input");
    document.body.append(outside);
    const { consent } = mount();
    outside.focus();
    act(() => consent.acceptAll());
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("blurs a choice that leaves focus nowhere to go", () => {
    mount();
    const accept = button("Accept all");
    accept.focus();
    fireEvent.click(accept);
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves focus alone when it is elsewhere on the page", () => {
    const outside = document.createElement("button");
    document.body.append(outside);
    const { consent } = mount();
    outside.focus();
    act(() => consent.acceptAll());
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("focuses the first button when there is no switch", () => {
    const { consent } = mount({}, [{ id: "necessary", label: "Necessary", required: true }]);
    act(() => consent.open());
    expect(document.activeElement).toBe(button("Close"));
  });

  it("a browser close keeps the state in step", () => {
    const { prefs, consent } = mount();
    fireEvent.click(button("Customise"));
    const dialog = prefs() as HTMLDialogElement;
    dialog.removeAttribute("open");
    fireEvent(dialog, new Event("close"));
    expect(consent.get().open).toBe(false);
  });
});

describe("CookieConsent trigger", () => {
  it("none: nothing after a choice", () => {
    mount();
    fireEvent.click(button("Accept all"));
    expect(document.querySelector("[data-widgo-cc-trigger]")).toBeNull();
  });

  it("icon: a round button named by the settings label, reopening prefilled choices", () => {
    const { consent, prefs } = mount({ trigger: "icon" });
    expect(document.querySelector("[data-widgo-cc-trigger]")).toBeNull();
    fireEvent.click(button("Reject all"));
    const trigger = button("Cookie settings");
    expect(trigger.getAttribute("data-widgo-cc-trigger")).toBe("icon");
    expect(trigger.querySelector("svg")).not.toBeNull();
    expect(trigger.textContent).toBe("");
    trigger.focus();
    fireEvent.click(trigger);
    expect(prefs()).not.toBeNull();
    expect(screen.queryByRole("region")).toBeNull();
    const analytics = screen.getByRole("switch", { name: "Analytics" });
    expect(analytics.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(analytics);
    fireEvent.click(button("Save choices"));
    expect(consent.has("analytics")).toBe(true);
    expect(prefs()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("link: a text button with the settings label", () => {
    mount({ trigger: "link" });
    fireEvent.click(button("Accept all"));
    const trigger = button("Cookie settings");
    expect(trigger.getAttribute("data-widgo-cc-trigger")).toBe("link");
    expect(trigger.textContent).toBe("Cookie settings");
    fireEvent.click(trigger);
    expect(screen.getByRole("switch", { name: "Marketing" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("consent.open() from a footer link shows the preferences, prefilled", () => {
    const link = document.createElement("button");
    document.body.append(link);
    createConsent({ categories }).save({ analytics: true });
    const { consent, prefs } = mount();
    expect(prefs()).toBeNull();
    link.focus();
    act(() => consent.open());
    expect(prefs()).not.toBeNull();
    expect(screen.getByRole("switch", { name: "Analytics" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(button("Close"));
    expect(prefs()).toBeNull();
    expect(document.activeElement).toBe(link);
    link.remove();
  });
});
