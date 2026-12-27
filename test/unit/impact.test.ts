import { describe, expect, it, vi } from "vitest";
import {
  createImpact,
  type ImpactAnswer,
  type ImpactGroup,
  type ImpactHandlers,
  type ImpactInput,
  type ImpactPage,
  type ImpactStore,
  sameName,
} from "../../src/core/impact";

const issues: ImpactGroup = {
  id: "issues",
  label: "{count} issues",
  count: 30,
  effect: "deleted",
  more: "p1",
};
const people: ImpactGroup = {
  id: "people",
  label: "{count} people",
  count: 2,
  effect: "loses-access",
  items: [
    { id: "a", label: "Ada" },
    { id: "b", label: "Bo" },
  ],
};
const invoices: ImpactGroup = { id: "invoices", label: "Invoices", effect: "kept" };
const move: ImpactGroup = {
  ...issues,
  options: [
    { id: "delete", label: "Delete them" },
    { id: "move", label: "Move to", targets: [{ id: "borealis", label: "Borealis" }] },
  ],
};
const groups = [issues, people, invoices];
const apollo = { id: "apollo", name: "Apollo" };

const input = (more: Partial<ImpactInput> = {}): ImpactInput => ({ targets: [apollo], ...more });

type Call<A, T> = {
  args: A;
  signal: AbortSignal;
  done(v: T): Promise<void>;
  fail(): Promise<void>;
};
/** Two turns of the queue: the promise, then the store behind it. */
const settle = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
/** A handler the test finishes by hand. */
function slow<T>() {
  const calls: Call<unknown[], T>[] = [];
  const fn = vi.fn(
    (...args: unknown[]) =>
      new Promise<T>((resolve, reject) => {
        const last = args[args.length - 1] as { signal?: AbortSignal };
        calls.push({
          args,
          signal: last?.signal as AbortSignal,
          done: (v) => {
            resolve(v);
            return settle();
          },
          fail: () => {
            reject(new Error("offline"));
            return settle();
          },
        });
      }),
  );
  return { fn, calls };
}
const at = <T>(list: T[], i: number): T => list[i] as T;

/** A store with everything ready, opened. */
function open(more: Partial<ImpactInput> = {}, handlers: Partial<ImpactHandlers> = {}) {
  const confirm = vi.fn();
  const store = createImpact({ confirm, ...handlers });
  store.update(input({ groups, ...more }));
  return { store, confirm };
}
const status = (s: ImpactStore) => s.getState().status;
const waiting = (s: ImpactStore) => s.getState().waiting;

