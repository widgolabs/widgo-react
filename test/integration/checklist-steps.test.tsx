import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultChecklistLabels, fill } from "../../src/checklist/labels";
import { Progress } from "../../src/checklist/progress";
import { Steps } from "../../src/checklist/steps";
import type { ChecklistLayout, ChecklistStep } from "../../src/checklist/types";
import { checklistProgress } from "../../src/core/checklist";

afterEach(cleanup);

const labels = defaultChecklistLabels;

const steps: ChecklistStep[] = [
  { id: "logo", title: "Add your logo", description: "Shown on invoices.", done: true },
  {
    id: "client",
    title: "Add your first client",
    description: "Name and email are enough.",
    action: { label: "Add client", onClick: vi.fn() },
    done: false,
  },
  { id: "bank", title: "Connect a bank", action: { label: "Connect", href: "/bank" }, done: false },
  { id: "team", title: "Invite your team", optional: true, done: false },
];

function steps$(layout: ChecklistLayout, onStepAction = vi.fn(), list = steps) {
  return render(<Steps steps={list} layout={layout} labels={labels} onStepAction={onStepAction} />);
}

describe("fill", () => {
  it("fills known placeholders and leaves the rest", () => {
    expect(fill("{done} of {total} done", { done: 2, total: 5 })).toBe("2 of 5 done");
    expect(fill("{title} done {x}", { title: "A" })).toBe("A done {x}");
  });
});

describe("Progress", () => {
  const count = checklistProgress(steps.slice(0, 2));

  it.each(["bar", "ring", "count"] as const)("%s is a progressbar with words", (kind) => {
    const { container } = render(
      <>
        <h2 id="t">Get started</h2>
        <Progress kind={kind} count={count} labels={labels} labelledBy="t" />
      </>,
    );
    const bar = screen.getByRole("progressbar", { name: "Get started" });
    expect(bar.getAttribute("aria-valuenow")).toBe("1");
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("2");
    expect(bar.getAttribute("aria-valuetext")).toBe("1 of 2 done");
    expect(bar.style.getPropertyValue("--p")).toBe("0.5");
    expect(container.querySelector("[data-widgo-ck-fill]") !== null).toBe(kind === "bar");
    expect(container.querySelector("[data-widgo-ck-ring]") !== null).toBe(kind === "ring");
    expect(bar.textContent).toBe(kind === "ring" ? "1/2" : "1 of 2 done");
  });

  it("mirrors the progress in the pill without a role, as a fraction", () => {
    const { container } = render(
      <Progress kind="ring" count={count} labels={labels} labelledBy="t" pill />,
    );
    expect(screen.queryByRole("progressbar")).toBeNull();
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.textContent).toBe("1/2");
  });

  it("has nothing to fill with no counted steps", () => {
    render(<Progress kind="bar" count={checklistProgress([])} labels={labels} labelledBy="t" />);
    expect(screen.getByRole("progressbar").style.getPropertyValue("--p")).toBe("0");
  });
});

describe("Steps", () => {
  it("list: every step's body shows, done and optional are marked, done is read out", () => {
    const { container } = steps$("list");
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items.map((i) => i.hasAttribute("data-done"))).toEqual([true, false, false, false]);
    expect(items.map((i) => i.hasAttribute("data-optional"))).toEqual([false, false, false, true]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Add your logoAdd your logo done",
      "Add your first client",
      "Connect a bank",
      "Invite your teamOptional",
    ]);
    expect(screen.getByRole("heading", { name: "Add your logo done" })).toBeTruthy();
    expect(within(items[3] as HTMLElement).getByText("Optional")).toBeTruthy();
    expect(screen.queryByRole("button", { expanded: true })).toBeNull();
    expect(screen.getByText("Shown on invoices.")).toBeTruthy();
    expect(container.querySelector("[data-widgo-ck-status] svg")).not.toBeNull();
  });

  it("actions are buttons, or links with a safe href; both report to the host", () => {
    const onStepAction = vi.fn();
    steps$("list", onStepAction);
    fireEvent.click(screen.getByRole("button", { name: "Add client" }));
    expect(steps[1]?.action?.onClick).toHaveBeenCalledTimes(1);
    expect(onStepAction).toHaveBeenLastCalledWith(steps[1]);
    const link = screen.getByRole("link", { name: "Connect" });
    expect(link.getAttribute("href")).toBe("/bank");
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(onStepAction).toHaveBeenLastCalledWith(steps[2]);
  });

  it("an unsafe href becomes a plain button", () => {
    const evil = [
      { id: "x", title: "X", action: { label: "Go", href: "java\tscript:alert(1)" }, done: false },
      { id: "y", title: "Y", action: { label: "Bad", href: "http://[" }, done: false },
    ];
    steps$("list", vi.fn(), evil);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: "Go" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bad" })).toBeTruthy();
  });

  it("accordion: the first step not done starts expanded; one at a time; it can close", () => {
    steps$("accordion");
    const head = (name: RegExp) => screen.getByRole("button", { name });
    expect(head(/^Add your logo/).getAttribute("aria-expanded")).toBe("false");
    const client = head(/^Add your first client/);
    expect(client.getAttribute("aria-expanded")).toBe("true");
    const body = document.getElementById(client.getAttribute("aria-controls") as string);
    expect(body?.hidden).toBe(false);
    expect(within(body as HTMLElement).getByRole("button", { name: "Add client" })).toBeTruthy();
    expect(screen.getByText("Shown on invoices.").closest("[hidden]")).not.toBeNull();

    fireEvent.click(head(/^Add your logo/));
    expect(head(/^Add your logo/).getAttribute("aria-expanded")).toBe("true");
    expect(client.getAttribute("aria-expanded")).toBe("false");
    expect(body?.hidden).toBe(true);
    expect(screen.getByText("Shown on invoices.").closest("[hidden]")).toBeNull();

    fireEvent.click(head(/^Add your logo/));
    expect(screen.queryByRole("button", { expanded: true })).toBeNull();
  });

  it("accordion: nothing is expanded when everything is done", () => {
    steps$(
      "accordion",
      vi.fn(),
      steps.map((s) => ({ ...s, done: true })),
    );
    expect(screen.queryByRole("button", { expanded: true })).toBeNull();
  });

  it("split: the first step not done is selected, and one always stays selected", () => {
    const { container } = steps$("split");
    const client = screen.getByRole("button", { name: /^Add your first client/ });
    expect(client.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(client);
    expect(client.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /^Connect a bank/ }));
    expect(client.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelectorAll("[data-widgo-ck-step][data-expanded]")).toHaveLength(1);
    const list = screen.getByRole("list");
    expect(list.style.getPropertyValue("--n")).toBe("4");
  });

  it("split: selects the first step when everything is done, and recovers from a removed one", () => {
    const done = steps.map((s) => ({ ...s, done: true }));
    const view = steps$("split", vi.fn(), done);
    expect(
      screen.getByRole("button", { name: /^Add your logo/ }).getAttribute("aria-expanded"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /^Connect a bank/ }));
    view.rerender(
      <Steps steps={done.slice(0, 2)} layout="split" labels={labels} onStepAction={vi.fn()} />,
    );
    expect(
      screen.getByRole("button", { name: /^Add your logo/ }).getAttribute("aria-expanded"),
    ).toBe("true");
  });
});
