import { type RefObject, useEffect, useId, useRef, useState } from "react";
import type { ConsentState } from "../core/consent";
import { Icon } from "../react/icons";
import {
  afterTransition,
  closeDialog,
  isEscape,
  showDialog,
  useIsoLayoutEffect,
} from "../react/shared/dialog";
import { defaultConsentLabels } from "./labels";
import { action, Preferences } from "./preferences";
import type { CookieConsentProps } from "./types";
import { useConsent } from "./use-consent";

const COOKIE =
  "M12 3a9 9 0 1 0 9 9 3.5 3.5 0 0 1-4.5-4.5A3.5 3.5 0 0 1 12 3ZM8 10h.01M15 15.5h.01M10 15.5h.01M12.5 11.5h.01";

/**
 * Keeps a part mounted through its exit transition. A dialog opens modally while visible and
 * closes as its exit starts, so focus can go back to a page that is no longer inert.
 */
function usePresence(visible: boolean, ref: RefObject<HTMLElement | null>, dialog: boolean) {
  const [present, setPresent] = useState(visible);
  if (visible && !present) setPresent(true);
  useIsoLayoutEffect(() => {
    const el = ref.current as HTMLDialogElement | null;
    if (!el) return;
    if (visible) {
      if (dialog && !el.hasAttribute("open")) {
        showDialog(el, true);
        // The browser would focus the first link (often the host's policy link); a banner that
        // opts in with tabindex -1 takes focus itself, so its message is read first.
        if (el.getAttribute("tabindex") === "-1") el.focus();
      }
      return;
    }
    if (dialog) closeDialog(el);
    return afterTransition(el, () => setPresent(false));
  }, [visible, present, dialog, ref]);
  return visible || present;
}

