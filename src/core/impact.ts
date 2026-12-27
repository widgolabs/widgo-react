import { createStore } from "./store";

export type ImpactTarget = { id: string; name: string };
export type ImpactEffect = "deleted" | "changed" | "loses-access" | "kept";
/** One text for every number, or one per plural form of the locale. */
export type ImpactPlural = string | Partial<Record<Intl.LDMLPluralRule, string>>;

export type ImpactItem = {
  id: string;
  label: string;
  detail?: string;
  href?: string;
  /** What hangs under this one, and goes with it. */
  children?: readonly ImpactItem[];
};

export type ImpactOption = {
  id: string;
  label: string;
  /** Where to, for an option like "Move to…". One of them has to be chosen with it. */
  targets?: readonly { id: string; label: string }[];
};

/** Where the next names start, as the host's backend counts them. */
export type ImpactCursor = string | number;

export type ImpactGroup = {
  id: string;
  /** `{count}` stands for the number: "{count} issues". */
  label: ImpactPlural;
  /** Default: the number of `items`, unless there are more. A group with 0 isn't shown. */
  count?: number;
  effect: ImpactEffect;
  /** What exactly happens, where the effect alone doesn't say. */
  note?: string;
  items?: readonly ImpactItem[];
  /** There are more names than `items`: the cursor for `loadMore`. */
  more?: ImpactCursor;
  /** Ways to deal with these first. One has to be chosen. */
  options?: readonly ImpactOption[];
  /** Nothing can be deleted until this is sorted out. */
  blocking?: { reason: string; href?: string; link?: string };
};

export type ImpactChoice = { option: string; target?: string };
export type ImpactDetails = {
  /** What was chosen, by the id of the group. */
  choices: { [group: string]: ImpactChoice };
  /** What this person was shown. */
  groups: readonly ImpactGroup[];
  /** False when it couldn't be loaded and `allowUnknown` let them go on. */
  known: boolean;
};
/** What `onConfirm` returns when the impact isn't what was shown: nothing was deleted. */
export type ImpactAnswer = { groups: readonly ImpactGroup[] };
export type ImpactMore = { items: readonly ImpactItem[]; more?: ImpactCursor };
export type ImpactPage = {
  status: "loading" | "ready" | "failed";
  items: readonly ImpactItem[];
  more?: ImpactCursor;
};

/** `unknown` is a `load` that failed, `failed` a deletion that did. */
export type ImpactStatus = "idle" | "loading" | "unknown" | "ready" | "busy" | "failed" | "done";
/** What has to happen before it can be confirmed. */
export type ImpactWait = "loading" | "unknown" | "blocked" | "choices" | "phrase" | "busy";

/** While `status` is `idle`, everything else is what is left of the last session. */
export type ImpactState = {
  /** Which session this is, counted from 1. */
  n: number;
  /** How often the impact has changed since it was first shown. */
  round: number;
  status: ImpactStatus;
  targets: readonly ImpactTarget[];
  groups: readonly ImpactGroup[];
  known: boolean;
  ticked: ReadonlySet<string>;
  choices: ReadonlyMap<string, ImpactChoice>;
  typed: string;
  pages: ReadonlyMap<string, ImpactPage>;
  /** The groups that came or changed with the last round. */
  fresh: ReadonlyMap<string, "new" | "updated">;
  /** How many groups still need a tick or a choice. */
  left: number;
  waiting: ImpactWait | null;
  error: unknown;
};

export type ImpactInput = {
  /** None while it is closed. */
  targets: readonly ImpactTarget[];
  groups?: readonly ImpactGroup[];
  /** Everything that isn't kept has to be ticked, or dealt with by a choice. */
  ticks?: boolean;
  /** What has to be typed. */
  phrase?: string;
  caseSensitive?: boolean;
  allowUnknown?: boolean;
};

type Signal = { signal: AbortSignal };
export type ImpactHandlers = {
  load?: (options: Signal) => Promise<readonly ImpactGroup[]> | readonly ImpactGroup[];
  loadMore?: (
    group: ImpactGroup,
    cursor: ImpactCursor,
    options: Signal,
  ) => Promise<ImpactMore> | ImpactMore;
  confirm: (
    details: ImpactDetails,
    // biome-ignore lint/suspicious/noConfusingVoidType: a callback that returns nothing is fine
  ) => ImpactAnswer | void | Promise<ImpactAnswer | void>;
};

