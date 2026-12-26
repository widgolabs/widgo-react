import { useEffect, useId, useRef, useState } from "react";
import type { ImpactGroup } from "../core/impact";
import { ActionButton } from "../react/shared/button";
import { useStore } from "../react/shared/use-store";
import type { View } from "./groups";
import { plural } from "./labels";

const HOLD_MS = 1000;

/** Where to go for what is missing. */
const MISSING: { [waiting: string]: string } = {
  unknown: "[data-widgo-im-retry]",
  blocked: "[data-widgo-im-reason] a",
  choices: "[data-open] :is(input, select)",
  phrase: "[data-widgo-im-type] input",
};

type TypeFieldProps = { view: View; id: string; phrase: string; onConfirm: () => void };

/** The name, to be typed. The store decides whether it is right. */
export function TypeField({ view, id, phrase, onConfirm }: TypeFieldProps): React.JSX.Element {
  const { store, live, labels } = view;
  const typed = useStore(live, (s) => s.typed);
  const busy = useStore(live, (s) => s.waiting === "busy");
  const [before, after] = labels.type.split("{name}");
  return (
    <div data-widgo-im-type="">
      <label id={id} htmlFor={`${id}-field`}>
        {before}
        <bdi>{phrase}</bdi>
        {after}
      </label>
      <input
        id={`${id}-field`}
        value={typed}
        // Not disabled, as that would throw the focus out of the dialog.
        readOnly={busy}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(e) => store.type(e.target.value)}
        onKeyDown={(e) => {
          // Safari ends a composition before its Enter, which only the code 229 gives away.
          const composing = e.nativeEvent.isComposing || e.keyCode === 229;
          if (e.key === "Enter" && !composing && !e.repeat) onConfirm();
        }}
      />
    </div>
  );
}

type FooterProps = {
  view: View;
  hold: boolean;
  /** The label of the name field, which says what is missing. */
  typeId: string;
  onConfirm: () => void;
  onCancel?: () => void;
};

export function Footer({
  view,
  hold,
  typeId,
  onConfirm,
  onCancel,
}: FooterProps): React.JSX.Element {
  const { live, labels, locale } = view;
  const id = useId();
  const groups = useStore(live, (s) => s.groups);
  const waiting = useStore(live, (s) => s.waiting);
  const left = useStore(live, (s) => s.left);
  const footer = useRef<HTMLDivElement>(null);
  // Counts the presses on a button that can't go on yet, to read the reason out again.
  const [asked, setAsked] = useState(0);
  // Both hold for the groups they were begun with, so a press never answers for other ones.
  const [holding, setHolding] = useState<readonly ImpactGroup[]>();
  const [armed, setArmed] = useState<readonly ImpactGroup[]>();
  const held = holding === groups && !waiting;
  const again = armed === groups && !waiting;
  /** The click at the end of a hold is no answer of its own. */
  const spent = useRef(false);
  const latest = useRef(onConfirm);
  latest.current = onConfirm;

  const release = () => setHolding(undefined);
  useEffect(() => {
    if (!held) return;
    const stop = () => setHolding(undefined);
    const timer = setTimeout(() => {
      spent.current = true;
      stop();
      setArmed(undefined);
      latest.current();
    }, HOLD_MS);
    // A window that loses focus never hears of the release.
    window.addEventListener("blur", stop);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blur", stop);
    };
  }, [held]);

  const busy = waiting === "busy";
  const hint =
    waiting === "loading"
      ? labels.loading
      : waiting === "blocked"
        ? labels.blocked
        : waiting === "choices"
          ? plural(labels.left, left, locale)
          : again
            ? labels.again
            : "";

  return (
    <div ref={footer} data-widgo-im-footer="">
      <p role="status" id={id} data-widgo-im-hint="">
        {/* The button says it to those who see it. */}
        <span key={asked} data-widgo-sr={again ? "" : undefined}>
          {hint}
        </span>
      </p>
      <div data-widgo-im-buttons="">
        {onCancel && (
          <ActionButton
            data-widgo-im-cancel=""
            aria-disabled={busy || undefined}
            onAction={onCancel}
          >
            {labels.cancel}
          </ActionButton>
        )}
        <button
          type="button"
          data-widgo-im-confirm=""
          data-holding={held ? "" : undefined}
          aria-disabled={!!waiting || undefined}
          aria-describedby={waiting === "phrase" ? typeId : hint ? id : undefined}
          onPointerDown={(e) => {
            spent.current = false;
            if (!hold || waiting || e.button || !e.isPrimary) return;
            // A touch keeps its button otherwise, and would never slide off it.
            const { currentTarget: button, pointerId } = e;
            if (button.hasPointerCapture?.(pointerId)) button.releasePointerCapture(pointerId);
            setHolding(groups);
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={release}
          onBlur={() => {
            release();
            setArmed(undefined);
          }}
          // A long press opens it on some phones.
          onContextMenu={(e) => hold && e.preventDefault()}
          onClick={(e) => {
            // The second half of a double click answers nothing that was asked after the first.
            if (e.detail > 1 || (e.detail && spent.current) || busy) return;
            if (waiting) {
              setAsked(asked + 1);
              footer.current?.parentElement
                ?.querySelector<HTMLElement>(MISSING[waiting] ?? "[data-none]")
                ?.focus();
            } else if (hold && !again) setArmed(groups);
            else {
              setArmed(undefined);
              onConfirm();
            }
          }}
        >
          {hold && <span data-widgo-im-fill="" />}
          <span>{labels[busy ? "busy" : again ? "again" : hold ? "hold" : "confirm"]}</span>
        </button>
      </div>
    </div>
  );
}
