export type {
  Consent,
  ConsentCategory,
  ConsentOptions,
  ConsentRecord,
  ConsentState,
  ConsentStorage,
} from "../core/consent";
export { createConsent } from "../core/consent";
export { ConsentGate, type ConsentGateProps, useConsent } from "./use-consent";