export type ImpactStore = {
  getState(): ImpactState;
  subscribe(listener: () => void): () => void;
  /** Takes the host's latest input; does nothing unless its content changed. */
  update(input: ImpactInput): void;
  /** Ends the session, for an unmount. */
  stop(): void;
  tick(group: string, on: boolean): void;
  choose(group: string, option: string, target?: string): void;
  type(text: string): void;
  /** Loads the next names of a group. */
  more(group: string): Promise<void>;
  /** Loads the impact once more after that failed. */
  retry(): void;
  confirm(): Promise<void>;
};

/** Equal content. For plain data, which can't go round in a circle. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(a[k as never], b[k as never]))
  );
}

// NFKC also makes a no-break space a space. What can't be seen can't be asked for.
const plain = (text: string): string =>
  text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** Whether somebody typed the name, as a reader would judge it. */
export function sameName(name: string, typed: string, caseSensitive?: boolean): boolean {
  const [a, b] = [plain(name), plain(typed)];
  return a === b || (!caseSensitive && a.toLowerCase() === b.toLowerCase());
}

const idsOf = (targets: readonly ImpactTarget[]) => JSON.stringify(targets.map((t) => t.id));
/** Nothing of something is no consequence. */
const present = (groups: readonly ImpactGroup[]) =>
  groups.filter((g) => g.count !== 0 || g.blocking);

/** What every session starts with. Sets and maps are always replaced, so it is never written to. */
const BLANK = {
  round: 0,
  groups: [],
  known: false,
  ticked: new Set<string>(),
  choices: new Map<string, ImpactChoice>(),
  typed: "",
  pages: new Map<string, ImpactPage>(),
  fresh: new Map<string, "new" | "updated">(),
  error: undefined,
};

