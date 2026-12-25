import type {
  AccessState,
  PermissionGrant,
  PermissionKind,
  PermissionRequest,
} from "../core/permission";
import type { Surface } from "../react/context";
import type { PermissionGuides } from "./guides";

export type PermissionItem = {
  name: PermissionKind;
  /** Why the site needs it, in the host's words. */
  reason?: string;
};

export type PermissionPlacement = "dialog" | "strip" | "block";
export type PermissionAsk = "reasons" | "picture" | "plain";
export type PermissionHint = "drawing" | "arrow" | "none";

/** `{permission}` is the names joined, such as "camera and microphone"; `{browser}` its name. */
export type PermissionLabels = {
  camera: string;
  microphone: string;
  location: string;
  notifications: string;
  /** Joins the last two names. */
  and: string;
  /** `{browser}` when it isn't one we know. */
  browser: string;

  title: string;
  allow: string;
  /** The wide button of the `reasons` and `picture` asks. */
  allowAll: string;
  later: string;
  close: string;
  /** The button while the browser asks, with no hint. */
  waiting: string;
  /** After the browser's prompt was closed without a choice. */
  again: string;
  againText: string;

  hintTitle: string;
  hintText: string;
  /** The one word in the drawing. */
  hintAllow: string;

  blockedTitle: string;
  blockedText: string;
  systemTitle: string;
  systemText: string;
  /** Opens the guide from the strip and block. */
  help: string;
  confirm: string;
  stillBlocked: string;
  /** Added to `stillBlocked` in browsers that need it. */
  reload: string;

  missingTitle: string;
  missingText: string;
  busyTitle: string;
  busyText: string;
  failedTitle: string;
  failedText: string;
  unsupportedTitle: string;
  unsupportedText: string;
  insecureTitle: string;
  insecureText: string;
  frameTitle: string;
  frameText: string;
  retry: string;
  /** Closes a problem nothing here can fix. */
  done: string;

  tagAllowed: string;
  tagBlocked: string;
  tagMissing: string;
  tagBusy: string;
  tagUnavailable: string;
  /** Announced once access is given. */
  granted: string;
};

export type PermissionProps = {
  permissions: readonly PermissionItem[];
  /** A dialog the host opens, or a strip or block in the page. */
  placement?: PermissionPlacement;
  /** The dialog's look before the browser asks. */
  ask?: PermissionAsk;
  /** What to show while the browser's own prompt is open. */
  hint?: PermissionHint;
  /** The `dialog` placement's open state. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Everything asked for is allowed. Take the stream before returning, or it is stopped. */
  onGrant?: (grant: PermissionGrant) => void;
  onStatusChange?: (state: AccessState) => void;
  /** "Not now", or the dialog closed some other way. */
  onDismiss?: () => void;
  /** Ask some other way than the browser's API. */
  request?: PermissionRequest;
  /** Remembers "Not now" in localStorage under this key; `null` keeps it for this mount. */
  storageKey?: string | null;
  /** Replaces or translates the unblock steps, by browser. */
  guides?: PermissionGuides;
  title?: string;
  description?: string;
  surface?: Surface;
  theme?: "light" | "dark";
  labels?: Partial<PermissionLabels>;
  unstyled?: boolean;
  className?: string;
};
