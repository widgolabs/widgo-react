import { createStore } from "./store";

export type PermissionKind = "camera" | "microphone" | "location" | "notifications";

export type AccessStatus =
  | "checking"
  | "ready"
  | "asking"
  | "granted"
  /** The prompt was closed without a choice. */
  | "dismissed"
  /** The browser blocks this site. */
  | "blocked"
  /** The operating system blocks the browser. */
  | "system"
  /** No such device. */
  | "missing"
  /** Another app or tab has the device. */
  | "busy"
  | "failed"
  | "unsupported"
  /** Not a secure context. */
  | "insecure"
  /** The permissions policy, or a cross-origin frame, rules it out. */
  | "frame";

export type AccessState = {
  /** The most pressing status of all the permissions; `granted` only when every one is. */
  readonly status: AccessStatus;
  readonly permissions: Readonly<Partial<Record<PermissionKind, AccessStatus>>>;
  /** While asking: the browser is expected to show its own prompt. */
  readonly prompting: boolean;
  /** Presses in a row that found access still blocked. */
  readonly retries: number;
};

/** Everything asked for is allowed; what the browser returned is here to be taken. */
export type PermissionGrant = {
  permissions: PermissionKind[];
  /**
   * The camera or microphone stream, once. Call it before `onGrant` returns: a stream nobody
   * takes is stopped, so no camera light stays on.
   */
  takeStream(): MediaStream | undefined;
  position?: GeolocationPosition;
};

export type PermissionResult = { stream?: MediaStream; position?: GeolocationPosition };

/** The host's own way of asking. Reject with the browser's error, so it can be told apart. */
export type PermissionRequest = (
  permissions: PermissionKind[],
  // biome-ignore lint/suspicious/noConfusingVoidType: an async function that returns nothing must fit
) => Promise<PermissionResult | undefined | void>;

export type PermissionOptions = {
  permissions: readonly PermissionKind[];
  onGrant?: (grant: PermissionGrant) => void;
  request?: PermissionRequest;
};

export interface PermissionStore {
  getState(): AccessState;
  subscribe(listener: () => void): () => void;
  /** Checks and watches, never prompting; returns a stop that also drops late results. */
  start(): () => void;
  /** Asks. Call it from a press. */
  request(): Promise<void>;
  /** Whether to continue by itself once access is back. A request turns it on. */
  expect(on: boolean): void;
}

/** What the Permissions API says; null when it can't. */
type Answer = PermissionState | null;
type Statuses = Partial<Record<PermissionKind, AccessStatus>>;

/** The most pressing first. */
const ORDER: AccessStatus[] = [
  "checking",
  "asking",
  "insecure",
  "frame",
  "unsupported",
  "blocked",
  "system",
  "missing",
  "busy",
  "failed",
  "dismissed",
  "ready",
];

/** Faster than anyone can answer: no prompt was shown. */
const INSTANT_MS = 200;

const isMedia = (kind: PermissionKind) => kind === "camera" || kind === "microphone";
/** The Permissions API and the permissions policy share this one name. */
const apiName = (kind: PermissionKind) => (kind === "location" ? "geolocation" : kind);

const stopTracks = (stream?: MediaStream) => {
  for (const track of stream?.getTracks() ?? []) track.stop();
};

function foreignFrame(): boolean {
  try {
    // Reading it throws across origins.
    void window.top?.origin;
    return false;
  } catch {
    return true;
  }
}

/** What the page may use; only some browsers can say. */
function framePolicy(): Policy | undefined {
  const doc = document as { permissionsPolicy?: Policy; featurePolicy?: Policy };
  return doc.permissionsPolicy ?? doc.featurePolicy;
}

/** Why this page can't even ask, or null when it can. */
function obstacle(kind: PermissionKind): AccessStatus | null {
  if (!window.isSecureContext) return "insecure";
  const policy = framePolicy();
  // Notifications have no policy name: browsers refuse them in every cross-origin frame.
  if (kind === "notifications" ? foreignFrame() : policy && !policy.allowsFeature(apiName(kind))) {
    return "frame";
  }
  const api =
    kind === "notifications"
      ? window.Notification
      : kind === "location"
        ? navigator.geolocation
        : navigator.mediaDevices?.getUserMedia;
  return api ? null : "unsupported";
}
type Policy = { allowsFeature(name: string): boolean };

const fromAnswer = (answer: Answer): AccessStatus =>
  answer === "granted" ? "granted" : answer === "denied" ? "blocked" : "ready";

