import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetShelfStores, type ShelfEntry, shelfStore } from "../../src/core/shelf";
import {
  distance,
  ease,
  type Point,
  REACH,
  type ShelfDrag,
  shelfDrag,
  shrink,
  throwTo,
  tilt,
} from "../../src/core/shelf-drag";

const entry: ShelfEntry = { id: "a", title: "Aria" };
// The shelf sits at the bottom; the item at the top left.
const box = { left: 400, top: 700, width: 200, height: 60 };
const origin = { left: 10, top: 20, width: 200, height: 100 };

let el: HTMLElement;
let drag: ShelfDrag;

function pointer(type: string, x: number, y: number, more: PointerEventInit = {}) {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    isPrimary: true,
    pointerId: 1,
    pointerType: "mouse",
    clientX: x,
    clientY: y,
    ...more,
  });
  return e;
}
/** A press on `on`, handed over the way ShelfItem does. */
function press(x = 50, y = 50, more: PointerEventInit = {}, on: Element = el) {
  const listener = (e: Event) => drag.press(e as PointerEvent, el, entry);
  el.addEventListener("pointerdown", listener, { once: true });
  on.dispatchEvent(pointer("pointerdown", x, y, more));
  el.removeEventListener("pointerdown", listener);
}
const move = (x: number, y: number, more?: PointerEventInit) =>
  window.dispatchEvent(pointer("pointermove", x, y, more));
const up = (x: number, y: number, more?: PointerEventInit) =>
  window.dispatchEvent(pointer("pointerup", x, y, more));
const phase = () => drag.getState()?.phase;
const touch = { pointerType: "touch" };
/** A pointer's click counts its presses; one from the keyboard says 0. */
const click = (on: Element, detail = 1) =>
  on.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  forgetShelfStores();
  el = document.createElement("div");
  el.innerHTML = "<a href='#x'>Link</a><button>Buy</button><p data-widgo-no-drag>Copy me</p>";
  el.getBoundingClientRect = () => origin as DOMRect;
  document.body.append(el);
  drag = shelfDrag(shelfStore("k"));
  drag.target = () => box;
});

