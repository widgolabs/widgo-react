import { type Clash, type Combined, mergeRecords, same } from "./conflict-merge";
import { createStore } from "./store";

type Bag = Record<string, unknown>;
export type ConflictSide = "mine" | "theirs";
/** `other` is a value the person wrote instead of either. */
export type ConflictPick = ConflictSide | "other";
export type ConflictTime = Date | number | string;

export type ConflictInput = {
  base?: Bag | null;
  mine: Bag;
  /** The version saved now: null when it was deleted, undefined when there is no conflict. */
  theirs?: Bag | null;
  /** The fields that can be shown, in order. */
  keys: readonly string[];
  prefer?: ConflictSide;
  author?: string;
  at?: ConflictTime;
};

/** What `onResolve` returns when the record changed once more: the version that is saved now. */
export type ConflictAnswer<T extends object = Bag> = {
  theirs: T | null;
  author?: string;
  at?: ConflictTime;
};

export type ConflictDetails<T extends object = Bag> = {
  /** The clashes settled so far. */
  choices: { [K in keyof T & string]?: { from: ConflictPick; value: unknown } };
  /** Merged without asking. */
  combined: readonly Combined<T>[];
  /** Clashes on keys without a field: nobody was asked, and the merged record holds theirs. */
  unlisted: readonly Clash<T>[];
  /** The other person deleted the record. */
  deleted: boolean;
};

export type ConflictStatus = "idle" | "open" | "saving" | "failed" | "done";

/** While `status` is `idle`, everything else is what is left of the last conflict. */
export type ConflictState = {
  /** Which conflict this is, counted from 1. */
  n: number;
  /** How often the other version has changed since it opened. */
  round: number;
  status: ConflictStatus;
  /** Somebody has to look at this one. Stays on until it is over. */
  ask: boolean;
  deleted: boolean;
  clashes: readonly Clash[];
  unlisted: readonly Clash[];
  combined: readonly Combined[];
  /** The merge before any choice. */
  merged: Bag;
  picks: ReadonlyMap<string, ConflictPick>;
  /** What was written for a field, kept while another side is tried. */
  drafts: ReadonlyMap<string, string>;
  /** The clashes that came or moved with the last round. */
  fresh: readonly string[];
  error: unknown;
  author?: string;
  at?: ConflictTime;
};

export type ConflictResult = { merged: Bag | null; details: ConflictDetails };

export type ConflictStore = {
  getState(): ConflictState;
  subscribe(listener: () => void): () => void;
  /** Takes the host's latest input; does nothing unless its content changed. */
  update(input: ConflictInput): void;
  choose(key: string, pick: ConflictPick): void;
  write(key: string, text: string): void;
  chooseAll(side: ConflictSide): void;
  /** The record as chosen so far. */
  result(): ConflictResult;
  /** Saves once nothing is left to choose. For a deleted record, `side` is the answer. */
  resolve(side?: ConflictSide): Promise<void>;
};

