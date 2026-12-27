import type { ShelfEntry, ShelfStore } from "./shelf";

export type Point = { x: number; y: number };
export type Rect = { left: number; top: number; width: number; height: number };

/**
 * `drag` follows the pointer, `land` flies into the shelf, `back` returns to the item. The shelf
 * has already changed when `land` starts: the flight is only the picture of it.
 */
export type ShelfDragState = {
  /** Counts pick-ups and flights, so a new one never reuses the picture of the last. */
  readonly n: number;
  readonly entry: ShelfEntry;
  readonly phase: "drag" | "land" | "back";
  readonly over: boolean;
  /** The place the shelf makes for it, while it is held over a shelf that makes one. */
  readonly at?: number;
  /** Where the item was on the page. */
  readonly origin: Rect;
} | null;

export interface ShelfDrag {
  getState(): ShelfDragState;
  subscribe(listener: () => void): () => void;
  /** Where the pointer is; read per frame, so moving never re-renders anything. */
  readonly pointer: Point;
  /** The shelf's drop area, while one is on the page. */
  target: (() => Rect | null) | null;
  /** Which place on the shelf a point is at, for a shelf that keeps things in a row. */
  place: ((p: Point) => number | undefined) | null;
  /** Watches a press on an item, and starts dragging it once it is clearly a drag. */
  press(e: PointerEvent, el: HTMLElement, entry: ShelfEntry): void;
  /** Looks again what the pointer is over: the shelf moves too, and may arrive under it. */
  aim(): void;
  /** Flies an item that was kept without a drag. */
  fly(entry: ShelfEntry, origin: Rect): void;
  cancel(): void;
  /** The flight is over. */
  settle(): void;
}

const MOUSE_SLOP = 6;
const TOUCH_SLOP = 8;
const HOLD_MS = 220;
const CLICK_MS = 400;
/** How far outside the shelf a drop still counts. */
export const REACH = 48;
const MAX_TILT = 8;
const NEAR = 180;
/** Only the last moment of a drag says whether it was thrown. */
const RECENT_MS = 80;
/** Px per ms. Slower than this is letting go, wherever it was heading. */
const MIN_THROW = 0.6;
/** How long a thrown item would fly on. */
const FLIGHT_MS = 250;

// Controls keep their own press; a link is draggable, since most cards are one.
const OWN_PRESS =
  "input,textarea,select,button,[contenteditable]:not([contenteditable=false]),[data-widgo-no-drag]";

/** Distance from a point to a box; 0 inside it. */
export function distance(p: Point, r: Rect): number {
  const dx = Math.max(r.left - p.x, 0, p.x - r.left - r.width);
  const dy = Math.max(r.top - p.y, 0, p.y - r.top - r.height);
  return Math.hypot(dx, dy);
}

/** Leans with horizontal speed (px per ms), up to 8 degrees. */
export const tilt = (speed: number): number => MAX_TILT * Math.max(-1, Math.min(1, speed));

/** Full size far from the shelf, just over half on it. */
export const shrink = (away: number): number => 0.55 + 0.45 * Math.min(1, away / NEAR);

/**
 * Where something let go of at `p` with speed `v` (px per ms) comes within reach of the box, or
 * null when it is too slow, falls short or passes by.
 */
export function throwTo(p: Point, v: Point, box: Rect): Point | null {
  if (Math.hypot(v.x, v.y) < MIN_THROW) return null;
  for (let t = 0; t <= FLIGHT_MS; t += 10) {
    const at = { x: p.x + v.x * t, y: p.y + v.y * t };
    if (distance(at, box) <= REACH) return at;
  }
  return null;
}

/** How much of the way to go this frame: the same feel at 60 and 120 Hz. */
export const ease = (dt: number, tau: number): number => 1 - Math.exp(-dt / tau);

/** Listens on the window, ahead of the page's own handlers; returns the end of it. */
export function listen(on: { [type: string]: (e: never) => void }): () => void {
  const all = Object.entries(on) as [string, EventListener][];
  for (const [type, fn] of all) window.addEventListener(type, fn, true);
  return () => {
    for (const [type, fn] of all) window.removeEventListener(type, fn, true);
  };
}

export const pointOf = (e: { clientX: number; clientY: number }): Point => ({
  x: e.clientX,
  y: e.clientY,
});

export const rectOf = (el: Element): Rect => el.getBoundingClientRect();

