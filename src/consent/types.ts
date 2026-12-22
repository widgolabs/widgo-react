import type { ReactNode } from "react";
import type { Consent, ConsentRecord } from "../core/consent";
import type { Surface } from "../react/context";

export type ConsentPlacement = "bar" | "card" | "modal";

/** How the preferences lay out the categories. */
export type ConsentLayout = "list" | "cards" | "accordion";

/** What reopens the preferences after a choice. */
export type ConsentTrigger = "none" | "icon" | "link";

export type ConsentLabels = {
  /** The banner's heading and accessible name. */
  title: string;
  message: string;
  accept: string;
  reject: string;
  customize: string;
  /** The single button when every category is required. */
  ok: string;
  /** The preferences' heading and accessible name. */
  preferences: string;
  save: string;
  /** The preferences' close button. */
  close: string;
  /** Shown instead of a switch on a required category. */
  required: string;
  /** The trigger's name, and the link trigger's text. */
  settings: string;
  /** Announced after every saved choice. */
  saved: string;
};

export type CookieConsentProps = {
  consent: Consent;
  /** Default `card`. */
  placement?: ConsentPlacement;
  /** The edge of `bar` and `card`. Default `bottom`. */
  side?: "bottom" | "top";
  /** The corner of `card` and the trigger. Default `end`. */
  position?: "end" | "start";
  /** Default `list`. */
  layout?: ConsentLayout;
  /** Default `none`: the host reopens the preferences with `consent.open()`. */
  trigger?: ConsentTrigger;
  /** Shows the Customise button. Default true. */
  customize?: boolean;
  surface?: Surface;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<ConsentLabels>;
  /** Called after every saved choice. */
  onChange?: (record: ConsentRecord) => void;
  /** Extra content under the message, such as a link to the cookie policy. */
  children?: ReactNode;
  unstyled?: boolean;
  className?: string;
};