describe("a session", () => {
  it("is idle until there is a target, and again when it is gone", () => {
    const load = vi.fn();
    const store = createImpact({ load, confirm: vi.fn() });
    expect(store.getState()).toMatchObject({ status: "idle", n: 0, groups: [] });
    store.update(input({ targets: [], groups }));
    expect(status(store)).toBe("idle");
    store.update(input({ groups }));
    expect(store.getState()).toMatchObject({ status: "ready", n: 1, known: true, waiting: null });
    store.update(input({ targets: [], groups }));
    // What was on show stays, for a panel that is still closing.
    expect(store.getState()).toMatchObject({ status: "idle", groups, targets: [apollo] });
    expect(load).not.toHaveBeenCalled();
  });

  it("starts empty each time", () => {
    const { store } = open({ ticks: true, phrase: "Apollo", groups: [move, people] });
    store.tick("people", true);
    store.choose("issues", "delete");
    store.type("Apollo");
    store.update(input({ targets: [] }));
    store.update(input({ ticks: true, phrase: "Apollo", groups: [move, people] }));
    const { ticked, choices, typed, n } = store.getState();
    expect([ticked.size, choices.size, typed, n]).toEqual([0, 0, "", 2]);
  });

  it("starts over for another target, and not for a new name or a new object", () => {
    const { store } = open({ ticks: true });
    store.tick("people", true);
    store.update(input({ ticks: true, groups: [...groups], targets: [{ ...apollo }] }));
    store.update(input({ ticks: true, groups, targets: [{ ...apollo, name: "Apollo 11" }] }));
    expect(store.getState()).toMatchObject({ n: 1, targets: [{ name: "Apollo 11" }] });
    expect(store.getState().ticked.has("people")).toBe(true);
    store.update(input({ ticks: true, groups, targets: [{ id: "b", name: "Borealis" }] }));
    expect(store.getState().n).toBe(2);
    expect(store.getState().ticked.size).toBe(0);
  });

  it("tells ids apart whatever is in them", () => {
    const { store } = open({
      targets: [
        { id: "a,b", name: "" },
        { id: "c", name: "" },
      ],
    });
    store.update(
      input({
        groups,
        targets: [
          { id: "a", name: "" },
          { id: "b,c", name: "" },
        ],
      }),
    );
    expect(store.getState().n).toBe(2);
  });

  it("tells nobody about a render with equal content", () => {
    const { store } = open();
    const listener = vi.fn();
    store.subscribe(listener);
    store.update(input({ targets: [{ ...apollo }], groups: JSON.parse(JSON.stringify(groups)) }));
    expect(listener).not.toHaveBeenCalled();
  });

  it("leaves out what isn't there, unless that blocks", () => {
    const none = { ...people, id: "none", count: 0 };
    const stuck = { ...none, id: "stuck", blocking: { reason: "Payouts are running" } };
    const { store } = open({ groups: [none, stuck, invoices] });
    expect(store.getState().groups.map((g) => g.id)).toEqual(["stuck", "invoices"]);
  });

  it("is fine with no groups at all", async () => {
    const { store, confirm } = open({ groups: [], ticks: true });
    expect(waiting(store)).toBe(null);
    await store.confirm();
    expect(confirm).toHaveBeenCalledWith({ choices: {}, groups: [], known: true });
  });
});

