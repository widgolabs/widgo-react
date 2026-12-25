import type { PermissionKind } from "../core/permission";
import type { PermissionLabels } from "./types";

/** Neutral English; every string is replaceable. */
export const defaultPermissionLabels: PermissionLabels = {
  camera: "camera",
  microphone: "microphone",
  location: "location",
  notifications: "notifications",
  and: "and",
  browser: "your browser",

  title: "Turn on {permission}",
  allow: "Allow",
  allowAll: "Allow {permission}",
  later: "Not now",
  close: "Close",
  waiting: "Waiting for your browser…",
  again: "Ask again",
  againText: "Your browser's question was closed without an answer.",

  hintTitle: "Choose Allow",
  hintText: "Your browser is asking about {permission}.",
  hintAllow: "Allow",

  blockedTitle: "Unblock {permission}",
  blockedText: "It's blocked for this site. Once you turn it on, this page carries on by itself.",
  systemTitle: "Turn on {permission} for {browser}",
  systemText: "Your device is blocking it. Once you turn it on, come back to this page.",
  help: "Show me how",
  confirm: "I've turned it on",
  stillBlocked: "It's still blocked. Check the steps and try again.",
  reload: "If you have already changed it, reload this page.",

  missingTitle: "Can't find {permission}",
  missingText: "Check that it's connected, then try again.",
  busyTitle: "Can't start {permission}",
  busyText: "Another app or tab may be using it. Close it there, then try again.",
  failedTitle: "Couldn't get {permission}",
  failedText: "Something went wrong. Try again in a moment.",
  unsupportedTitle: "This browser doesn't support {permission}",
  unsupportedText: "Update it, or open this page in another browser.",
  insecureTitle: "This page can't use {permission}",
  insecureText: "Browsers allow it only over a secure connection (https).",
  frameTitle: "This page can't use {permission}",
  frameText: "The site it's embedded in doesn't allow it. Try opening it in its own tab.",
  retry: "Try again",
  done: "Got it",

  tagAllowed: "Allowed",
  tagBlocked: "Blocked",
  tagMissing: "Not found",
  tagBusy: "In use",
  tagUnavailable: "Unavailable",
  granted: "{permission} allowed",
};

/** Replaces each `{name}` with its value; unknown names stay as written. */
const fill = (template: string, values: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Fills a sentence in with the names of some permissions and the browser. */
export function sentence(
  template: string,
  kinds: readonly PermissionKind[],
  labels: PermissionLabels,
  browser: string,
  /** Steps name the permissions as the settings pages do, each with a capital. */
  capitals = false,
): string {
  const names = kinds.map((k) => (capitals ? capital(labels[k]) : labels[k]));
  const last = names.pop() ?? "";
  const permission = names.length ? `${names.join(", ")} ${labels.and} ${last}` : last;
  return capital(fill(template, { permission, browser }));
}
