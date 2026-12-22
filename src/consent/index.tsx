export type {
  Consent,
  ConsentCategory,
  ConsentOptions,
  ConsentRecord,
  ConsentState,
  ConsentStorage,
} from "../core/consent";
export { createConsent } from "../core/consent";
export { CookieConsent } from "./consent";
export type {
  ConsentLabels,
  ConsentLayout,
  ConsentPlacement,
  ConsentTrigger,
  CookieConsentProps,
} from "./types";
export { ConsentGate, type ConsentGateProps, useConsent } from "./use-consent";