export function createImpact(handlers: ImpactHandlers): ImpactStore {
  const { get, set, subscribe } = createStore<ImpactState>({
    ...BLANK,
    n: 0,
    status: "idle",
    targets: [],
    left: 0,
    waiting: "loading",
  });
  let given: ImpactInput = { targets: [] };
  /** Groups the host passed during a deletion. */
  let held: readonly ImpactGroup[] | undefined;
  // One per session and per load. An answer that comes after its abort is dropped, so a host
  // that ignores the signal can't bring back another target's groups.
  let control = new AbortController();

  /** Every change goes through here, so what is missing always belongs to what is on show. */
  function put(patch: Partial<ImpactState>): void {
    const { status, groups, known, ticked, choices, typed } = { ...get(), ...patch };
    const { ticks, phrase, caseSensitive, allowUnknown } = given;
    const left = groups.filter(
      (g) =>
        !g.blocking &&
        (g.options?.length
          ? !choices.has(g.id)
          : ticks && g.effect !== "kept" && !ticked.has(g.id)),
    ).length;
    const waiting =
      status === "busy" || status === "done"
        ? "busy"
        : status === "idle" || status === "loading"
          ? "loading"
          : !known && !allowUnknown
            ? "unknown"
            : groups.some((g) => g.blocking)
              ? "blocked"
              : left
                ? "choices"
                : phrase && plain(phrase) && !sameName(phrase, typed, caseSensitive)
                  ? "phrase"
                  : null;
    set({ ...patch, left, waiting });
  }

  function renew(): AbortSignal {
    control.abort();
    control = new AbortController();
    return control.signal;
  }

  /** Puts groups on show, and asks again about what isn't as it was. */
  function show(next: readonly ImpactGroup[], patch?: Partial<ImpactState>): void {
    const was = get();
    const old = new Map(was.groups.map((g) => [g.id, g]));
    const fresh = new Map<string, "new" | "updated">();
    const [ticked, choices, pages] = [
      new Set(was.ticked),
      new Map(was.choices),
      new Map(was.pages),
    ];
    const groups = present(next).map((g) => {
      const before = old.get(g.id);
      // The very same object, so a row that has nothing new isn't rendered again.
      if (before && same(before, g)) return before;
      if (was.known) fresh.set(g.id, before ? "updated" : "new");
      ticked.delete(g.id);
      choices.delete(g.id);
      pages.delete(g.id);
      return g;
    });
    held = undefined;
    put({
      status: "ready",
      groups,
      known: true,
      round: was.status === "loading" ? 0 : was.round + 1,
      ticked,
      choices,
      pages,
      fresh,
      // It confirmed the list as it was.
      typed: "",
      error: undefined,
      ...patch,
    });
  }

  async function load(): Promise<void> {
    const signal = renew();
    put({ status: "loading", error: undefined });
    if (!handlers.load) return;
    try {
      const groups = await handlers.load({ signal });
      // Anything but a list throws here, and so counts as not known.
      if (!signal.aborted) show(groups);
    } catch (error) {
      if (!signal.aborted) put({ status: "unknown", error });
    }
  }

  function update(next: ImpactInput): void {
    const was = given;
    given = next;
    const { targets, groups } = next;
    if (idsOf(targets) !== idsOf(was.targets)) {
      renew();
      held = undefined;
      // The rest stays, for a panel that is still closing.
      if (!targets.length) {
        put({ status: "idle" });
        return;
      }
      put({ ...BLANK, n: get().n + 1, status: "loading", targets });
      if (groups) show(groups);
      else void load();
      return;
    }
    if (targets.length && groups && !same(groups, was.groups)) {
      if (get().status === "busy") held = groups;
      else if (get().status !== "done") {
        if (get().status === "loading") renew();
        show(groups);
      }
    }
    // Also when only the rules have changed, as what is missing depends on them.
    put(targets.length && !same(targets, get().targets) ? { targets } : {});
  }

  /** The group, while it can be dealt with. */
  const find = (id: string) =>
    /ready|failed/.test(get().status) ? get().groups.find((g) => g.id === id) : undefined;

  async function confirm(): Promise<void> {
    if (get().waiting) return;
    const { signal } = control;
    const { groups, choices, known } = get();
    put({ status: "busy", error: undefined });
    let error: unknown;
    try {
      // Through entries, never by assignment: "__proto__" is an id like any other.
      const details = { choices: Object.fromEntries(choices), groups, known };
      const answer = await handlers.confirm(details);
      if (signal.aborted) return;
      if (!answer?.groups) return put({ status: "done" });
      // The same as before: there is nothing new to look at, so it simply didn't work.
      if (!known || !same(present(answer.groups), groups)) return show(answer.groups);
    } catch (e) {
      if (signal.aborted) return;
      error = e;
    }
    if (held) show(held, { status: "failed", error });
    else put({ status: "failed", error });
  }

  async function more(id: string): Promise<void> {
    const group = get().groups.find((g) => g.id === id);
    const page = get().pages.get(id) ?? { items: group?.items ?? [], more: group?.more };
    const { loadMore } = handlers;
    if (!group || !loadMore || page.more == null) return;
    if ("status" in page && page.status === "loading") return;
    const { signal } = control;
    const loading: ImpactPage = { ...page, status: "loading" };
    const turn = (to: ImpactPage) => put({ pages: new Map(get().pages).set(id, to) });
    turn(loading);
    let next: ImpactPage;
    try {
      const answer = await loadMore(group, page.more, { signal });
      const seen = new Set(page.items.map((i) => i.id));
      const items = [...page.items, ...answer.items.filter((i) => !seen.has(i.id))];
      next = { status: "ready", items, more: answer.more };
    } catch {
      next = { ...page, status: "failed" };
    }
    // Still the page that asked: not another session's, nor that of a group that has changed.
    if (!signal.aborted && get().pages.get(id) === loading) turn(next);
  }

  return {
    getState: get,
    subscribe,
    update,
    stop: () => update({ targets: [] }),
    tick(id, on) {
      if (!find(id)) return;
      const ticked = new Set(get().ticked);
      if (on) ticked.add(id);
      else ticked.delete(id);
      put({ ticked });
    },
    choose(id, option, target) {
      const chosen = find(id)?.options?.find((o) => o.id === option);
      if (!chosen || (chosen.targets && !chosen.targets.some((t) => t.id === target))) return;
      const choice = chosen.targets ? { option, target } : { option };
      put({ choices: new Map(get().choices).set(id, choice) });
    },
    type(typed) {
      if (get().status !== "busy") put({ typed });
    },
    more,
    retry() {
      if (!get().known && /unknown|failed/.test(get().status)) void load();
    },
    confirm,
  };
}
