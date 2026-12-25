import { useEffect, useId, useRef, useState } from "react";
import type { AccessState, AccessStatus, PermissionKind } from "../core/permission";
import { Icon, XIcon } from "../react/icons";
import { ActionButton } from "../react/shared/button";
import {
  afterTransition,
  closeDialog,
  isEscape,
  matches,
  nextFrame,
  showDialog,
  useIsoLayoutEffect,
} from "../react/shared/dialog";
import { type BrowserInfo, promptSpot, thisBrowser } from "./browser";
import { guideId, pickGuide } from "./guides";
import { capital, defaultPermissionLabels, sentence } from "./labels";
import { Arrow, AskPicture, KIND_ICON, PromptSketch, ZoomDrawing } from "./pictures";
import type { PermissionHint, PermissionLabels, PermissionProps } from "./types";
import { useAccess } from "./use-permission";

type View = "ask" | "drawing" | "arrow" | "guide" | "problem";

const NAMES: Partial<Record<BrowserInfo["browser"], string>> = {
  chrome: "Chrome",
  edge: "Edge",
  firefox: "Firefox",
  safari: "Safari",
  samsung: "Samsung Internet",
};
const TAGS: Partial<Record<AccessStatus, keyof PermissionLabels>> = {
  granted: "tagAllowed",
  blocked: "tagBlocked",
  system: "tagBlocked",
  missing: "tagMissing",
  busy: "tagBusy",
  unsupported: "tagUnavailable",
  insecure: "tagUnavailable",
  frame: "tagUnavailable",
};
const STUCK = /^(blocked|system)$/;
const PROBLEM = /^(missing|busy|failed|unsupported|insecure|frame)$/;
/** Problems a retry might get past. */
const RETRY = /^(missing|busy|failed)$/;

/** What the dialog shows; null while a request runs that needs no words of its own. */
function viewOf({ status, prompting }: AccessState, hint: PermissionHint): View | null {
  if (STUCK.test(status)) return "guide";
  if (PROBLEM.test(status)) return "problem";
  if (status !== "asking") return "ask";
  if (!prompting || hint === "none") return null;
  return hint === "arrow" &&
    promptSpot(thisBrowser(), navigator.language) &&
    // Room for the note under the prompt; phones put theirs elsewhere.
    matches("(min-width: 640px) and (min-height: 480px)")
    ? "arrow"
    : "drawing";
}

