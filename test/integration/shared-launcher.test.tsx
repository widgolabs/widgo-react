import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDisclosure, type Disclosure } from "../../src/core/disclosure";
import { DisclosureContext } from "../../src/react/shared/disclosure-context";
import { Launcher as BaseLauncher } from "../../src/react/shared/launcher";

afterEach(cleanup);

function mount(
  store: Disclosure,
  node: React.ReactNode,
  extra?: { label?: string; badge?: React.ReactNode },
) {
  const launcherRef = createRef<HTMLButtonElement>();
  render(
    <DisclosureContext.Provider
      value={{
        store,
        ids: { panel: "p1" },
        launcherRef,
        labels: { close: "Close it" },
        label: "Open it",
        ...extra,
      }}
    >
      {node}
    </DisclosureContext.Provider>,
  );
  return launcherRef;
}

describe("BaseLauncher", () => {
  it("toggles the store and names itself from the open state", () => {
    const store = createDisclosure();
    const ref = mount(store, <BaseLauncher />);
    const button = screen.getByRole("button", { name: "Open it" });
    expect(ref.current).toBe(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe("p1");
    expect(button.hasAttribute("data-widgo-launcher")).toBe(true);
    fireEvent.click(button);
    expect(store.getState().open).toBe(true);
    expect(button.getAttribute("aria-label")).toBe("Close it");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    act(() => store.close());
    expect(button.getAttribute("aria-label")).toBe("Open it");
  });

  it("takes a closed name and a badge from the root, and a host name wins", () => {
    const store = createDisclosure();
    mount(
      store,
      <>
        <BaseLauncher />
        <BaseLauncher aria-label="Mine" />
      </>,
      { label: "Open it, 2 unread", badge: <span data-testid="badge" /> },
    );
    expect(screen.getByRole("button", { name: "Open it, 2 unread" })).toBeTruthy();
    expect(screen.getAllByTestId("badge")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Mine" })).toBeTruthy();
  });

  it("skips the toggle when the host prevents the click", () => {
    const store = createDisclosure();
    mount(store, <BaseLauncher onClick={(e) => e.preventDefault()} />);
    fireEvent.click(screen.getByRole("button"));
    expect(store.getState().open).toBe(false);
  });

  it("hands rendering to its child with asChild", () => {
    const store = createDisclosure();
    mount(
      store,
      <BaseLauncher asChild>
        <a href="#x">Help</a>
      </BaseLauncher>,
      { badge: <span data-testid="badge" /> },
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("badge")).toBeNull();
    fireEvent.click(link);
    expect(store.getState().open).toBe(true);
  });

  it("throws outside a widget root", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<BaseLauncher />)).toThrow();
    vi.restoreAllMocks();
  });
});