afterEach(() => {
  drag.cancel();
  up(0, 0);
  vi.runAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("drag maths", () => {
  it("measures the distance to a box, 0 inside it", () => {
    expect(distance({ x: 450, y: 720 }, box)).toBe(0);
    expect(distance({ x: 390, y: 720 }, box)).toBe(10);
    expect(distance({ x: 603, y: 764 }, box)).toBe(5);
  });

  it("tilts with speed, up to 8 degrees either way", () => {
    expect(tilt(0)).toBe(0);
    expect(tilt(0.5)).toBe(4);
    expect(tilt(9)).toBe(8);
    expect(tilt(-9)).toBe(-8);
  });

  it("is full size far away and smallest on the shelf", () => {
    expect(shrink(1000)).toBe(1);
    expect(shrink(0)).toBeCloseTo(0.55);
    expect(shrink(90)).toBeGreaterThan(shrink(30));
  });

  it("throws to where the path first reaches the drop area", () => {
    // Straight down from 400px above it, at 2px per ms.
    const hit = throwTo({ x: 500, y: 300 }, { x: 0, y: 2 }, box);
    expect(hit?.x).toBe(500);
    expect(hit?.y).toBeGreaterThanOrEqual(700 - REACH);
    expect(hit?.y).toBeLessThan(box.top + box.height);
    // From the side, aimed at it.
    expect(throwTo({ x: 100, y: 500 }, { x: 2, y: 1.2 }, box)).not.toBeNull();
  });

  it("isn't a throw when it goes away, misses, falls short, or is slow or still", () => {
    const from = { x: 500, y: 300 };
    const none: [Point, Point][] = [
      [from, { x: 0, y: -3 }],
      [from, { x: 3, y: 0 }],
      // Passes 60px beside it, and the reach is 48.
      [
        { x: 660, y: 300 },
        { x: 0, y: 3 },
      ],
      // Aimed right, but it would stop on the way.
      [from, { x: 0, y: 1 }],
      // Just out of reach, drifting in or at rest.
      [
        { x: 500, y: 640 },
        { x: 0, y: 0.3 },
      ],
      [
        { x: 500, y: 640 },
        { x: 0, y: 0 },
      ],
    ];
    for (const [p, v] of none) {
      expect(throwTo(p, v, box), JSON.stringify([p, v])).toBeNull();
    }
    // The near miss, 20px closer.
    expect(throwTo({ x: 640, y: 300 }, { x: 0, y: 3 }, box)).not.toBeNull();
  });

  it("eases the same distance in two half frames as in one", () => {
    const once = ease(16, 50);
    const half = ease(8, 50);
    expect(1 - (1 - half) ** 2).toBeCloseTo(once);
    expect(ease(0, 50)).toBe(0);
  });
});

describe("shelfDrag", () => {
  it("is one drag per store", () => {
    expect(shelfDrag(shelfStore("k"))).toBe(drag);
    expect(shelfDrag(shelfStore("other"))).not.toBe(drag);
  });

  it("starts a mouse drag after 6px, from where the item is", () => {
    const listener = vi.fn();
    const off = drag.subscribe(listener);
    press();
    move(54, 50);
    expect(drag.getState()).toBeNull();
    move(57, 50);
    expect(drag.getState()).toMatchObject({ entry, phase: "drag", over: false, origin });
    expect(drag.pointer).toEqual({ x: 57, y: 50 });
    // Moving never notifies: the ghost reads the pointer per frame.
    listener.mockClear();
    move(90, 80);
    expect(drag.pointer).toEqual({ x: 90, y: 80 });
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it("keeps the item the moment it is dropped on the shelf, then lands and settles", () => {
    press();
    move(100, 100);
    move(500, 700 - REACH);
    expect(drag.getState()?.over).toBe(true);
    up(500, 700 - REACH);
    expect(shelfStore("k").getState().items).toEqual([entry]);
    expect(drag.getState()).toMatchObject({ phase: "land", over: false });
    drag.settle();
    expect(drag.getState()).toBeNull();
  });

  it("returns the item when it is dropped elsewhere, just out of reach", () => {
    press();
    move(500, 700 - REACH - 1);
    up(500, 700 - REACH - 1);
    expect(phase()).toBe("back");
    expect(shelfStore("k").getState().items).toEqual([]);
  });

  const kept = () =>
    shelfStore("k")
      .getState()
      .items.map((e) => e.id);

  it("keeps the item at the place the shelf made for it", () => {
    for (const id of ["x", "y"]) shelfStore("k").add({ id, title: id });
    drag.place = (p) => (p.x < 450 ? 0 : 1);
    press();
    move(100, 100);
    expect(drag.getState()?.at).toBeUndefined();
    move(410, 720);
    expect(drag.getState()?.at).toBe(0);
    // Only a change of place is news.
    const listener = vi.fn();
    const off = drag.subscribe(listener);
    move(420, 720);
    expect(listener).not.toHaveBeenCalled();
    move(500, 720);
    expect(drag.getState()?.at).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    up(500, 720);
    expect(kept()).toEqual(["x", "a", "y"]);
    expect(drag.getState()?.at).toBeUndefined();
  });

  it("closes the gap again when the pointer leaves the shelf", () => {
    drag.place = () => 0;
    press();
    move(500, 720);
    expect(drag.getState()?.at).toBe(0);
    move(100, 100);
    expect(drag.getState()?.at).toBeUndefined();
  });

  it("sees a shelf that arrives under a pointer holding still", () => {
    drag.place = () => 0;
    drag.target = () => ({ ...box, top: 900 });
    press();
    move(500, 720);
    expect(drag.getState()?.over).toBe(false);
    drag.target = () => box;
    drag.aim();
    expect(drag.getState()).toMatchObject({ over: true, at: 0 });
    // Asked every frame, so only a change may be news.
    const listener = vi.fn();
    const off = drag.subscribe(listener);
    drag.aim();
    expect(listener).not.toHaveBeenCalled();
    off();
    drag.cancel();
    drag.aim();
    expect(drag.getState()).toMatchObject({ phase: "back", over: false });
  });

  it("keeps an item released on a shelf that arrived since the last move", () => {
    drag.target = () => ({ ...box, top: 900 });
    press();
    move(500, 720);
    // Long enough that it can't pass for a throw.
    vi.advanceTimersByTime(200);
    drag.target = () => box;
    up(500, 720);
    expect(phase()).toBe("land");
    expect(kept()).toEqual(["a"]);
  });

  it("doesn't take holding an item beside the shelf for dropping it there", () => {
    press(500, 720, touch);
    vi.advanceTimersByTime(220);
    drag.aim();
    expect(drag.getState()).toMatchObject({ phase: "drag", over: false });
    up(500, 720, touch);
    expect(phase()).toBe("back");
    expect(kept()).toEqual([]);
  });

  /** Moves down from 250 to 400 at `speed` px per ms, a step every 16ms. */
  const flick = (speed: number, more?: PointerEventInit) => {
    for (let y = 250; y <= 400; y += speed * 16) {
      vi.advanceTimersByTime(16);
      move(500, y, more);
    }
  };

  it("keeps an item thrown at the shelf, at the place it was heading for", () => {
    shelfStore("k").add({ id: "x", title: "X" });
    drag.place = () => 0;
    press();
    flick(2);
    expect(drag.getState()?.over).toBe(false);
    up(500, 400);
    expect(phase()).toBe("land");
    expect(kept()).toEqual(["a", "x"]);
  });

  it("throws with a finger too, once the hold has picked it up", () => {
    press(500, 250, touch);
    vi.advanceTimersByTime(220);
    flick(2, touch);
    up(500, 400, touch);
    expect(phase()).toBe("land");
  });

  it("returns an item let go of slowly, or after the hand has stopped", () => {
    press();
    flick(0.4);
    up(500, 400);
    expect(phase()).toBe("back");
    drag.settle();
    press();
    flick(2);
    // Only the last 80ms count: a fast drag that ends in a pause is not a throw.
    vi.advanceTimersByTime(100);
    up(500, 400);
    expect(phase()).toBe("back");
    expect(kept()).toEqual([]);
  });

  it("goes by when the pointer moved, not by when a busy page got to it", () => {
    const at = (e: Event, timeStamp: number) =>
      Object.defineProperty(e, "timeStamp", { value: timeStamp });
    press();
    const t = performance.now();
    for (let i = 0; i <= 5; i++) {
      // Handled 90ms apart, though only 10ms went by between them.
      vi.advanceTimersByTime(90);
      window.dispatchEvent(at(pointer("pointermove", 500, 300 + i * 20), t + i * 10));
    }
    vi.advanceTimersByTime(90);
    window.dispatchEvent(at(pointer("pointerup", 500, 400), t + 55));
    expect(phase()).toBe("land");
  });

  it("never throws when the pointer is cancelled", () => {
    press();
    flick(2);
    window.dispatchEvent(pointer("pointercancel", 500, 400));
    expect(phase()).toBe("back");
    expect(kept()).toEqual([]);
  });

  it("returns an item that is already kept, and says so", () => {
    shelfStore("k").add(entry);
    press();
    move(500, 720);
    up(500, 720);
    expect(phase()).toBe("back");
    expect(shelfStore("k").getState().notice?.kind).toBe("already");
  });

  it("lets go of the shelf when the pointer leaves it again", () => {
    press();
    move(500, 720);
    move(100, 100);
    expect(drag.getState()?.over).toBe(false);
  });

  it("cancels on Escape, keeping the key from anything else", () => {
    const outside = vi.fn();
    document.addEventListener("keydown", outside);
    press();
    move(500, 720);
    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.body.dispatchEvent(esc);
    expect(phase()).toBe("back");
    expect(esc.defaultPrevented).toBe(true);
    expect(outside).not.toHaveBeenCalled();
    expect(shelfStore("k").getState().items).toEqual([]);
    document.removeEventListener("keydown", outside);
  });

  it("leaves other keys, and Escape before the drag has started, alone", () => {
    press();
    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    window.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(false);
    move(100, 100);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(phase()).toBe("drag");
  });

  it("cancels on pointercancel, window blur and cancel()", () => {
    const enders = [
      () => window.dispatchEvent(pointer("pointercancel", 0, 0)),
      () => window.dispatchEvent(new Event("blur")),
      () => drag.cancel(),
    ];
    for (const end of enders) {
      press();
      move(500, 720);
      end();
      expect(phase()).toBe("back");
      drag.settle();
    }
    expect(shelfStore("k").getState().items).toEqual([]);
  });

  it("isn't cancelled when some field on the page loses focus", () => {
    // The mousedown after the press moves focus off whatever had it.
    const input = document.body.appendChild(document.createElement("input"));
    press();
    input.dispatchEvent(new FocusEvent("blur"));
    move(100, 100);
    expect(phase()).toBe("drag");
    input.dispatchEvent(new FocusEvent("blur"));
    expect(phase()).toBe("drag");
  });

  it("ignores other pointers", () => {
    press();
    move(100, 100, { pointerId: 2 });
    expect(drag.getState()).toBeNull();
    move(100, 100);
    up(500, 720, { pointerId: 2 });
    window.dispatchEvent(pointer("pointercancel", 0, 0, { pointerId: 2 }));
    expect(phase()).toBe("drag");
    press(50, 50, { pointerId: 2, isPrimary: false });
    expect(phase()).toBe("drag");
  });

  it("never starts from a control, a no-drag area, another button or without a shelf", () => {
    const tries = [
      () => press(50, 50, {}, el.querySelector("button") as Element),
      () => press(50, 50, {}, el.querySelector("p") as Element),
      () => press(50, 50, { button: 2 }),
      () => press(50, 50, { isPrimary: false }),
      () => {
        drag.target = null;
        press();
      },
    ];
    for (const attempt of tries) {
      attempt();
      move(200, 200);
      expect(drag.getState()).toBeNull();
      up(200, 200);
    }
  });

  it("starts from a link, since most cards are one", () => {
    press(50, 50, {}, el.querySelector("a") as Element);
    move(100, 100);
    expect(phase()).toBe("drag");
  });

  it("isn't stopped by a control that wraps the whole item", () => {
    const wrap = document.body.appendChild(document.createElement("button"));
    wrap.append(el);
    press();
    move(100, 100);
    expect(phase()).toBe("drag");
  });

  it("starts a touch drag after a 220ms hold", () => {
    press(50, 50, touch);
    vi.advanceTimersByTime(219);
    expect(drag.getState()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(phase()).toBe("drag");
    expect(drag.pointer).toEqual({ x: 50, y: 50 });
  });

  it("takes an early move of a finger for a scroll", () => {
    press(50, 50, touch);
    move(50, 59, touch);
    vi.advanceTimersByTime(500);
    expect(drag.getState()).toBeNull();
    // A small wobble is still a hold.
    press(50, 50, touch);
    move(50, 56, touch);
    vi.advanceTimersByTime(220);
    expect(phase()).toBe("drag");
  });

  it("starts nothing after a tap", () => {
    press(50, 50, touch);
    up(50, 50, touch);
    vi.advanceTimersByTime(500);
    expect(drag.getState()).toBeNull();
  });

  it("swallows the click that ends a drag, but not a plain or a later one", () => {
    const clicked = vi.fn((e: Event) => e.preventDefault());
    const link = el.querySelector("a") as HTMLElement;
    link.addEventListener("click", clicked);
    press();
    up(50, 50);
    click(link);
    expect(clicked).toHaveBeenCalledTimes(1);
    press();
    move(100, 100);
    up(100, 100);
    click(link);
    expect(clicked).toHaveBeenCalledTimes(1);
    // A real click starts with a press, which ends the wait at once.
    document.body.dispatchEvent(pointer("pointerdown", 0, 0));
    click(link);
    expect(clicked).toHaveBeenCalledTimes(2);
    drag.settle();
    press();
    move(100, 100);
    up(100, 100);
    vi.advanceTimersByTime(400);
    click(link);
    expect(clicked).toHaveBeenCalledTimes(3);
  });

  it("swallows the click of a release long after Escape, but not that of the next press", () => {
    const clicked = vi.fn((e: Event) => e.preventDefault());
    const link = el.querySelector("a") as HTMLElement;
    link.addEventListener("click", clicked);
    const pressEscape = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    press();
    move(100, 100);
    pressEscape();
    vi.advanceTimersByTime(2000);
    up(100, 100);
    click(link);
    expect(clicked).not.toHaveBeenCalled();
    drag.settle();
    // Released outside the window: no pointerup ever comes, so the next press ends the wait.
    press();
    move(100, 100);
    pressEscape();
    document.body.dispatchEvent(pointer("pointerdown", 0, 0));
    click(link);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("never swallows a click from the keyboard", () => {
    const clicked = vi.fn((e: Event) => e.preventDefault());
    const link = el.querySelector("a") as HTMLElement;
    link.addEventListener("click", clicked);
    press();
    move(100, 100);
    window.dispatchEvent(new Event("blur"));
    // Released in another window, so the wait is still on when the visitor presses Enter.
    click(link, 0);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("goes back to where the item is by then, or was if it has gone", () => {
    press();
    move(100, 100);
    const scrolled = { ...origin, top: -80 };
    el.getBoundingClientRect = () => scrolled as DOMRect;
    up(100, 100);
    expect(drag.getState()?.origin).toEqual(scrolled);
    press();
    move(100, 100);
    el.remove();
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 }) as DOMRect;
    up(100, 100);
    expect(drag.getState()?.origin).toEqual(scrolled);
  });

  it("holds off text selection while pressed, and the long-press menu while dragging", () => {
    const fire = (type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      document.body.dispatchEvent(e);
      return e.defaultPrevented;
    };
    press();
    expect(fire("selectstart")).toBe(true);
    expect(fire("contextmenu")).toBe(false);
    move(100, 100);
    expect(fire("contextmenu")).toBe(true);
    up(100, 100);
    expect(fire("selectstart")).toBe(false);
    expect(fire("contextmenu")).toBe(false);
  });

  it("ends without a flight when the shelf has gone in the meantime", () => {
    press();
    move(100, 100);
    drag.target = null;
    up(100, 100);
    // Nothing would draw the flight, so nothing would ever settle it.
    expect(drag.getState()).toBeNull();
  });

  it("picks up again before the last flight has settled", () => {
    press();
    move(100, 100);
    up(100, 100);
    const first = drag.getState();
    expect(first?.phase).toBe("back");
    press();
    move(100, 100);
    expect(phase()).toBe("drag");
    expect(drag.getState()?.n).not.toBe(first?.n);
    // The old flight ending late can't end this drag.
    drag.settle();
    expect(phase()).toBe("drag");
  });

  it("flies a kept item from where it is, but never over a drag or without a shelf", () => {
    drag.fly(entry, origin);
    expect(drag.getState()).toMatchObject({ entry, phase: "land", origin });
    const first = drag.getState()?.n;
    drag.fly({ id: "b", title: "Birch" }, origin);
    expect(drag.getState()?.n).not.toBe(first);
    press();
    move(100, 100);
    drag.fly(entry, origin);
    expect(phase()).toBe("drag");
    drag.cancel();
    drag.settle();
    drag.target = null;
    drag.fly(entry, origin);
    expect(drag.getState()).toBeNull();
  });
});
