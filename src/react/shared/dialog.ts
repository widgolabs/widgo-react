import { useEffect, useLayoutEffect } from "react";

// Layout timing so a "was focus inside?" check runs before the browser blurs a now-inert dialog.
export const useIsoLayoutEffect: typeof useEffect =
  typeof document === "undefined" ? useEffect : useLayoutEffect;

/** Esc that isn't confirming an IME composition. */
export const isEscape = (e: { key: string; nativeEvent: { isComposing: boolean } }): boolean =>
  e.key === "Escape" && !e.nativeEvent.isComposing;

export const matches = (query: string): boolean =>
  typeof matchMedia === "function" && matchMedia(query).matches;

// jsdom has no dialog methods; fall back to the attribute so host test suites don't throw.
export function showDialog(dialog: HTMLDialogElement, modal: boolean): void {
  const method = modal ? dialog.showModal : dialog.show;
  if (typeof method === "function") method.call(dialog);
  else dialog.setAttribute("open", "");
}

export function closeDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
}

/** Runs `fn` on the next frame, so CSS sees the state before it and transitions; returns a cancel. */
export const nextFrame = (fn: () => void): (() => void) => {
  const frame = requestAnimationFrame(fn);
  return () => cancelAnimationFrame(frame);
};

// Fallback for a missed `transitionend`, comfortably past every closing transition.
const FALLBACK_MS = 400;

/**
 * Calls `done` once the element's own closing transition ends, after a fallback if it never
 * does, or at once when no computed `transition-duration` is above zero. Returns a cancel, for
 * a reopen mid-close.
 */
export function afterTransition(el: HTMLElement, done: () => void): () => void {
  const finish = () => {
    stop();
    done();
  };
  const onEnd = (e: Event) => {
    if (e.target === el) finish();
  };
  const timer = setTimeout(finish, FALLBACK_MS);
  el.addEventListener("transitionend", onEnd);
  const stop = () => {
    clearTimeout(timer);
    el.removeEventListener("transitionend", onEnd);
  };
  if (
    getComputedStyle(el)
      .transitionDuration.split(",")
      .every((d) => !(Number.parseFloat(d) > 0))
  )
    finish();
  return stop;
}