describe("loading", () => {
  it("loads once per session, and waits", async () => {
    const { fn, calls } = slow<ImpactGroup[]>();
    const confirm = vi.fn();
    const store = createImpact({ load: fn, confirm });
    store.update(input());
    store.update(input());
    store.update(input({ targets: [{ ...apollo }] }));
    expect(store.getState()).toMatchObject({ status: "loading", waiting: "loading", known: false });
    await store.confirm();
    expect(confirm).not.toHaveBeenCalled();
    await at(calls, 0).done(groups);
    expect(store.getState()).toMatchObject({ status: "ready", known: true, round: 0, groups });
    expect(store.getState().fresh.size).toBe(0);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("drops the late answer of the target before", async () => {
    const { fn, calls } = slow<ImpactGroup[]>();
    const store = createImpact({ load: fn, confirm: vi.fn() });
    store.update(input());
    store.update(input({ targets: [{ id: "b", name: "Borealis" }] }));
    store.update(input({ targets: [{ id: "c", name: "Cassini" }] }));
    expect(calls.map((c) => c.signal.aborted)).toEqual([true, true, false]);
    await at(calls, 2).done([invoices]);
    await at(calls, 0).done(groups);
    await at(calls, 1).fail();
    expect(store.getState()).toMatchObject({ status: "ready", groups: [invoices] });
  });

  it("aborts when it closes, and ignores the answer", async () => {
    const { fn, calls } = slow<ImpactGroup[]>();
    const store = createImpact({ load: fn, confirm: vi.fn() });
    store.update(input());
    store.stop();
    expect(at(calls, 0).signal.aborted).toBe(true);
    await at(calls, 0).done(groups);
    expect(store.getState()).toMatchObject({ status: "idle", groups: [] });
    // As StrictMode does it: gone, and back with the same input.
    store.update(input());
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("says when it failed, and tries again", async () => {
    const { fn, calls } = slow<ImpactGroup[]>();
    const store = createImpact({ load: fn, confirm: vi.fn() });
    store.update(input());
    await at(calls, 0).fail();
    expect(store.getState()).toMatchObject({
      status: "unknown",
      waiting: "unknown",
      error: new Error("offline"),
    });
    store.retry();
    expect(store.getState()).toMatchObject({ status: "loading", error: undefined });
    store.retry();
    expect(fn).toHaveBeenCalledTimes(2);
    await at(calls, 1).done(groups);
    expect(waiting(store)).toBe(null);
    store.retry();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("takes a load that throws at once, or answers nonsense, as a failure", async () => {
    for (const load of [
      () => {
        throw new Error("no");
      },
      () => ({ message: "Not found" }),
      () => undefined,
    ]) {
      const store = createImpact({ load: load as never, confirm: vi.fn() });
      store.update(input());
      await settle();
      expect(status(store)).toBe("unknown");
    }
  });

  it("lets go of the unknown only if the host said so", async () => {
    const load = vi.fn().mockRejectedValue(new Error("offline"));
    const confirm = vi.fn();
    const store = createImpact({ load, confirm });
    store.update(input());
    await settle();
    await store.confirm();
    expect(confirm).not.toHaveBeenCalled();
    store.update(input({ allowUnknown: true }));
    expect(waiting(store)).toBe(null);
    await store.confirm();
    expect(confirm).toHaveBeenCalledWith({ choices: {}, groups: [], known: false });
  });

  it("waits for groups the host loads itself, and prefers them to load", async () => {
    const { fn, calls } = slow<ImpactGroup[]>();
    const alone = createImpact({ confirm: vi.fn() });
    alone.update(input());
    expect(waiting(alone)).toBe("loading");
    alone.update(input({ groups }));
    expect(alone.getState()).toMatchObject({ status: "ready", round: 0, groups });

    const store = createImpact({ load: fn, confirm: vi.fn() });
    store.update(input());
    store.update(input({ groups }));
    expect(at(calls, 0).signal.aborted).toBe(true);
    await at(calls, 0).done([invoices]);
    expect(store.getState().groups).toEqual(groups);
  });
});

describe("dealing with it", () => {
  it("waits for a tick on everything that isn't kept", () => {
    const { store } = open({ ticks: true });
    expect(store.getState()).toMatchObject({ left: 2, waiting: "choices" });
    store.tick("issues", true);
    store.tick("people", true);
    expect(store.getState()).toMatchObject({ left: 0, waiting: null });
    store.tick("people", false);
    expect(store.getState().left).toBe(1);
  });

  it("asks for no ticks otherwise", () => {
    expect(open().store.getState().left).toBe(0);
  });

  it("chooses nothing by itself, and takes a choice as the tick", async () => {
    const { store, confirm } = open({ groups: [move], ticks: true });
    expect(store.getState()).toMatchObject({ left: 1, waiting: "choices" });
    expect(store.getState().choices.size).toBe(0);
    store.choose("issues", "move", "borealis");
    expect(waiting(store)).toBe(null);
    await store.confirm();
    expect(confirm).toHaveBeenCalledWith({
      choices: { issues: { option: "move", target: "borealis" } },
      groups: [move],
      known: true,
    });
  });

  it("takes only what was offered", () => {
    const { store } = open({ groups: [move, people] });
    store.choose("issues", "burn");
    store.choose("issues", "move");
    store.choose("issues", "move", "atlantis");
    store.choose("people", "delete");
    store.choose("nobody", "delete");
    store.tick("nobody", true);
    expect(store.getState().choices.size).toBe(0);
    expect(store.getState().ticked.size).toBe(0);
    store.choose("issues", "delete", "borealis");
    expect(store.getState().choices.get("issues")).toEqual({ option: "delete" });
  });

  it("can't go on while something blocks", async () => {
    const stuck = { ...people, blocking: { reason: "Ada owns it" } };
    const { store, confirm } = open({ groups: [stuck, move] });
    expect(waiting(store)).toBe("blocked");
    store.choose("issues", "delete");
    expect(waiting(store)).toBe("blocked");
    await store.confirm();
    expect(confirm).not.toHaveBeenCalled();
    store.update(input({ groups: [people, move] }));
    expect(waiting(store)).toBe(null);
  });

  it("treats __proto__ and constructor as ordinary ids", async () => {
    const ids = ["__proto__", "constructor", "toString"];
    const list = ids.map((id) => ({ ...move, id }));
    const { store, confirm } = open({ groups: list });
    for (const id of ids) store.choose(id, "delete");
    await store.confirm();
    const { choices } = at(at(confirm.mock.calls, 0), 0) as { choices: object };
    expect(Object.keys(choices)).toEqual(ids);
    expect(Object.getPrototypeOf(choices)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).option).toBeUndefined();
  });
});

describe("typing the name", () => {
  it("waits for it", () => {
    const { store } = open({ phrase: "Apollo" });
    expect(waiting(store)).toBe("phrase");
    store.type("Apol");
    expect(waiting(store)).toBe("phrase");
    store.type(" apollo ");
    expect(waiting(store)).toBe(null);
    store.update(input({ groups, phrase: "Apollo", caseSensitive: true }));
    expect(waiting(store)).toBe("phrase");
  });

  it("comes last, after the choices", () => {
    const { store } = open({ phrase: "Apollo", groups: [move] });
    expect(waiting(store)).toBe("choices");
  });

  it("asks for nothing when there is nothing that can be typed", () => {
    expect(waiting(open({ phrase: " ​" }).store)).toBe(null);
  });

  it("compares as people read", () => {
    const equal: [string, string][] = [
      ["Apollo", "  apollo\n"],
      ["My  big project", "my big project"],
      ["Café", "Café"],
      ["Zero​width", "zerowidth"],
      ["‏مشروع", "مشروع"],
      ["ﬁle", "file"],
      ["İstanbul", "İSTANBUL"],
    ];
    for (const [a, b] of equal) expect(sameName(a, b), a).toBe(true);
    for (const [a, b] of [
      ["Apollo", "Apolo"],
      ["Apollo", ""],
      ["a b", "ab"],
    ] as const) {
      expect(sameName(a, b), a).toBe(false);
    }
    expect(sameName("Apollo", "apollo", true)).toBe(false);
    expect(sameName("Apollo", " Apollo ", true)).toBe(true);
  });
});

describe("confirming", () => {
  it("runs once, however often it is pressed", async () => {
    const { fn, calls } = slow<undefined>();
    const { store } = open({}, { confirm: fn as never });
    void store.confirm();
    void store.confirm();
    expect(store.getState()).toMatchObject({ status: "busy", waiting: "busy" });
    await at(calls, 0).done(undefined);
    expect(store.getState()).toMatchObject({ status: "done", waiting: "busy" });
    await store.confirm();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("changes nothing while it runs", () => {
    const { store } = open(
      { groups: [move, people], ticks: true, phrase: "x" },
      { confirm: () => new Promise(() => {}) },
    );
    store.choose("issues", "delete");
    store.tick("people", true);
    store.type("x");
    void store.confirm();
    store.choose("issues", "move", "borealis");
    store.tick("people", false);
    store.type("y");
    const { choices, ticked, typed } = store.getState();
    expect([choices.get("issues")?.option, ticked.size, typed]).toEqual(["delete", 1, "x"]);
  });

  it("keeps everything when it fails, also when it throws at once", async () => {
    const confirm = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("no");
      })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);
    const { store } = open({ groups: [move], phrase: "Apollo" }, { confirm });
    store.choose("issues", "delete");
    store.type("Apollo");
    for (const message of ["no", "offline"]) {
      await store.confirm();
      expect(store.getState()).toMatchObject({
        status: "failed",
        waiting: null,
        typed: "Apollo",
        error: new Error(message),
      });
      expect(store.getState().choices.get("issues")).toEqual({ option: "delete" });
    }
    await store.confirm();
    expect(store.getState()).toMatchObject({ status: "done", error: undefined });
  });

  it("ignores the answer once the session is over", async () => {
    const { fn, calls } = slow<ImpactAnswer | undefined>();
    const { store } = open({}, { confirm: fn as never });
    void store.confirm();
    store.stop();
    await at(calls, 0).done({ groups: [invoices] });
    expect(store.getState()).toMatchObject({ status: "idle", groups });
    store.update(input({ groups }));
    void store.confirm();
    store.update(input({ groups, targets: [{ id: "b", name: "Borealis" }] }));
    await at(calls, 1).fail();
    expect(status(store)).toBe("ready");
  });
});

describe("a changed impact", () => {
  const more = { ...issues, count: 45 };
  const files: ImpactGroup = { id: "files", label: "{count} files", count: 3, effect: "deleted" };

  it("shows what is new and asks again about that alone", async () => {
    const confirm = vi.fn().mockResolvedValueOnce({ groups: [more, people, files] });
    const { store } = open(
      { groups: [issues, people], ticks: true, phrase: "Apollo" },
      { confirm },
    );
    store.tick("issues", true);
    store.tick("people", true);
    store.type("Apollo");
    await store.confirm();
    const state = store.getState();
    expect(state).toMatchObject({ status: "ready", round: 1, left: 2, typed: "" });
    expect([...state.fresh]).toEqual([
      ["issues", "updated"],
      ["files", "new"],
    ]);
    expect([...state.ticked]).toEqual(["people"]);
  });

  it("asks again for a choice made about something else", async () => {
    const confirm = vi.fn().mockResolvedValueOnce({ groups: [{ ...move, count: 45 }] });
    const { store } = open({ groups: [move] }, { confirm });
    store.choose("issues", "delete");
    await store.confirm();
    expect(store.getState()).toMatchObject({ waiting: "choices", left: 1 });
  });

  it("takes the same groups again for a failure", async () => {
    const confirm = vi.fn(async () => ({ groups: JSON.parse(JSON.stringify(groups)) }));
    const { store } = open({}, { confirm });
    await store.confirm();
    expect(store.getState()).toMatchObject({ status: "failed", round: 0, waiting: null });
  });

  it("knows the impact after all, when the server tells it", async () => {
    const confirm = vi.fn().mockResolvedValueOnce({ groups: [files] });
    const store = createImpact({ load: () => Promise.reject(new Error("offline")), confirm });
    store.update(input({ allowUnknown: true }));
    await settle();
    await store.confirm();
    expect(store.getState()).toMatchObject({ status: "ready", known: true, groups: [files] });
  });

  it("goes back to not knowing when deleting blind failed", async () => {
    const confirm = vi.fn().mockRejectedValue(new Error("offline"));
    const store = createImpact({ load: () => Promise.reject(new Error("offline")), confirm });
    store.update(input({ allowUnknown: true }));
    await settle();
    await store.confirm();
    expect(store.getState()).toMatchObject({ status: "failed", known: false, waiting: null });
    store.retry();
    expect(status(store)).toBe("loading");
  });

  it("follows the prop, and isn't undone by the same prop again", async () => {
    const confirm = vi.fn().mockResolvedValueOnce({ groups: [more] });
    const { store } = open({ groups: [issues] }, { confirm });
    store.update(input({ groups: [issues, files] }));
    expect(store.getState()).toMatchObject({ round: 1, groups: [issues, files] });
    await store.confirm();
    store.update(input({ groups: [{ ...issues }, files] }));
    expect(store.getState()).toMatchObject({ round: 2, groups: [more] });
  });

  it("keeps the very same object for a group that is as it was", () => {
    const { store } = open();
    store.update(input({ groups: [{ ...issues, count: 45 }, { ...people }, { ...invoices }] }));
    expect(store.getState().groups[1]).toBe(people);
    expect(store.getState().groups[2]).toBe(invoices);
  });

  it("holds a prop that changes during a deletion until its end", async () => {
    const { fn, calls } = slow<undefined>();
    const { store } = open({ groups: [issues] }, { confirm: fn as never });
    void store.confirm();
    store.update(input({ groups: [issues, files] }));
    expect(store.getState()).toMatchObject({ status: "busy", groups: [issues] });
    await at(calls, 0).fail();
    expect(store.getState()).toMatchObject({
      status: "failed",
      groups: [issues, files],
      error: new Error("offline"),
    });
    void store.confirm();
    store.update(input({ groups: [issues] }));
    await at(calls, 1).done(undefined);
    expect(store.getState()).toMatchObject({ status: "done", groups: [issues, files] });
  });

  it("compares nested content, both ways", () => {
    const deep = (label: string, extra = {}): ImpactGroup => ({
      ...people,
      items: [{ id: "a", label: "Ada", children: [{ id: "x", label, ...extra }] }],
    });
    const { store } = open({ groups: [deep("One")] });
    store.update(input({ groups: [deep("One")] }));
    expect(store.getState().round).toBe(0);
    store.update(input({ groups: [deep("Two")] }));
    expect(store.getState().round).toBe(1);
    store.update(input({ groups: [deep("Two", { detail: "x" })] }));
    expect(store.getState().round).toBe(2);
    store.update(input({ groups: [deep("Two")] }));
    expect(store.getState().round).toBe(3);
  });
});

describe("names", () => {
  const page = (store: ImpactStore) => store.getState().pages.get("issues") as ImpactPage;
  const item = (id: string) => ({ id, label: id });

  it("loads page after page with the cursor of the one before", async () => {
    const { fn, calls } = slow<{ items: { id: string; label: string }[]; more?: string }>();
    const { store } = open({}, { loadMore: fn as never });
    void store.more("issues");
    void store.more("issues");
    expect(page(store)).toMatchObject({ status: "loading", items: [] });
    await at(calls, 0).done({ items: [item("1"), item("2")], more: "p2" });
    void store.more("issues");
    // A list that moved in between repeats a name; a list with two of one key breaks React.
    await at(calls, 1).done({ items: [item("2"), item("3")] });
    expect(page(store)).toMatchObject({ status: "ready", more: undefined });
    expect(page(store).items.map((i) => i.id)).toEqual(["1", "2", "3"]);
    await store.more("issues");
    expect(calls.map((c) => c.args[1])).toEqual(["p1", "p2"]);
    expect(calls[0]?.args[0]).toEqual(issues);
  });

  it("does nothing for a group without more, an unknown one, or without loadMore", async () => {
    const loadMore = vi.fn();
    const { store } = open({}, { loadMore });
    await store.more("people");
    await store.more("nobody");
    await open().store.more("issues");
    expect(loadMore).not.toHaveBeenCalled();
  });

  it("keeps the names it has when the next ones fail", async () => {
    const { fn, calls } = slow<{ items: unknown[] }>();
    const { store } = open(
      { groups: [{ ...issues, items: [item("1")] }] },
      { loadMore: fn as never },
    );
    void store.more("issues");
    await at(calls, 0).fail();
    expect(page(store)).toMatchObject({ status: "failed", items: [item("1")], more: "p1" });
    void store.more("issues");
    await at(calls, 1).done({ items: [item("2")] });
    expect(page(store).items).toHaveLength(2);
  });

  it("aborts and forgets them when it closes, and drops them for a changed group", async () => {
    const { fn, calls } = slow<{ items: unknown[] }>();
    const { store } = open({}, { loadMore: fn as never });
    void store.more("issues");
    store.update(input({ groups: [{ ...issues, count: 31 }] }));
    await at(calls, 0).done({ items: [item("1")] });
    expect(store.getState().pages.size).toBe(0);
    void store.more("issues");
    store.stop();
    expect(at(calls, 1).signal.aborted).toBe(true);
    await at(calls, 1).fail();
    expect(page(store).status).toBe("loading");
  });

  it("copes with 10,000 names and 2,000 groups", () => {
    const items = Array.from({ length: 10_000 }, (_, i) => item(String(i)));
    const many = Array.from({ length: 2000 }, (_, i) => ({ ...people, id: `g${i}`, items: [] }));
    const { store } = open({ groups: [{ ...people, items }, ...many] });
    const start = performance.now();
    store.update(input({ groups: [{ ...people, items: items.map((i) => ({ ...i })) }, ...many] }));
    expect(performance.now() - start).toBeLessThan(500);
    expect(store.getState().round).toBe(0);
  });
});