export const centre = (r: Rect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/**
 * The release that ends a drag is followed by a click, which would open the card's link. After
 * Escape that release is still to come. A real click starts with a press, which ends the wait, so
 * waiting long enough for a slow phone costs nothing.
 */
function swallowClick(released: boolean): void {
  const click = (c: UIEvent) => {
    // 0 is a key press on a control, which no press of the pointer would have announced.
    if (!c.detail) return;
    c.preventDefault();
    c.stopPropagation();
  };
  const pointerup = () => setTimeout(done, CLICK_MS);
  const done = listen({ click, pointerup, pointerdown: () => done() });
  if (released) pointerup();
}

function create(store: ShelfStore): ShelfDrag {
  const listeners = new Set<() => void>();
  let state: ShelfDragState = null;
  let release: (() => void) | null = null;
  let n = 0;
  // Only holding an item that is beside the shelf already doesn't put it there.
  let moved = false;
  const set = (next: ShelfDragState) => {
    state = next;
    for (const l of [...listeners]) l();
  };

  const show = (phase: "drag" | "land" | "back", entry: ShelfEntry, origin: Rect) =>
    set({ n, entry, phase, over: false, origin });

  const drag: ShelfDrag = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    pointer: { x: 0, y: 0 },
    target: null,
    place: null,

    press(e, el, entry) {
      const touch = e.pointerType === "touch";
      const from = e.target as Element;
      const own = from.closest(OWN_PRESS);
      if (!drag.target || release || !e.isPrimary || e.button > 0) return;
      if (own && el.contains(own)) return;
      const { pointerId } = e;
      const live = () => state?.phase === "drag";
      let trail: (Point & { t: number })[] = [];
      // By the events' own time: a busy page gets to them late, and all at once.
      const recent = (now: number) => trail.filter((s) => now - s.t <= RECENT_MS);
      const speed = (now: number): Point => {
        const [from] = recent(now);
        if (!from) return { x: 0, y: 0 };
        // One sample from just before the release would divide by next to nothing.
        const dt = Math.max(now - from.t, 16);
        return { x: (drag.pointer.x - from.x) / dt, y: (drag.pointer.y - from.y) / dt };
      };
      Object.assign(drag.pointer, pointOf(e));

      const begin = () => {
        // Capture keeps the moves coming over iframes, and the item's cursor everywhere.
        try {
          el.setPointerCapture(pointerId);
        } catch {
          // The pointer is already gone; its end event is on the way.
        }
        n += 1;
        moved = false;
        show("drag", entry, rectOf(el));
      };
      const hold = touch ? setTimeout(begin, HOLD_MS) : undefined;

      /** `released` is when the pointer was let go of, unless it still is to be. */
      const end = (drop: boolean, released = -1) => {
        stop();
        drag.aim();
        if (state?.phase !== "drag") return;
        swallowClick(released >= 0);
        const box = drag.target?.();
        const hit = drop && !state.over && box ? throwTo(drag.pointer, speed(released), box) : null;
        const at = hit ? drag.place?.(hit) : state.at;
        const landed = drop && (state.over || hit) && store.add(entry, at) === "added";
        // Without a shelf nothing draws the flight, so nothing would ever settle it.
        if (!drag.target) return set(null);
        // The page may have scrolled under the drag, or dropped the item.
        show(landed ? "land" : "back", entry, el.isConnected ? rectOf(el) : state.origin);
      };
      const onMove = (m: PointerEvent) => {
        if (m.pointerId !== pointerId) return;
        const p = pointOf(m);
        if (!live()) {
          // The pointer is still where it was pressed.
          const far = Math.hypot(p.x - drag.pointer.x, p.y - drag.pointer.y);
          // An early move of a finger is a scroll.
          if (touch && far > TOUCH_SLOP) stop();
          if (touch || far < MOUSE_SLOP) return;
          begin();
        }
        Object.assign(drag.pointer, p);
        trail = [...recent(m.timeStamp), { ...p, t: m.timeStamp }];
        moved = true;
        drag.aim();
      };
      const onEnd = (u: PointerEvent) => {
        if (u.pointerId === pointerId) end(u.type === "pointerup", u.timeStamp);
      };
      // The listeners capture, so a field losing focus passes by here too.
      const onBlur = (b: Event) => {
        if (!(b.target instanceof Node)) end(false);
      };
      const onKey = (k: KeyboardEvent) => {
        if (k.key !== "Escape" || !live()) return;
        k.preventDefault();
        k.stopPropagation();
        end(false);
      };
      // Otherwise a mouse drag selects the card's text, and a held finger opens a menu.
      const onSelect = (s: Event) => s.preventDefault();
      const onMenu = (m: Event) => {
        if (live()) m.preventDefault();
      };
      const unlisten = listen({
        pointermove: onMove,
        pointerup: onEnd,
        pointercancel: onEnd,
        blur: onBlur,
        keydown: onKey,
        selectstart: onSelect,
        contextmenu: onMenu,
      });
      const stop = () => {
        clearTimeout(hold);
        release = null;
        unlisten();
      };
      release = () => end(false);
    },
    aim() {
      if (!moved || state?.phase !== "drag") return;
      const box = drag.target?.();
      const over = !!box && distance(drag.pointer, box) <= REACH;
      const at = over ? drag.place?.(drag.pointer) : undefined;
      if (over !== state.over || at !== state.at) set({ ...state, over, at });
    },
    fly(entry, origin) {
      if (!drag.target || state?.phase === "drag") return;
      n += 1;
      show("land", entry, origin);
    },
    cancel: () => release?.(),
    settle() {
      if (state && state.phase !== "drag") set(null);
    },
  };
  return drag;
}

const drags = new WeakMap<ShelfStore, ShelfDrag>();

/** The one drag a shelf can have, shared by its items and the shelf itself. */
export function shelfDrag(store: ShelfStore): ShelfDrag {
  const drag = drags.get(store) ?? create(store);
  drags.set(store, drag);
  return drag;
}
