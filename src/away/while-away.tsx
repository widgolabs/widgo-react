import { useEffect, useId, useRef, useState } from "react";
import { XIcon } from "../react/icons";
import {
  afterTransition,
  isEscape,
  matches,
  nextFrame,
  useIsoLayoutEffect,
} from "../react/shared/dialog";
import { duration, fill, plural } from "./format";
import { defaultWhileAwayLabels } from "./labels";
import { byGroup, Items } from "./list";
import type { UseWhileAwayResult, WhileAwayLabels, WhileAwayProps } from "./types";
import { useWhileAway } from "./use-while-away";

// A status added to the page with its text already in it often isn't read out.
const ANNOUNCE_MS = 200;

/** A short catch-up of what happened since the visitor was last here; nothing otherwise. */
export function WhileAway(props: WhileAwayProps): React.JSX.Element | null {
  const { groups, locale, placement = "inline", surface = "solid", unstyled = false } = props;
  const labels = { ...defaultWhileAwayLabels, ...props.labels };
  const report = useWhileAway(props.items, props);
  const open = report.items.length > 0;
  // What is on its way out keeps its last words.
  const last = useRef(report);
  if (open) last.current = report;

  // `parked`: only the empty root is left, holding the visitor's place in the tab order.
  const [phase, setPhase] = useState<"gone" | "open" | "parked">("gone");
  const rootRef = useRef<HTMLDivElement>(null);
  const foldRef = useRef<HTMLDivElement>(null);
  useIsoLayoutEffect(() => {
    const root = rootRef.current;
    const fold = foldRef.current;
    if (!root || !fold) return;
    // While folded, a flex column's gap would still show; the stylesheet takes it up.
    const parent = getComputedStyle(root.parentElement as Element);
    if (/flex/.test(parent.display) && /^column/.test(parent.flexDirection)) {
      root.style.setProperty("--widgo-aw-gap", parent.rowGap);
    }
    fold.inert = !open;
    // A frame later, so CSS sees the folded state first and transitions from it.
    if (open) return nextFrame(() => setPhase("open"));
    // Focus would fall to <body> with the card, and Tab would start over from the top.
    if (root.contains(document.activeElement)) root.focus({ preventScroll: true });
    return afterTransition(fold, () => {
      if (document.activeElement !== root) return setPhase("gone");
      setPhase("parked");
      const leave = () => setPhase((p) => (p === "parked" ? "gone" : p));
      root.addEventListener("blur", leave, { once: true });
    });
  }, [open]);

  const words = byGroup(report.items).map(([key, { length }]) => {
    const group = groups?.[key];
    return [key, length, plural(group?.count ?? group?.label ?? key, length, locale)] as const;
  });
  const [announced, setAnnounced] = useState("");
  const said = useRef("");
  said.current = `${labels.title}. ${new Intl.ListFormat(locale, { type: "unit" }).format(
    words.map(([, n, word]) => `${n} ${word}`),
  )}`;
  useEffect(() => {
    if (!open) return setAnnounced("");
    const timer = setTimeout(() => setAnnounced(said.current), ANNOUNCE_MS);
    return () => clearTimeout(timer);
  }, [open]);

  if (!open && phase === "gone") return null;
  return (
    <div
      ref={rootRef}
      className={props.className}
      tabIndex={open ? undefined : -1}
      data-widgo-aw=""
      data-styled={unstyled ? "false" : "true"}
      data-placement={placement}
      data-position={props.position ?? "end"}
      data-summary={props.summary ?? "counts"}
      data-list={props.list ?? "grouped"}
      data-surface={surface}
      data-theme={props.theme}
      data-state={phase === "parked" ? phase : open && phase === "open" ? phase : "closed"}
    >
      {(open || phase !== "parked") && (
        <div ref={foldRef} data-widgo-aw-fold="">
          <Card {...props} report={last.current} words={words} labels={labels} />
        </div>
      )}
      <div data-widgo-sr="" aria-live="polite">
        {announced}
      </div>
    </div>
  );
}

type CardProps = Omit<WhileAwayProps, "labels"> & {
  report: UseWhileAwayResult;
  /** Each group's key, number of items and counted word. */
  words: (readonly [string, number, string])[];
  labels: WhileAwayLabels;
};

function Card(props: CardProps): React.JSX.Element {
  const { report, words, labels, locale, summary, text, list = "grouped", placement } = props;
  const { items } = report;
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const cap = list === "single" ? 1 : Math.max(1, props.max ?? 5);
  const rest = items.length - cap;
  const number = new Intl.NumberFormat(locale);

  const listRef = useRef<HTMLDivElement>(null);
  const glide = useRef<{ from?: number; run?: Animation }>({});
  useIsoLayoutEffect(() => {
    const el = listRef.current as HTMLDivElement;
    const { from, run } = glide.current;
    if (from === undefined) return;
    // Not `cancel`, whose rejected promise fails host test suites in happy-dom.
    run?.finish();
    glide.current = {
      run: matches("(prefers-reduced-motion: reduce)")
        ? undefined
        : el.animate?.(
            { height: [`${from}px`, `${el.offsetHeight}px`], overflow: ["hidden", "hidden"] },
            { duration: 240, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
          ),
    };
  }, [expanded]);

  const dismiss = () => {
    report.dismiss();
    props.onDismiss?.();
  };
  return (
    <section
      aria-labelledby={id}
      data-widgo-aw-card=""
      onKeyDown={(e) => {
        // Inline, Esc belongs to the page.
        if (placement !== "corner" || !isEscape(e)) return;
        e.preventDefault();
        dismiss();
      }}
    >
      <div data-widgo-aw-header="">
        <h2 id={id} data-widgo-aw-title="">
          {labels.title}
        </h2>
        <p data-widgo-aw-duration="">
          {fill(labels.duration, {
            duration: duration(Number(report.to) - Number(report.from), locale),
          })}
        </p>
        <button
          type="button"
          data-widgo-aw-dismiss=""
          aria-label={labels.dismiss}
          onClick={dismiss}
        >
          <XIcon size={18} />
        </button>
      </div>
      <div data-widgo-aw-body="">
        {summary === "written"
          ? text != null && <div data-widgo-aw-text="">{text}</div>
          : words.length > 0 && (
              <dl data-widgo-aw-counts="">
                {words.map(([key, n, word]) => (
                  <div key={key} data-widgo-aw-count="">
                    <dt>{word}</dt>
                    <dd>{number.format(n)}</dd>
                  </div>
                ))}
              </dl>
            )}
        <div ref={listRef} data-widgo-aw-list="" data-expanded={expanded ? "" : undefined}>
          <Items
            items={expanded ? items : items.slice(0, cap)}
            list={list}
            groups={props.groups}
            locale={locale}
          />
        </div>
      </div>
      {rest > 0 && (
        <button
          type="button"
          data-widgo-aw-more=""
          aria-expanded={expanded}
          onClick={() => {
            // Where it is now, also in the middle of the last glide.
            glide.current.from = listRef.current?.offsetHeight;
            setExpanded(!expanded);
          }}
        >
          {expanded
            ? labels.less
            : fill(plural(labels.more, rest, locale), { n: number.format(rest) })}
        </button>
      )}
    </section>
  );
}
