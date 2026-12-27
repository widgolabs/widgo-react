// Stands in for the browser, so ?state= can open any state without a real camera or prompt.
import type { PermissionKind } from "@widgo/react/permission";

export const STATES = [
  "ready",
  "asking",
  "granted",
  "dismissed",
  "blocked",
  "still",
  "partial",
  "system",
  "missing",
  "busy",
  "failed",
  "unsupported",
  "insecure",
  "frame",
] as const;
export type StubState = (typeof STATES)[number];

const AGENTS = {
  chrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0",
  safari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  "safari-ios":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  "chrome-ios":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1",
  "chrome-android":
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
  samsung:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  "in-app":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0.0.0.0",
};
export const BROWSERS = Object.keys(AGENTS) as (keyof typeof AGENTS)[];

const define = (target: object, key: string, value: unknown) =>
  Object.defineProperty(target, key, { value, configurable: true });

export const pretendBrowser = (name: keyof typeof AGENTS) =>
  define(navigator, "userAgent", AGENTS[name]);

/** Replaces the browser's permission APIs; returns the switch for "the visitor unblocked it". */
export function pretendState(state: StubState, kinds: readonly PermissionKind[]) {
  const apiName = (k: PermissionKind) => (k === "location" ? "geolocation" : k);
  const answers = new Map<string, EventTarget & { state: PermissionState }>();
  const initial = (k: PermissionKind): PermissionState => {
    if (state === "granted") return "granted";
    if (state === "blocked" || state === "still") return "denied";
    if (state === "partial") return k === "camera" ? "denied" : "granted";
    return "prompt";
  };
  for (const k of kinds) {
    answers.set(apiName(k), Object.assign(new EventTarget(), { state: initial(k) }));
  }
  define(navigator, "permissions", {
    query: async ({ name }: { name: string }) => {
      const found = answers.get(name);
      if (!found) throw new TypeError(`No stub for ${name}`);
      return found;
    },
  });

  let now: StubState = state;
  const stats = { requests: 0, stopped: 0 };
  // Long enough for a person to have read a prompt and closed it.
  const pause = () => new Promise((r) => setTimeout(r, now === "dismissed" ? 260 : 0));
  const refuse = (name: string, message = "") => {
    throw new DOMException(message, name);
  };
  async function answer() {
    stats.requests++;
    await pause();
    if (now === "asking") await new Promise(() => {});
    if (now === "system") refuse("NotAllowedError", "Permission denied by system");
    if (now === "missing") refuse("NotFoundError");
    if (now === "busy") refuse("NotReadableError", "Could not start video source");
    if (now === "failed") refuse("OperationError");
    if ([...answers.values()].some((a) => a.state === "denied") || now === "dismissed") {
      refuse("NotAllowedError", "Permission denied");
    }
    for (const a of answers.values()) a.state = "granted";
  }
  define(navigator, "mediaDevices", {
    enumerateDevices: async () => (now === "missing" ? [{ kind: "audioinput" }] : []),
    getUserMedia: async () => {
      await answer();
      const canvas = document.createElement("canvas");
      canvas.getContext("2d")?.fillRect(0, 0, 1, 1);
      const stream = canvas.captureStream?.() ?? new MediaStream();
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        track.stop = () => {
          stats.stopped++;
          stop();
        };
      }
      return stream;
    },
  });
  define(navigator, "geolocation", {
    getCurrentPosition: (ok: (p: unknown) => void, no: (e: unknown) => void) => {
      answer().then(
        () => ok({ coords: { latitude: 52.52, longitude: 13.405, accuracy: 20 }, timestamp: 0 }),
        () => no({ code: 1, message: "" }),
      );
    },
  });
  define(window, "Notification", {
    get permission() {
      const own = answers.get("notifications")?.state ?? "prompt";
      return own === "prompt" ? "default" : own;
    },
    requestPermission: async () => {
      try {
        await answer();
        return "granted";
      } catch {
        return answers.get("notifications")?.state === "denied" ? "denied" : "default";
      }
    },
  });
  if (state === "unsupported") {
    define(navigator, "mediaDevices", undefined);
    define(navigator, "geolocation", undefined);
    define(window, "Notification", undefined);
  }
  if (state === "insecure") define(window, "isSecureContext", false);
  if (state === "frame") define(document, "permissionsPolicy", { allowsFeature: () => false });

  return {
    stats,
    /** As if the visitor followed the steps in the browser's own settings. */
    unblock() {
      now = "ready";
      for (const a of answers.values()) {
        a.state = "granted";
        a.dispatchEvent(new Event("change"));
      }
    },
  };
}

/** The states that take a press, or two, to reach. */
export const pressesFor = (state: StubState | undefined): number =>
  state && /^(asking|still|dismissed|system|missing|busy|failed)$/.test(state) ? 1 : 0;
