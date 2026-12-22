import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultFeedbackLabels } from "../../src/feedback/labels";
import { ScaleGroup } from "../../src/feedback/scale";
import type { FeedbackAnimation, FeedbackScale } from "../../src/feedback/types";

afterEach(cleanup);

function Harness({
  scale,
  points = 5,
  onChange,
  initial = null,
  animation,
}: {
  scale: FeedbackScale;
  points?: number;
  onChange?: (v: number, commit: boolean) => void;
  initial?: number | null;
  animation?: FeedbackAnimation;
}) {
  const [value, setValue] = useState<number | null>(initial);
  return (
    <>
      <p id="q">How was it?</p>
      <ScaleGroup
        scale={scale}
        points={points}
        value={value}
        labels={defaultFeedbackLabels}
        labelledBy="q"
        animation={animation}
        onChange={(v, commit) => {
          setValue(v);
          onChange?.(v, commit);
        }}
      />
    </>
  );
}

const radios = () => screen.getAllByRole("radio");

describe("ScaleGroup", () => {
  it("is a named radio group with one tab stop", () => {
    render(<Harness scale="faces" />);
    const group = screen.getByRole("radiogroup", { name: "How was it?" });
    expect(group.getAttribute("data-widgo-fb-scale")).toBe("faces");
    expect(radios().map((r) => r.getAttribute("aria-label"))).toEqual([
      "Very bad",
      "Bad",
      "Okay",
      "Good",
      "Very good",
    ]);
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1, -1, -1, -1]);
    expect(radios().every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
  });

  it("commits on click and moves the tab stop to the checked point", () => {
    const onChange = vi.fn();
    render(<Harness scale="faces" points={3} onChange={onChange} />);
    fireEvent.click(radios()[2] as HTMLElement);
    expect(onChange).toHaveBeenCalledWith(3, true);
    expect(radios()[2]?.getAttribute("aria-checked")).toBe("true");
    expect(radios().map((r) => r.tabIndex)).toEqual([-1, -1, 0]);
  });

  it("moves with arrows, wraps, and jumps with Home and End, without committing", () => {
    const onChange = vi.fn();
    render(<Harness scale="numbers" onChange={onChange} initial={1} />);
    const group = screen.getByRole("radiogroup");
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(2, false);
    expect(document.activeElement).toBe(radios()[1]);
    fireEvent.keyDown(group, { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith(3, false);
    fireEvent.keyDown(group, { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith(5, false);
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(1, false);
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith(5, false);
    fireEvent.keyDown(group, { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith(1, false);
    fireEvent.keyDown(group, { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith(5, false);
    const calls = onChange.mock.calls.length;
    fireEvent.keyDown(group, { key: "a" });
    expect(onChange).toHaveBeenCalledTimes(calls);
  });

  it("mirrors left and right in a right-to-left page", () => {
    const onChange = vi.fn();
    render(
      <div dir="rtl" style={{ direction: "rtl" }}>
        <Harness scale="stars" onChange={onChange} initial={2} />
      </div>,
    );
    fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith(3, false);
    // The vertical arrows keep their meaning.
    fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith(4, false);
    fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith(3, false);
  });

  it("starts arrow travel from the first point when nothing is checked", () => {
    const onChange = vi.fn();
    render(<Harness scale="thumbs" onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(1, false);
  });

  it("names thumbs, fills stars up to the value, and labels the ends", () => {
    const { unmount } = render(<Harness scale="thumbs" />);
    expect(radios().map((r) => r.getAttribute("aria-label"))).toEqual(["Bad", "Good"]);
    expect(radios()[0]?.querySelector("svg")).toBeTruthy();
    unmount();

    render(<Harness scale="stars" initial={3} />);
    expect(radios().map((r) => r.hasAttribute("data-filled"))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    const ends = document.querySelector("[data-widgo-fb-ends]");
    expect(ends?.getAttribute("aria-hidden")).toBe("true");
    expect(ends?.textContent).toBe("PoorExcellent");
  });

  it("shows numbers as text, eleven for nps, and no ends for faces", () => {
    const { unmount } = render(<Harness scale="nps" />);
    expect(radios()).toHaveLength(11);
    expect(radios()[0]?.textContent).toBe("0");
    expect(radios()[0]?.getAttribute("aria-label")).toBe("0, Poor");
    unmount();
    render(<Harness scale="faces" />);
    expect(document.querySelector("[data-widgo-fb-ends]")).toBeNull();
  });

  it("renders nothing for no scale", () => {
    const { container } = render(
      <ScaleGroup
        scale="none"
        points={5}
        value={null}
        labels={defaultFeedbackLabels}
        labelledBy="q"
        onChange={() => {}}
      />,
    );
    expect(container.innerHTML).toBe("");
  });

  describe("press animation", () => {
    afterEach(() => vi.useRealTimers());

    it("plays on the pressed point, then clears", () => {
      vi.useFakeTimers();
      render(<Harness scale="faces" />);
      const good = screen.getByRole("radio", { name: "Good" });
      fireEvent.click(good);
      expect(good.hasAttribute("data-play")).toBe(true);
      expect(screen.getByRole("radiogroup").hasAttribute("data-play")).toBe(true);
      act(() => vi.advanceTimersByTime(700));
      expect(good.hasAttribute("data-play")).toBe(false);
      expect(screen.getByRole("radiogroup").hasAttribute("data-play")).toBe(false);
    });

    it("stays still for arrow travel", () => {
      render(<Harness scale="numbers" />);
      fireEvent.keyDown(radios()[0] as HTMLElement, { key: "ArrowRight" });
      expect(document.querySelector("[data-play]")).toBeNull();
    });

    it("numbers the stars so the fill can cascade", () => {
      render(<Harness scale="stars" />);
      expect(radios().map((r) => r.style.getPropertyValue("--i"))).toEqual([
        "0",
        "1",
        "2",
        "3",
        "4",
      ]);
    });

    it("adds six particles only for the burst", () => {
      const { unmount } = render(<Harness scale="thumbs" animation="burst" />);
      fireEvent.click(screen.getByRole("radio", { name: "Good" }));
      expect(document.querySelectorAll("[data-widgo-fb-particle]")).toHaveLength(6);
      unmount();
      render(<Harness scale="thumbs" animation="pop" />);
      fireEvent.click(screen.getByRole("radio", { name: "Good" }));
      expect(document.querySelectorAll("[data-widgo-fb-particle]")).toHaveLength(0);
    });

    it("never plays with animation none", () => {
      render(<Harness scale="faces" animation="none" />);
      fireEvent.click(screen.getByRole("radio", { name: "Good" }));
      expect(document.querySelector("[data-play]")).toBeNull();
    });
  });
});