/** What the browser's own API returns for a group of permissions. */
async function ask(kinds: PermissionKind[]): Promise<PermissionResult | undefined> {
  if (kinds[0] === "notifications") {
    const answer = await Notification.requestPermission();
    if (answer !== "granted") throw { name: "NotAllowedError", answer };
    return;
  }
  if (kinds[0] === "location") {
    return new Promise((resolve, reject) => {
      // The clock starts once access is allowed, so it can't cut the prompt short.
      navigator.geolocation.getCurrentPosition((position) => resolve({ position }), reject, {
        timeout: 20_000,
      });
    });
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: kinds.includes("camera"),
    audio: kinds.includes("microphone"),
  });
  return { stream };
}

/** The devices that aren't there; all of them when the browser can't say. */
async function missingDevices(kinds: PermissionKind[]): Promise<PermissionKind[]> {
  try {
    const found = (await navigator.mediaDevices.enumerateDevices()).map((d) => d.kind);
    const gone = kinds.filter(
      (k) => isMedia(k) && !found.includes(k === "camera" ? "videoinput" : "audioinput"),
    );
    return gone.length ? gone : kinds;
  } catch {
    return kinds;
  }
}

/** Reads a failed request: the error, what the API says now, and how long the visitor had. */
async function diagnose(
  kinds: PermissionKind[],
  error: unknown,
  answers: ReadonlyMap<PermissionKind, Answer>,
  ms: number,
): Promise<Statuses> {
  const { name = "", message = "", code } = Object(error ?? {}) as Partial<DOMException>;
  const result: Statuses = {};
  const mark = (status: AccessStatus, some = kinds) => {
    for (const k of some) result[k] = status;
  };
  for (const k of kinds) result[k] = fromAnswer(answers.get(k) ?? null);

  // Geolocation errors carry a code and no name.
  if (/^(NotAllowed|PermissionDenied|Security)Error$/.test(name) || (!name && code === 1)) {
    const open = kinds.filter((k) => answers.get(k) !== "granted");
    const shut = open.filter((k) => answers.get(k) === "denied");
    // The site is allowed and it was refused all the same: that is outside the browser.
    if (/system/i.test(message) || !open.length) mark("system");
    // No prompt, in a frame that can't read its policy: a tab of its own is the way out.
    else if (ms < INSTANT_MS && !framePolicy() && foreignFrame()) mark("frame", open);
    else if (shut.length) mark("blocked", shut);
    else {
      const seen = ms >= INSTANT_MS && open.every((k) => answers.get(k));
      mark(seen || /dismiss/i.test(message) ? "dismissed" : "blocked", open);
    }
  } else if (/^(NotFound|DevicesNotFound|Overconstrained)Error$/.test(name)) {
    mark("missing", await missingDevices(kinds));
  } else if (/^(NotReadable|TrackStart|Abort)Error$/.test(name)) {
    const named = kinds.filter((k) =>
      (k === "camera" ? /video|camera/i : /audio|microphone/i).test(message),
    );
    mark("busy", named.length ? named : kinds);
  } else mark(name === "NotSupportedError" ? "unsupported" : "failed");
  return result;
}