export function createConflict(
  first: ConflictInput,
  onResolve: (
    merged: Bag | null,
    details: ConflictDetails,
    // biome-ignore lint/suspicious/noConfusingVoidType: a callback that returns nothing is fine
  ) => ConflictAnswer | void | Promise<ConflictAnswer | void>,
): ConflictStore {
  const { get, set, subscribe } = createStore<ConflictState>({
    n: 0,
    round: 0,
    status: "idle",
    ask: false,
    deleted: false,
    clashes: [],
    unlisted: [],
    combined: [],
    merged: {},
    picks: new Map(),
    drafts: new Map(),
    fresh: [],
    error: undefined,
  });
  /** What the host passed last, and what the merge on show was made from. */
  let given = first;
  let current = first;
  /** `current.theirs` came with an answer, so the host's prop is behind. */
  let answered = false;
  let held: ConflictInput | null = null;
  // Goes up when a save starts or a conflict ends; a late answer to an older one is dropped.
  let run = 0;

  function load(input: ConflictInput): void {
    const { base, mine, theirs, keys, prefer, author, at } = input;
    const was = get();
    const moved = !same(theirs, current.theirs);
    current = input;
    held = null;
    if (theirs === undefined) {
      run++;
      // The rest stays, for a panel that is still closing.
      set({ status: "idle", ask: false });
      return;
    }
    const again = !/idle|done/.test(was.status);
    // Only a newer version makes a save that didn't work old news.
    const failed = !moved && was.status === "failed";
    const deleted = theirs === null;
    // Against a deleted record, what this person changed is all there is to tell.
    const { merged, clashes, combined } = deleted
      ? mergeRecords({ base: base ?? {}, mine, theirs: base ?? {} })
      : mergeRecords({ base, mine, theirs });
    const listed = keys.flatMap((k) => clashes.find((c) => c.key === k) ?? []);
    const picks = new Map<string, ConflictPick>();
    const fresh: string[] = [];
    for (const c of listed) {
      const old = again && was.clashes.find((o) => o.key === c.key);
      // A choice was between these two values, and stands only between these two.
      const still = old && same(old.mine, c.mine) && same(old.theirs, c.theirs);
      const pick = (still && was.picks.get(c.key)) || prefer;
      if (pick) picks.set(c.key, pick);
      if (!still) fresh.push(c.key);
    }
    set({
      n: again ? was.n : was.n + 1,
      round: again ? was.round + +moved : 0,
      status: failed ? "failed" : "open",
      ask: (again && was.ask) || deleted || listed.length > 0,
      deleted,
      clashes: listed,
      unlisted: clashes.filter((c) => !listed.includes(c)),
      combined,
      merged,
      picks,
      drafts: again ? was.drafts : new Map(),
      fresh: !again ? [] : moved ? fresh : was.fresh,
      error: failed ? was.error : undefined,
      author,
      at,
    });
  }

  const settling = () => /open|failed/.test(get().status);
  /** The clash on `key`, while it can be settled. */
  const open = (key: string) => settling() && get().clashes.find((c) => c.key === key);

  function choose(key: string, pick: ConflictPick): void {
    const clash = open(key);
    const { picks, drafts } = get();
    if (!clash || picks.get(key) === pick) return;
    if (pick === "other" && !drafts.has(key)) write(key, String(clash.mine ?? ""));
    else set({ picks: new Map(picks).set(key, pick) });
  }
  function write(key: string, text: string): void {
    const { picks, drafts } = get();
    if (!open(key)) return;
    set({ picks: new Map(picks).set(key, "other"), drafts: new Map(drafts).set(key, text) });
  }

  function result(): ConflictResult {
    const { merged, clashes, picks, drafts, combined, unlisted, deleted } = get();
    // Through a map and entries, never by assignment: "__proto__" is a key like any other.
    const record = new Map(Object.entries(merged));
    const choices: [string, { from: ConflictPick; value: unknown }][] = [];
    for (const { key, mine, theirs } of clashes) {
      const from = picks.get(key);
      if (!from) continue;
      const value = from === "other" ? drafts.get(key) : from === "mine" ? mine : theirs;
      choices.push([key, { from, value }]);
      if (value === undefined) record.delete(key);
      else record.set(key, value);
    }
    return {
      merged: Object.fromEntries(record),
      details: { choices: Object.fromEntries(choices), combined, unlisted, deleted },
    };
  }

  async function resolve(side?: ConflictSide): Promise<void> {
    const { clashes, picks, deleted } = get();
    if (!settling() || picks.size < clashes.length || (deleted && !side)) return;
    const id = ++run;
    const { merged, details } = result();
    set({ status: "saving", error: undefined });
    let error: unknown;
    try {
      const answer = await onResolve(deleted && side === "theirs" ? null : merged, details);
      if (id !== run) return;
      if (!answer || answer.theirs === undefined) {
        held = null;
        return set({ status: "done" });
      }
      // The version we merged with already: nothing to merge, so the save simply didn't work.
      if (!same(answer.theirs, current.theirs)) {
        const { theirs, author, at } = answer;
        answered = true;
        return load({ ...(held ?? current), theirs, author, at });
      }
    } catch (e) {
      if (id !== run) return;
      error = e;
    }
    set({ status: "failed", error, ask: true });
    if (held) load(held);
  }

  load(first);
  return {
    getState: get,
    subscribe,
    update(next) {
      if (same(next, given)) return;
      const moved = !same(next.theirs, given.theirs);
      given = next;
      if (moved) answered = false;
      // The host may take the saved record over before it drops the version it was merged with.
      else if (get().status === "done") return;
      const { theirs, author, at } = current;
      const input = answered ? { ...next, theirs, author, at } : next;
      if (get().status === "saving" && input.theirs !== undefined) held = input;
      else load(input);
    },
    choose,
    write,
    chooseAll(side) {
      if (settling()) set({ picks: new Map(get().clashes.map((c) => [c.key, side])) });
    },
    result,
    resolve,
  };
}