function remembered(key: string | null | undefined): boolean {
  try {
    return !!key && localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

/** Asks for permissions in the page's own words first, and shows the way back after a block. */
export function Permission(props: PermissionProps): React.JSX.Element {
  const {
    permissions,
    placement = "dialog",
    ask = "reasons",
    hint = "drawing",
    open: controlled,
    defaultOpen = false,
    storageKey,
    surface = "solid",
    unstyled = false,
  } = props;
  const labels = { ...defaultPermissionLabels, ...props.labels };
  const kinds = permissions.map((p) => p.name);
  const inPage = placement !== "dialog";
  const base = useId();
  const latest = useRef(props);
  latest.current = props;

  // Opened by the host after mounting: access that is already there goes to its callback.
  const opened = useRef(false);
  const [store, access] = useAccess({
    permissions: kinds,
    request: props.request,
    onStatusChange: props.onStatusChange,
    onGrant: (grant) => {
      opened.current = false;
      latest.current.onGrant?.(grant);
    },
  });
  const { status } = access;
  const idle = status === "checking" || status === "granted";

  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  // The strip's and block's dialog, opened by a press on them.
  const [helping, setHelping] = useState(false);
  const [gone, setGone] = useState(false);
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!remembered(storageKey)) return;
    setGone(true);
    setOwnOpen(false);
  }, [storageKey]);

  // What the dialog shows, kept as it is while a retry runs and while it closes.
  const [scene, setScene] = useState<{ view: View; access: AccessState }>({ view: "ask", access });
  const next = idle ? null : viewOf(access, hint);
  const { view } = next ? { view: next } : scene;
  const wanted = inPage ? helping && !gone : (controlled ?? ownOpen);
  const [present, setPresent] = useState(false);
  // A request that shows no prompt opens nothing by itself, but doesn't close a guide either.
  const visible =
    wanted && !idle && (!!next || present) && !(inPage && /^(ask|problem)$/.test(view));
  if (visible && next && (scene.view !== next || scene.access !== access)) {
    setScene({ view: next, access });
  }

  if (visible && !present) setPresent(true);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLDialogElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  function setOpen(value: boolean) {
    if (inPage) return setHelping(value);
    if (controlled === undefined) setOwnOpen(value);
    latest.current.onOpenChange?.(value);
  }

  // Only the host's own opening counts, not one it mounted with.
  const was = useRef(wanted);
  useEffect(() => {
    if (wanted && !was.current) opened.current = true;
    was.current = wanted;
    if (!wanted || status !== "granted") return;
    if (opened.current && !inPage) {
      // Stays open until it is over: the system may still refuse what the site is allowed.
      opened.current = false;
      void store.request();
    } else setOpen(false);
  });
  // A dialog the press didn't need must not open later by itself.
  useEffect(() => {
    if (helping && status !== "asking" && !STUCK.test(status)) setHelping(false);
  }, [helping, status]);

  // With the guide open, the visitor is waiting for access to come back.
  const guiding = visible && view === "guide";
  useEffect(() => {
    if (guiding) store.expect(true);
  }, [guiding, store]);

  useIsoLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (visible) {
      if (!panel.hasAttribute("open")) {
        opener.current = document.activeElement as HTMLElement | null;
        showDialog(panel, true);
      }
      return nextFrame(() => setShown(true));
    }
    setShown(false);
    return afterTransition(panel, () => {
      const restore = panel.contains(document.activeElement);
      closeDialog(panel);
      setPresent(false);
      const active = document.activeElement;
      if (restore || !active || active === document.body) opener.current?.focus();
    });
  }, [visible, present]);

  // The panel takes focus on each change of view, so its new title is read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `view` is the trigger
  useEffect(() => {
    if (visible && shown) panelRef.current?.focus({ preventScroll: true });
  }, [visible, shown, view]);

  function dismiss() {
    store.expect(false);
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, "1");
      } catch {}
    }
    if (inPage) setGone(true);
    setOpen(false);
    latest.current.onDismiss?.();
  }
  /** ×, Esc and the backdrop: the strip and block stay in the page. */
  function leave() {
    if (!inPage) return dismiss();
    store.expect(false);
    setOpen(false);
  }
  function press() {
    if (status === "asking") return;
    setPressed(true);
    if (inPage && !visible) {
      setScene({ view: "ask", access });
      setHelping(true);
      // The browser remembers the block: asking again would only fail.
      if (STUCK.test(status)) return;
    }
    void store.request();
  }

  const browser = idle ? undefined : thisBrowser();
  const say = (template: string, some: readonly PermissionKind[] = kinds, capitals = false) =>
    sentence(
      template,
      some,
      labels,
      (browser && NAMES[browser.browser]) ?? labels.browser,
      capitals,
    );
  const reasons = permissions.flatMap((p) => p.reason ?? []).join(" ");

  /** The words for a state, the same in the dialog and in the page. */
  function words({ status: s, permissions: each }: AccessState) {
    if (!STUCK.test(s) && !PROBLEM.test(s)) {
      return {
        title: props.title ?? say(labels.title),
        text: props.description ?? (ask === "reasons" && !inPage ? undefined : reasons),
        action: s === "dismissed" ? labels.again : labels.allow,
      };
    }
    const key = s as "blocked" | "system" | "missing" | "frame";
    return {
      title: say(
        labels[`${key}Title`],
        kinds.filter((k) => each[k] === s),
      ),
      text: say(labels[`${key}Text`]),
      action: STUCK.test(s) ? labels.help : RETRY.test(s) ? labels.retry : null,
    };
  }

  const waiting = status === "asking" && (hint === "none" || inPage);
  const primary = (label: string) => (
    <ActionButton
      data-widgo-pm-allow=""
      aria-disabled={status === "asking" || undefined}
      onAction={press}
    >
      {label}
    </ActionButton>
  );
  const later = (label: string = labels.later) => (
    <ActionButton data-widgo-pm-later="" onAction={dismiss}>
      {label}
    </ActionButton>
  );
  /** Side by side, the main button comes last; stacked, first. */
  const actions = (main: string | null | undefined, row: boolean, other?: string) => (
    <div data-widgo-pm-actions="">
      {row && later(other)}
      {main && primary(main)}
      {!row && later(other)}
    </div>
  );
  /** One row per permission, with its reason or what became of it. */
  const rows = (each?: AccessState["permissions"]) => (
    <ul data-widgo-pm-list="">
      {permissions.map(({ name, reason }) => {
        const tag = TAGS[each?.[name] ?? "ready"];
        return (
          <li key={name} data-widgo-pm-row="">
            <span data-widgo-pm-icon="">
              <Icon d={KIND_ICON[name]} />
            </span>
            <span data-widgo-pm-name="">{capital(labels[name])}</span>
            {each
              ? tag && (
                  <span data-widgo-pm-tag="" data-on={each[name] === "granted" ? "" : undefined}>
                    {labels[tag]}
                  </span>
                )
              : reason && <span data-widgo-pm-reason="">{reason}</span>}
          </li>
        );
      })}
    </ul>
  );

  function body() {
    // The scene of this render, or the last one while closing or retrying.
    const now = visible && next ? access : scene.access;
    const { title, text, action } = words(now);
    const heading = (t: string) => (
      <h2 id={`${base}t`} data-widgo-pm-title="">
        {t}
      </h2>
    );
    const note = (t?: string) => t && <p data-widgo-pm-text="">{t}</p>;
    const each = kinds.length > 1 && rows(now.permissions);

    if (view === "drawing" || view === "arrow") {
      return (
        <>
          {view === "arrow" ? <Arrow /> : <PromptSketch allow={labels.hintAllow} />}
          <div data-widgo-pm-body="">
            {heading(labels.hintTitle)}
            {note(say(labels.hintText))}
          </div>
        </>
      );
    }
    if (view === "guide") {
      const stuck = now.status as "blocked" | "system";
      const some = kinds.filter((k) => now.permissions[k] === stuck);
      const id = guideId(stuck, some, browser ?? thisBrowser());
      const guide = pickGuide(id, props.guides);
      return (
        <>
          <ZoomDrawing drawing={guide.drawing} kind={some[0] ?? "camera"} />
          <div data-widgo-pm-body="">
            {heading(title)}
            {note(text)}
            {each}
            <ol data-widgo-pm-steps="">
              {guide.steps.map((step) => (
                <li key={step}>{say(step, some, true)}</li>
              ))}
            </ol>
            <div role="status" data-widgo-pm-note="">
              {now.retries > 0 && (
                // Keyed, so the same words are announced again after the next try.
                <p key={now.retries}>
                  {labels.stillBlocked}
                  {guide.reload && ` ${labels.reload}`}
                </p>
              )}
            </div>
            {actions(labels.confirm, false)}
          </div>
        </>
      );
    }
    const wide = ask !== "plain" && view === "ask";
    return (
      <>
        {ask === "picture" && view === "ask" && <AskPicture kinds={kinds} />}
        <div data-widgo-pm-body="">
          {heading(title)}
          {note(text)}
          {view === "problem" ? each : ask === "reasons" && rows()}
          {now.status === "dismissed" && note(labels.againText)}
          {actions(
            action && waiting
              ? labels.waiting
              : wide && action === labels.allow
                ? say(labels.allowAll)
                : action,
            !wide,
            action ? undefined : labels.done,
          )}
        </div>
      </>
    );
  }

  // In the page, a request that is running keeps the words it was started from.
  const place = words(access);
  const announce =
    pressed && !present
      ? status === "granted"
        ? say(labels.granted)
        : inPage && !gone && PROBLEM.test(status)
          ? place.title
          : inPage && status === "dismissed" && labels.againText
      : "";

  return (
    <div
      className={props.className}
      data-widgo-pm=""
      data-styled={unstyled ? "false" : "true"}
      data-placement={placement}
      data-ask={ask}
      data-surface={surface}
      data-theme={props.theme}
      data-status={status}
      data-state={visible ? "open" : "closed"}
    >
      {inPage && !gone && !idle && (
        <section data-widgo-pm-inline="" aria-labelledby={`${base}i`}>
          <span data-widgo-pm-icon="">
            <Icon d={KIND_ICON[kinds[0] ?? "camera"]} />
          </span>
          <div data-widgo-pm-words="">
            <h2 id={`${base}i`} data-widgo-pm-title="">
              {place.title}
            </h2>
            {(status === "dismissed" ? labels.againText : place.text) && (
              <p data-widgo-pm-text="">{status === "dismissed" ? labels.againText : place.text}</p>
            )}
          </div>
          {actions(
            place.action && waiting ? labels.waiting : place.action,
            placement === "strip",
            place.action ? undefined : labels.done,
          )}
        </section>
      )}
      {present && (
        <dialog
          ref={panelRef}
          aria-labelledby={`${base}t`}
          tabIndex={-1}
          data-widgo-pm-panel=""
          data-view={view}
          data-state={visible && shown ? "open" : "closed"}
          onClick={(e) => {
            // The backdrop is the dialog itself, but so is its own empty space.
            if (e.target !== e.currentTarget) return;
            const r = e.currentTarget.getBoundingClientRect();
            if (
              e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom
            ) {
              leave();
            }
          }}
          onKeyDown={(e) => {
            if (!isEscape(e)) return;
            e.preventDefault();
            leave();
          }}
          onCancel={(e) => {
            // The open state drives the close and its transition, not the browser.
            e.preventDefault();
            leave();
          }}
        >
          <div key={view} data-widgo-pm-view="">
            {body()}
          </div>
          <ActionButton aria-label={labels.close} data-widgo-pm-close="" onAction={leave}>
            <XIcon size={18} />
          </ActionButton>
        </dialog>
      )}
      <div role="status" data-widgo-sr="">
        {announce}
      </div>
    </div>
  );
}