/** A framework-free store that asks for permissions, says what went wrong and watches for a fix. */
export function createPermission(options: PermissionOptions): PermissionStore {
  const kinds = [...options.permissions];
  const every = (status: AccessStatus): Statuses =>
    Object.fromEntries(kinds.map((k) => [k, status]));
  const store = createStore<AccessState>({
    status: "checking",
    permissions: every("checking"),
    prompting: false,
    retries: 0,
  });
  const answers = new Map<PermissionKind, Answer>();
  // Which start() is current; work begun under another one is dropped.
  let session = 0;
  let live = 0;
  let wanted = false;
  let running: Promise<void> | null = null;
  let position: GeolocationPosition | undefined;
  let unwatch: (() => void)[] = [];

  function commit(next: Statuses, extra: Partial<AccessState> = {}) {
    const old = store.get().permissions;
    store.set({
      status: ORDER.find((s) => kinds.some((k) => next[k] === s)) ?? "granted",
      permissions: kinds.some((k) => old[k] !== next[k]) ? next : old,
      prompting: false,
      retries: 0,
      ...extra,
    });
  }

  const blocked = () => /^(blocked|system)$/.test(store.get().status);

  async function query(kind: PermissionKind): Promise<Answer> {
    try {
      const found = await navigator.permissions.query({ name: apiName(kind) as PermissionName });
      if (live && !watched.has(kind)) {
        watched.add(kind);
        found.addEventListener("change", refresh);
        unwatch.push(() => found.removeEventListener("change", refresh));
      }
      return found.state;
    } catch {
      const own = kind === "notifications" && window.Notification?.permission;
      return own ? (own === "default" ? "prompt" : own) : null;
    }
  }
  const watched = new Set<PermissionKind>();
  const queryAll = () => Promise.all(kinds.map(query));

  /** Looks again without asking; only an answer that changed moves a status. */
  async function refresh() {
    const mine = live;
    const now = await queryAll();
    if (!mine || mine !== live || running) return;
    const { status, permissions, retries } = store.get();
    const next: Statuses = {};
    kinds.forEach((k, i) => {
      const answer = now[i] as Answer;
      const old = permissions[k] as AccessStatus;
      const changed = answer !== answers.get(k) && answer !== null;
      answers.set(k, answer);
      next[k] =
        (options.request ? null : obstacle(k)) ??
        // Granted stays granted: some browsers forget it as soon as the stream stops.
        (old === "checking" || (changed && old !== "granted") ? fromAnswer(answer) : old);
    });
    if (wanted && status !== "granted" && now.every((a) => a === "granted")) return run(true);
    const same = kinds.every((k) => next[k] === permissions[k]);
    commit(next, same ? { retries } : {});
  }

  /** `quiet` when access came back by itself: every permission is granted, so nothing prompts. */
  function run(quiet: boolean): Promise<void> {
    if (running) return running;
    const mine = go(quiet).finally(() => {
      if (running === mine) running = null;
    });
    running = mine;
    return mine;
  }

  async function go(quiet: boolean) {
    const mine = live;
    const { retries } = store.get();
    const stuck = blocked();
    const barred: Statuses = {};
    for (const k of kinds) {
      const why = options.request ? null : obstacle(k);
      if (why) barred[k] = why;
    }
    if (Object.keys(barred).length) return commit({ ...store.get().permissions, ...barred });

    if (!quiet) {
      wanted = true;
      const known = kinds.map((k) => answers.get(k));
      // After a block, a browser that can't say it is blocked most likely still is.
      const prompting = !stuck && known.some((a) => a !== "granted") && !known.includes("denied");
      commit(every("asking"), { prompting, retries });
    }

    // Notifications need the press's activation most. The stream comes last, so no camera runs
    // while something else is still refused.
    const groups = options.request
      ? [kinds]
      : [
          kinds.filter((k) => k === "notifications"),
          kinds.filter((k) => k === "location" && !position),
          kinds.filter(isMedia),
        ].filter((g) => g.length);
    let stream: MediaStream | undefined;
    const done: PermissionKind[] = [];
    for (const group of groups) {
      const began = Date.now();
      try {
        const got = await (options.request ?? ask)(group);
        stream = got?.stream;
        position = got?.position ?? position;
        done.push(...group);
      } catch (error) {
        const ms = Date.now() - began;
        const now = await queryAll();
        if (mine !== live) return;
        kinds.forEach((k, i) => {
          answers.set(k, now[i] as Answer);
        });
        const said = (error as { answer?: string } | undefined)?.answer;
        if (said === "denied") answers.set("notifications", said);
        const next: Statuses = {};
        for (const k of kinds) {
          next[k] =
            done.includes(k) || (k === "location" && position)
              ? "granted"
              : fromAnswer(answers.get(k) ?? null);
        }
        Object.assign(next, await diagnose(group, error, answers, ms));
        if (mine !== live) return;
        commit(next);
        if (stuck && blocked()) store.set({ retries: retries + (quiet ? 0 : 1) });
        return;
      }
      if (mine !== live) return stopTracks(stream);
    }

    wanted = false;
    const found = position;
    position = undefined;
    try {
      options.onGrant?.({
        permissions: [...kinds],
        takeStream() {
          const taken = stream;
          stream = undefined;
          return taken;
        },
        position: found,
      });
    } finally {
      stopTracks(stream);
      stream = undefined;
      commit(every("granted"));
    }
  }

  return {
    getState: store.get,
    subscribe: store.subscribe,
    start() {
      session += 1;
      live = session;
      // A request that was cut off by a stop never reports back.
      if (store.get().status === "asking") commit(every("checking"));
      const back = () => {
        if (document.visibilityState !== "hidden") void refresh();
      };
      window.addEventListener("focus", back);
      document.addEventListener("visibilitychange", back);
      void refresh();
      return () => {
        live = 0;
        running = null;
        wanted = false;
        window.removeEventListener("focus", back);
        document.removeEventListener("visibilitychange", back);
        for (const off of unwatch) off();
        unwatch = [];
        watched.clear();
      };
    },
    request: () => run(false),
    expect(on) {
      // After a request it is on already, and has just been answered.
      const look = on && !wanted;
      wanted = on;
      if (look) void refresh();
    },
  };
}
