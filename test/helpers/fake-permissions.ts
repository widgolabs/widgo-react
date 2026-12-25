import { type Mock, vi } from "vitest";
import type { PermissionKind } from "../../src/core/permission";

type Answer = "granted" | "prompt" | "denied";

const NAMES: Record<PermissionKind, string> = {
  camera: "camera",
  microphone: "microphone",
  location: "geolocation",
  notifications: "notifications",
};

export const denied = (message = "Permission denied"): DOMException =>
  new DOMException(message, "NotAllowedError");

type Track = { kind: string; stop: Mock<() => void> };

/** A stream whose tracks remember being stopped. */
export function fakeStream(...kinds: string[]): { stream: MediaStream; tracks: Track[] } {
  const tracks = kinds.map((kind) => ({ kind, stop: vi.fn<() => void>() }));
  return { stream: { getTracks: () => tracks } as unknown as MediaStream, tracks };
}

export const fakePosition = { coords: { latitude: 1, longitude: 2 } } as GeolocationPosition;

export type FakePermissions = {
  query: Mock<(descriptor: { name: string }) => Promise<unknown>>;
  getUserMedia: Mock<(constraints: MediaStreamConstraints) => Promise<MediaStream>>;
  enumerateDevices: Mock<() => Promise<{ kind: string }[]>>;
  getCurrentPosition: Mock<(ok: PositionCallback, fail?: PositionErrorCallback) => void>;
  requestPermission: Mock<() => Promise<string>>;
  define(key: string, value: unknown): void;
  set(kind: PermissionKind, answer: Answer, quiet?: boolean): void;
  listeners(): number;
};

/**
 * The browser's permission APIs, driven by the test: `set` changes a stored answer (and fires
 * its change event), and each request mock decides what a press leads to.
 */
export function fakePermissions(
  initial: Partial<Record<PermissionKind, Answer>> = {},
): FakePermissions {
  const answers = new Map<string, Answer>();
  const watchers = new Map<string, Set<() => void>>();
  for (const [kind, name] of Object.entries(NAMES)) {
    answers.set(name, initial[kind as PermissionKind] ?? "prompt");
    watchers.set(name, new Set());
  }
  const query = vi.fn(async ({ name }: { name: string }) => ({
    get state() {
      return answers.get(name);
    },
    addEventListener: (_: string, l: () => void) => watchers.get(name)?.add(l),
    removeEventListener: (_: string, l: () => void) => watchers.get(name)?.delete(l),
  }));
  const getUserMedia = vi.fn(
    async (c: MediaStreamConstraints): Promise<MediaStream> =>
      fakeStream(...(["video", "audio"] as const).filter((k) => c[k])).stream,
  );
  const enumerateDevices = vi.fn(async () => [{ kind: "audioinput" }, { kind: "videoinput" }]);
  const getCurrentPosition = vi.fn((ok: PositionCallback, _fail?: PositionErrorCallback) =>
    ok(fakePosition),
  );
  const requestPermission = vi.fn(async (): Promise<string> => "granted");

  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("Notification", { permission: "default", requestPermission });
  const define = (key: string, value: unknown) =>
    Object.defineProperty(navigator, key, { value, configurable: true, writable: true });
  define("permissions", { query });
  define("mediaDevices", { getUserMedia, enumerateDevices });
  define("geolocation", { getCurrentPosition });

  return {
    query,
    getUserMedia,
    enumerateDevices,
    getCurrentPosition,
    requestPermission,
    define,
    /** Changes the stored answer; `quiet` skips the event, as browsers without it do. */
    set(kind: PermissionKind, answer: Answer, quiet = false) {
      const name = NAMES[kind];
      answers.set(name, answer);
      if (!quiet) for (const l of [...(watchers.get(name) ?? [])]) l();
    },
    listeners: () => [...watchers.values()].reduce((n, s) => n + s.size, 0),
  };
}

export function unfakePermissions(): void {
  vi.unstubAllGlobals();
  for (const key of ["permissions", "mediaDevices", "geolocation"]) {
    Reflect.deleteProperty(navigator, key);
  }
  for (const key of ["permissionsPolicy", "featurePolicy"]) Reflect.deleteProperty(document, key);
}
