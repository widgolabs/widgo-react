import { useRef, useState } from "react";
import {
  centre,
  distance,
  ease,
  rectOf,
  type ShelfDrag,
  type ShelfDragState,
  shrink,
  tilt,
} from "../core/shelf-drag";
import { afterTransition, nextFrame, useIsoLayoutEffect } from "../react/shared/dialog";
import { Picture, reduced } from "./thumbs";

/** The picture's side, as in the stylesheet. */
const SIZE = 132;
const PILE_LEAN = 10;
/** From how far away the pile starts to grow towards the item. */
const PILE_NEAR = 360;

export type Landing = {
  /** The centre. */
  x: number;
  y: number;
  /** The shorter side. */
  size: number;
  /** In degrees. */
  lean: number;
  /** Not a thumbnail but the pill or tab, which the ghost disappears into. */
  into?: boolean;
};

const pose = (x: number, y: number, angle: number, scale: number) =>
  `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})`;

/**
 * The picture of an item on the move. The shelf has already changed when it lands, so nothing
 * depends on it finishing.
 */
export function Ghost({
  drag,
  state,
  land,
}: {
  drag: ShelfDrag;
  state: NonNullable<ShelfDragState>;
  /** Where the kept item is on the shelf, measured as the flight starts. */
  land: () => Landing;
}): React.JSX.Element {
  const node = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const latest = useRef(land);
  latest.current = land;
  const { phase, origin } = state;
  const { x, y } = centre(origin);
  // Rendered in place, and never rewritten: the shelf measures itself before the effect below runs,
  // and that is where a flight would start from.
  const [style] = useState({ transform: pose(x, y, 0, 1) });

  useIsoLayoutEffect(() => {
    const el = node.current as HTMLDivElement;
    const label = el.lastChild as HTMLElement;
    const still = reduced();
    const draw = (...at: Parameters<typeof pose>) => {
      el.style.transform = pose(...at);
    };

    if (phase === "drag") {
      dragged.current = true;
      const { pointer } = drag;
      const root = el.parentElement as HTMLElement;
      const lean = root.querySelector<HTMLElement>("[data-widgo-sh-pile]");
      const words = root.querySelectorAll<HTMLElement>("[data-widgo-sh-drop]>*+*");
      // From the item to the pointer: the picture is caught up with, not snapped to it.
      let dx = x - pointer.x;
      let dy = y - pointer.y;
      let lastX = pointer.x;
      let last = 0;
      let speed = 0;
      let scale = 1;
      let frame = 0;
      const step = (now: number) => {
        frame = requestAnimationFrame(step);
        // A long gap is a stalled page, not a slow hand.
        const dt = last ? Math.min(now - last, 48) : 16;
        last = now;
        drag.aim();
        // What the drop area says is gone before the picture covers it.
        for (const el of words) {
          const clear = (distance(pointer, rectOf(el)) - (SIZE / 2) * scale) / 24;
          el.style.opacity = `${Math.max(0, Math.min(1, clear))}`;
        }
        if (still) return draw(pointer.x, pointer.y, 0, 1);
        const box = drag.target?.();
        const away = box ? distance(pointer, box) : 1000;
        const left = 1 - ease(dt, 55);
        dx *= left;
        dy *= left;
        speed += ((pointer.x - lastX) / (dt || 1) - speed) * ease(dt, 70);
        lastX = pointer.x;
        scale += (shrink(away) - scale) * ease(dt, 80);
        draw(pointer.x + dx, pointer.y + dy, tilt(speed), scale);
        // At full size by the item, gone before the picture reaches the shelf.
        label.style.opacity = `${(scale - 0.68) * 4}`;
        if (lean && box) {
          const middle = centre(box);
          const px = pointer.x - middle.x;
          const py = pointer.y - middle.y;
          const far = Math.max(1, Math.hypot(px, py)) / PILE_LEAN;
          const near = 1 - Math.min(1, away / PILE_NEAR);
          lean.style.translate = `${px / far}px ${py / far}px`;
          lean.style.scale = `${1 + near / 4}`;
          // The stylesheet fans the pile out by it.
          lean.style.setProperty("--near", `${near}`);
        }
      };
      frame = requestAnimationFrame(step);
      return () => {
        cancelAnimationFrame(frame);
        lean?.removeAttribute("style");
      };
    }

    // Kept with the button and no motion wanted: the thumbnail's own fade is enough.
    if (still && !dragged.current) return nextFrame(drag.settle);
    let stop = () => {};
    // A frame later, when the shelf has made room and the picture has been painted where it is.
    const cancel = nextFrame(() => {
      const to = phase === "land" ? latest.current() : null;
      label.style.opacity = phase === "land" ? "0" : "1";
      if (still || !to || to.into) el.style.opacity = "0";
      if (!still) draw(to?.x ?? x, to?.y ?? y, to?.lean ?? 0, to ? to.size / SIZE : 1);
      stop = afterTransition(el, drag.settle);
    });
    return () => {
      cancel();
      stop();
    };
  }, [phase, drag, x, y]);

  return (
    <div ref={node} style={style} data-widgo-sh-ghost="" data-phase={phase} aria-hidden="true">
      <Picture entry={state.entry} />
      <span data-widgo-sh-ghost-title="">{state.entry.title}</span>
    </div>
  );
}
