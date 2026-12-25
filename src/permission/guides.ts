import type { PermissionKind } from "../core/permission";
import type { BrowserInfo } from "./browser";

/** What the magnifier shows: the control to press, in the browser or the system's settings. */
export type PermissionDrawing =
  | "sliders"
  | "lock"
  /** The permission's own icon, crossed out. */
  | "crossed"
  /** The permission's own icon. */
  | "device"
  /** Safari's page menu. */
  | "page"
  /** Three dots at the end of the bar. */
  | "more"
  /** A settings row with a switch. */
  | "settings";

/** Steps as plain text; `{permission}` and `{browser}` are filled in. */
export type PermissionGuide = {
  readonly steps: readonly string[];
  readonly drawing: PermissionDrawing;
  /** Say that a reload may be needed, once the visitor has tried and it is still blocked. */
  readonly reload?: boolean;
};

export type PermissionGuideId =
  | "chrome"
  | "chrome-android"
  | "chrome-ios"
  | "edge"
  | "firefox"
  | "firefox-android"
  | "samsung"
  | "safari"
  | "safari-notifications"
  | "safari-ios"
  | "macos"
  | "windows"
  | "ios"
  | "android"
  | "generic"
  | "in-app";

/** The two browsers whose own help has no steps for one site; they get the generic guide. */
type Unconfirmed = "firefox-android" | "samsung";

export type PermissionGuides = Partial<Record<PermissionGuideId, PermissionGuide>>;

// Every step comes from the browser's or system's own help pages; the sources and the date are in
// docs/design/2026-12-25-permission-design.md. Don't edit one from memory.
export const permissionGuides: Readonly<
  Record<Exclude<PermissionGuideId, Unconfirmed>, PermissionGuide>
> = {
  chrome: {
    steps: [
      "Select the View site information icon at the left of the address bar.",
      "Turn on {permission}. If it isn't listed, open Site settings and allow it there.",
    ],
    drawing: "sliders",
  },
  "chrome-android": {
    steps: [
      "Tap More, the three dots by the address bar, then Site controls.",
      "Tap Permissions.",
      "Tap {permission} and allow it.",
    ],
    drawing: "more",
  },
  "chrome-ios": {
    steps: [
      "Tap the camera or microphone icon at the left of the address bar.",
      "Turn on {permission}.",
    ],
    drawing: "device",
  },
  edge: {
    steps: [
      "Select the lock or information icon at the left of the address bar.",
      "Open Permissions for this site.",
      "Set {permission} to Allow.",
    ],
    drawing: "lock",
  },
  firefox: {
    steps: [
      "Select the permissions icon at the left of the address bar.",
      "Select the X next to Blocked, beside {permission}.",
      "Use the button below, and choose Allow when Firefox asks.",
    ],
    drawing: "crossed",
    reload: true,
  },
  safari: {
    steps: [
      "Select the page menu button in the address field.",
      "Choose Website Settings.",
      "Set {permission} to Allow.",
    ],
    drawing: "page",
  },
  "safari-notifications": {
    steps: [
      "In the menu bar, choose Safari, then Settings.",
      "Select Websites, then Notifications.",
      "Find this website and choose Allow.",
    ],
    drawing: "settings",
  },
  "safari-ios": {
    steps: [
      "Tap the page menu button in the address bar.",
      "Tap Website Settings. You may need to tap More first.",
      "Set {permission} to Allow.",
    ],
    drawing: "page",
  },
  macos: {
    steps: [
      "Open the Apple menu, then System Settings.",
      "Select Privacy & Security, then {permission}.",
      "Turn on {browser}. You may need to quit and reopen it.",
    ],
    drawing: "settings",
  },
  windows: {
    steps: [
      "Open Start, then Settings.",
      "Select Privacy & security, then {permission}.",
      "Turn on access for apps, including desktop apps.",
    ],
    drawing: "settings",
  },
  ios: {
    steps: [
      "Open the Settings app, then Privacy & Security.",
      "Tap {permission}.",
      "Allow it for {browser}.",
    ],
    drawing: "settings",
  },
  android: {
    steps: [
      "Open your device's Settings, then Apps.",
      "Tap {browser}, then Permissions.",
      "Tap {permission} and choose Allow.",
    ],
    drawing: "settings",
  },
  generic: {
    steps: [
      "Open your browser's settings for this site. They are often behind an icon in the address bar.",
      "Set {permission} to Allow.",
    ],
    drawing: "lock",
    reload: true,
  },
  "in-app": {
    steps: [
      "This page is open inside another app. Open the app's menu, often three dots.",
      "Choose to open the page in your browser.",
      "Allow {permission} there.",
    ],
    drawing: "more",
  },
};

/** Which guide helps with a block on these permissions. */
export function guideId(
  status: "blocked" | "system",
  kinds: readonly PermissionKind[],
  { browser, platform }: BrowserInfo,
): PermissionGuideId {
  const only = (kind: PermissionKind) => kinds.every((k) => k === kind);
  if (browser === "in-app") return "in-app";
  if (status === "system") {
    // The page these guides lead to doesn't list notifications.
    return platform === "other" || only("notifications") ? "generic" : platform;
  }
  if (browser === "other") return "generic";
  if (platform === "ios") {
    if (browser !== "chrome") return "safari-ios";
    // Chrome sets only the camera and microphone per site there.
    return only("location") ? "ios" : "chrome-ios";
  }
  if (platform === "android" && (browser === "chrome" || browser === "firefox")) {
    return `${browser}-android`;
  }
  return browser === "safari" && only("notifications") ? "safari-notifications" : browser;
}

/** The host's guide, ours, then the generic one. */
export const pickGuide = (id: PermissionGuideId, own: PermissionGuides = {}): PermissionGuide =>
  own[id] ?? (permissionGuides as PermissionGuides)[id] ?? own.generic ?? permissionGuides.generic;