/** A cookie banner, its preferences and an optional reopen button, over a consent store. */
export function CookieConsent(props: CookieConsentProps): React.JSX.Element | null {
  const {
    consent,
    placement = "card",
    side = "bottom",
    position = "end",
    layout = "list",
    trigger = "none",
    customize = true,
    surface = "solid",
    theme,
    labels: own,
    onChange,
    children,
    unstyled = false,
    className,
  } = props;
  const labels = { ...defaultConsentLabels, ...own };
  const state = useConsent(consent);
  const base = useId();
  const titleId = `${base}t`;
  const prefsId = `${base}p`;
  const modal = placement === "modal";
  const optional = consent.categories.some((c) => !c.required);

  // Nothing renders until mounted, so hydration never shows a banner to someone who chose.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const bannerWanted = mounted && (!state.decided || (modal && state.open));
  const prefsWanted = mounted && state.open && !modal;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLElement | null>(null);
  const prefsRef = useRef<HTMLDialogElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  // What had focus before it entered the widget, and what opened the preferences.
  const returnTo = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const prev = useRef<ConsentState>(state);

  // Before the dialogs open, while focus is still on whatever opened them.
  useIsoLayoutEffect(() => {
    if (state.open) opener.current = document.activeElement as HTMLElement | null;
  }, [state.open]);
  const bannerPresent = usePresence(bannerWanted, bannerRef, modal);
  const prefsPresent = usePresence(prefsWanted, prefsRef, true);

  useIsoLayoutEffect(() => {
    const was = prev.current;
    prev.current = state;
    const root = rootRef.current;
    if (!root || (was.open === state.open && was.at === state.at)) return;
    if (state.open) {
      if (was.open) return;
      const body = root.querySelector("[data-widgo-cc-prefs-body]");
      (
        body?.querySelector<HTMLElement>("[role=switch],[aria-expanded]") ??
        body?.querySelector("button")
      )?.focus();
      return;
    }
    // Only a part that is going away gives focus back, and only if focus was in it.
    const active = document.activeElement as HTMLElement | null;
    // Focus on the body means the focused part was just removed (the preferences shown in place).
    if (
      active &&
      active !== document.body &&
      (!root.contains(active) || active === triggerRef.current)
    )
      return;
    const leaving = bannerWanted ? null : bannerRef.current;
    for (const el of [opener.current, returnTo.current]) {
      if (el?.isConnected && !leaving?.contains(el)) {
        el.focus();
        if (document.activeElement === el) return;
      }
    }
    active?.blur();
  }, [state, bannerWanted]);

  // A choice is announced and reported; the decision found on mount is neither.
  const seen = useRef<string | null | undefined>(undefined);
  const [said, setSaid] = useState(0);
  useEffect(() => {
    if (seen.current === undefined) {
      seen.current = consent.get().at;
      return;
    }
    if (state.at === seen.current) return;
    seen.current = state.at;
    const record = consent.record();
    if (!record) return;
    setSaid((n) => n + 1);
    onChange?.(record);
  }, [state.at, consent, onChange]);

  if (!mounted) return null;

  const prefs = (
    <Preferences
      consent={consent}
      layout={layout}
      labels={labels}
      titleId={prefsId}
      onClose={consent.close}
    />
  );
  const body = (
    <div data-widgo-cc-body="" hidden={modal && state.open}>
      <div data-widgo-cc-text="">
        <h2 id={titleId} data-widgo-cc-title="">
          {labels.title}
        </h2>
        <p data-widgo-cc-message="">{labels.message}</p>
        {children}
      </div>
      <div data-widgo-cc-actions="">
        {optional
          ? [
              action("reject", labels, consent.rejectAll),
              action("accept", labels, consent.acceptAll),
              customize && action("customize", labels, consent.open),
            ]
          : action("ok", labels, consent.acceptAll)}
      </div>
    </div>
  );
  const setRef = (ref: RefObject<HTMLElement | null>) => (el: HTMLElement | null) => {
    ref.current = el;
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: focusin is only watched, to give focus back later
    <div
      ref={rootRef}
      className={className}
      data-widgo-cc=""
      data-styled={unstyled ? "false" : "true"}
      data-placement={placement}
      data-side={side}
      data-position={position}
      data-layout={layout}
      data-surface={surface}
      data-theme={theme}
      data-state={bannerWanted || prefsWanted ? "open" : "closed"}
      onFocus={(e) => {
        const from = e.relatedTarget as HTMLElement | null;
        if (!e.currentTarget.contains(from)) returnTo.current = from;
      }}
    >
      {bannerPresent &&
        (modal ? (
          <dialog
            ref={setRef(bannerRef)}
            aria-labelledby={state.open ? prefsId : titleId}
            tabIndex={-1}
            data-widgo-cc-banner=""
            data-state={bannerWanted ? "open" : "closed"}
            onKeyDown={(e) => {
              if (!isEscape(e)) return;
              // Esc never consents and never dismisses the banner: it only leaves the preferences.
              e.preventDefault();
              consent.close();
            }}
            onCancel={(e) => {
              e.preventDefault();
              consent.close();
            }}
            onClose={(e) => {
              // A browser that closes it anyway (a repeated Esc) gets it back until a real choice.
              if (bannerWanted && !consent.get().open) showDialog(e.currentTarget, true);
            }}
          >
            {body}
            {state.open && prefs}
          </dialog>
        ) : (
          <section
            ref={setRef(bannerRef)}
            aria-labelledby={titleId}
            data-widgo-cc-banner=""
            data-state={bannerWanted ? "open" : "closed"}
          >
            {body}
          </section>
        ))}
      {prefsPresent && (
        <dialog
          ref={prefsRef}
          aria-labelledby={prefsId}
          data-widgo-cc-prefs=""
          data-state={prefsWanted ? "open" : "closed"}
          onKeyDown={(e) => {
            if (!isEscape(e)) return;
            e.preventDefault();
            consent.close();
          }}
          onCancel={(e) => {
            e.preventDefault();
            consent.close();
          }}
          onClose={() => {
            if (consent.get().open) consent.close();
          }}
        >
          {prefs}
        </dialog>
      )}
      {state.decided && trigger !== "none" && (
        <button
          ref={triggerRef}
          type="button"
          aria-label={trigger === "icon" ? labels.settings : undefined}
          aria-haspopup="dialog"
          data-widgo-cc-trigger={trigger}
          onClick={consent.open}
        >
          {trigger === "icon" ? <Icon d={COOKIE} /> : labels.settings}
        </button>
      )}
      <div role="status" data-widgo-sr="">
        {said > 0 && <span key={said}>{labels.saved}</span>}
      </div>
    </div>
  );
}
