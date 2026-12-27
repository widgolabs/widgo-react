import { describe, expect, it, vi } from "vitest";
import {
  type ConflictAnswer,
  type ConflictInput,
  type ConflictStore,
  createConflict,
} from "../../src/core/conflict";

type Any = Record<string, unknown>;
const base = { name: "Ada", phone: "1", city: "Oslo", note: "Hi" };
const mine = { ...base, name: "Ada M", city: "Rome", note: "Hi there" };
const theirs = { ...base, name: "Ada T", phone: "2", city: "Bern" };
const input = (more: Partial<ConflictInput> = {}): ConflictInput => ({
  base,
  mine,
  theirs,
  keys: ["city", "name", "phone", "note"],
  ...more,
});
const keys = (store: ConflictStore) => store.getState().clashes.map((c) => c.key);
const picks = (store: ConflictStore) => Object.fromEntries(store.getState().picks);
const status = (store: ConflictStore) => store.getState().status;
const settled = (store: ConflictStore) => {
  store.choose("name", "mine");
  store.choose("city", "theirs");
};
/** A save the test finishes by hand. */
function slow() {
  const calls: {
    merged: Any | null;
    done: (answer?: ConflictAnswer) => Promise<void>;
    fail: (error: unknown) => Promise<void>;
  }[] = [];
  const onResolve = vi.fn(
    (merged: Any | null) =>
      new Promise<ConflictAnswer | undefined>((resolve, reject) => {
        // Two turns of the queue: the promise, then the store behind it.
        const after = async () => {
          await Promise.resolve();
          await Promise.resolve();
        };
        calls.push({
          merged,
          done: (answer) => {
            resolve(answer);
            return after();
          },
          fail: (error) => {
            reject(error);
            return after();
          },
        });
      }),
  );
  return { onResolve, calls };
}
const last = <T>(list: T[]): T => list[list.length - 1] as T;

describe("createConflict", () => {
  it("is idle without a newer version", () => {
    const store = createConflict(input({ theirs: undefined }), vi.fn());
    expect(store.getState()).toMatchObject({ status: "idle", ask: false, clashes: [], n: 0 });
  });

  it("merges, and lists the clashes in the order of the fields", () => {
    const store = createConflict(input(), vi.fn());
    expect(keys(store)).toEqual(["city", "name"]);
    expect(store.getState()).toMatchObject({
      status: "open",
      ask: true,
      n: 1,
      round: 0,
      deleted: false,
      combined: [
        { key: "phone", from: "theirs" },
        { key: "note", from: "mine" },
      ],
    });
    expect(picks(store)).toEqual({});
  });

  it("keeps theirs for a clash nobody can be shown, and hands it over by name", async () => {
    const onResolve = vi.fn();
    const store = createConflict(input({ keys: ["city"] }), onResolve);
    expect(keys(store)).toEqual(["city"]);
    store.choose("city", "mine");
    await store.resolve();
    const [merged, details] = onResolve.mock.calls[0] as [Any, Any];
    expect(merged).toEqual({ name: "Ada T", phone: "2", city: "Rome", note: "Hi there" });
    expect(details.unlisted).toEqual([
      { key: "name", base: "Ada", mine: "Ada M", theirs: "Ada T" },
    ]);
  });

  it("has no question when nothing clashes", () => {
    const store = createConflict(input({ mine: base }), vi.fn());
    expect(store.getState()).toMatchObject({ status: "open", ask: false, clashes: [] });
    expect(store.result().merged).toEqual(theirs);
  });

  it("selects nothing, unless a side is preferred", () => {
    expect(picks(createConflict(input({ prefer: "mine" }), vi.fn()))).toEqual({
      city: "mine",
      name: "mine",
    });
  });
});

describe("choosing", () => {
  it("applies the choices, and says where each came from", () => {
    const store = createConflict(input(), vi.fn());
    store.choose("name", "mine");
    store.write("city", "Bern and Rome");
    expect(store.result()).toEqual({
      merged: { name: "Ada M", phone: "2", city: "Bern and Rome", note: "Hi there" },
      details: {
        choices: {
          name: { from: "mine", value: "Ada M" },
          city: { from: "other", value: "Bern and Rome" },
        },
        combined: store.getState().combined,
        unlisted: [],
        deleted: false,
      },
    });
  });

  it("takes a key away when the chosen side has removed it", () => {
    const { city: _, ...without } = mine;
    const store = createConflict(input({ mine: without }), vi.fn());
    store.choose("city", "mine");
    expect("city" in (store.result().merged as Any)).toBe(false);
    store.choose("city", "theirs");
    expect((store.result().merged as Any).city).toBe("Bern");
  });

  it("starts a third version from mine and keeps it when another side is tried", () => {
    const store = createConflict(input(), vi.fn());
    store.choose("name", "other");
    expect(store.getState().drafts.get("name")).toBe("Ada M");
    store.write("name", "Ada MT");
    store.choose("name", "theirs");
    store.choose("name", "other");
    expect(store.getState().drafts.get("name")).toBe("Ada MT");
  });

  it("chooses one side of everything, in one go", () => {
    const store = createConflict(input(), vi.fn());
    const listener = vi.fn();
    store.subscribe(listener);
    store.chooseAll("theirs");
    expect(picks(store)).toEqual({ city: "theirs", name: "theirs" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("ignores a key that doesn't clash, and a choice that is made already", () => {
    const store = createConflict(input(), vi.fn());
    store.choose("name", "mine");
    const listener = vi.fn();
    store.subscribe(listener);
    store.choose("name", "mine");
    store.choose("phone", "mine");
    store.write("phone", "3");
    expect(listener).not.toHaveBeenCalled();
  });

  it("copes with a clash on __proto__", () => {
    const odd = (v: number) => JSON.parse(`{"__proto__":${v}}`) as Any;
    const store = createConflict(
      { base: {}, mine: odd(1), theirs: odd(2), keys: ["__proto__"] },
      vi.fn(),
    );
    store.choose("__proto__", "mine");
    const { merged, details } = store.result();
    expect(Object.entries(merged as Any)).toEqual([["__proto__", 1]]);
    expect(Object.keys(details.choices)).toEqual(["__proto__"]);
  });
});

describe("saving", () => {
  it("doesn't save with choices left", async () => {
    const onResolve = vi.fn();
    const store = createConflict(input(), onResolve);
    store.choose("name", "mine");
    await store.resolve();
    expect(onResolve).not.toHaveBeenCalled();
    expect(status(store)).toBe("open");
  });

  it("waits for the promise, and doesn't save twice", async () => {
    const { onResolve, calls } = slow();
    const store = createConflict(input(), onResolve);
    settled(store);
    void store.resolve();
    void store.resolve();
    expect(status(store)).toBe("saving");
    expect(onResolve).toHaveBeenCalledTimes(1);
    // The choices are being saved: they can't change under it.
    store.choose("name", "theirs");
    store.write("name", "x");
    store.chooseAll("mine");
    expect(picks(store)).toEqual({ name: "mine", city: "theirs" });
    await last(calls).done();
    expect(status(store)).toBe("done");
    void store.resolve();
    expect(onResolve).toHaveBeenCalledTimes(1);
  });

  it("keeps the choices when it fails, and can try again", async () => {
    const { onResolve, calls } = slow();
    const store = createConflict(input(), onResolve);
    settled(store);
    void store.resolve();
    const error = new Error("offline");
    await last(calls).fail(error);
    expect(store.getState()).toMatchObject({ status: "failed", error });
    expect(picks(store)).toEqual({ name: "mine", city: "theirs" });
    void store.resolve();
    expect(store.getState()).toMatchObject({ status: "saving", error: undefined });
    await last(calls).done();
    expect(status(store)).toBe("done");
  });

  it("treats a thrown error like a rejected promise", async () => {
    const store = createConflict(input({ prefer: "mine" }), () => {
      throw new Error("no");
    });
    await store.resolve();
    expect(status(store)).toBe("failed");
  });

  it("still says it failed when something else the host passes changes", async () => {
    const { onResolve, calls } = slow();
    const store = createConflict(input({ prefer: "mine" }), onResolve);
    void store.resolve();
    // One change during the save, and one after it.
    store.update(input({ prefer: "mine", author: "Sam" }));
    const error = new Error("offline");
    await last(calls).fail(error);
    expect(store.getState()).toMatchObject({ status: "failed", error, author: "Sam" });
    store.update(input({ author: "Sam" }));
    expect(store.getState()).toMatchObject({ status: "failed", error });
    // A newer version is news of its own.
    store.update(input({ theirs: { ...theirs, name: "Ada X" } }));
    expect(store.getState()).toMatchObject({ status: "open", error: undefined });
  });

  it("asks for help when saving without a question fails", async () => {
    const store = createConflict(input({ mine: base }), () => Promise.reject(new Error("no")));
    await store.resolve();
    expect(store.getState()).toMatchObject({ status: "failed", ask: true });
  });

  it("ignores an answer that comes after the conflict is gone", async () => {
    const { onResolve, calls } = slow();
    const store = createConflict(input({ prefer: "mine" }), onResolve);
    void store.resolve();
    store.update(input({ theirs: undefined, prefer: "mine" }));
    expect(status(store)).toBe("idle");
    await last(calls).done({ theirs: { ...theirs, name: "late" } });
    expect(status(store)).toBe("idle");

    // The same for a failure, with the next conflict open by then.
    store.update(input({ prefer: "mine" }));
    void store.resolve();
    store.update(input({ theirs: undefined }));
    store.update(input());
    await last(calls).fail(new Error("late"));
    expect(store.getState()).toMatchObject({ status: "open", n: 3 });
  });
});

describe("a newer version", () => {
  const newer = { ...theirs, name: "Ada X" };

  it("from the save's answer: merges again and keeps every choice that still applies", async () => {
    const { onResolve, calls } = slow();
    const store = createConflict(input({ author: "Sam", at: 1 }), onResolve);
    settled(store);
    void store.resolve();
    await last(calls).done({ theirs: newer, author: "Kim" });
    expect(store.getState()).toMatchObject({
      status: "open",
      round: 1,
      n: 1,
      fresh: ["name"],
      author: "Kim",
      // Sam's time isn't Kim's.
      at: undefined,
    });
    expect(picks(store)).toEqual({ city: "theirs" });
  });

  it("isn't undone by the older prop the host still passes", async () => {
    const { onResolve, calls } = slow();
    const store = createConflict(input(), onResolve);
    settled(store);
    void store.resolve();
    await last(calls).done({ theirs: newer });
    store.update(input());
    expect(store.getState().clashes[1]?.theirs).toBe("Ada X");
    // Not even when something else changes with it.
    store.update(input({ mine: { ...mine, note: "Hello" } }));
    expect(store.getState().clashes[1]?.theirs).toBe("Ada X");
    // A prop that moves on wins again.
    store.update(input({ theirs: { ...theirs, name: "Ada Y" } }));
    expect(store.getState().clashes[1]?.theirs).toBe("Ada Y");
  });

  it("counts as a failure when it is the version we already had", async () => {
    // Merging it again would change nothing, and with autoResolve go round for ever.
    const store = createConflict(input({ prefer: "mine" }), async () => ({
      theirs: { ...theirs },
    }));
    await store.resolve();
    expect(status(store)).toBe("failed");
  });

  it("from the prop: keeps what was typed even where the field is open again", () => {
    const store = createConflict(input(), vi.fn());
    store.write("name", "Both");
    store.choose("city", "mine");
    store.update(input({ theirs: newer }));
    expect(store.getState()).toMatchObject({ round: 1, fresh: ["name"] });
    expect(picks(store)).toEqual({ city: "mine" });
    expect(store.getState().drafts.get("name")).toBe("Both");
  });

  it("names only what is new, not what was open before", () => {
    const store = createConflict(input(), vi.fn());
    store.update(input({ theirs: { ...theirs, note: "Bye" } }));
    expect(keys(store)).toEqual(["city", "name", "note"]);
    expect(store.getState().fresh).toEqual(["note"]);
  });

  it("stays, once asked, when the newer version leaves no clash", () => {
    const store = createConflict(input(), vi.fn());
    store.update(input({ theirs: { ...base, phone: "2" } }));
    expect(store.getState()).toMatchObject({ ask: true, clashes: [], round: 1, fresh: [] });
  });

  it("selects the preferred side of a new clash", () => {
    const store = createConflict(input({ prefer: "theirs" }), vi.fn());
    store.update(input({ prefer: "theirs", theirs: newer }));
    expect(picks(store)).toEqual({ city: "theirs", name: "theirs" });
  });

  it("asks again when mine moved, without calling it new", () => {
    const store = createConflict(input(), vi.fn());
    settled(store);
    store.update(input({ mine: { ...mine, name: "Ada MM" } }));
    expect(picks(store)).toEqual({ city: "theirs" });
    expect(store.getState()).toMatchObject({ round: 0, fresh: [] });
  });

  it("waits while a save runs, and is dropped if that succeeds", async () => {
    const { onResolve, calls } = slow();
    const store = createConflict(input({ prefer: "mine" }), onResolve);
    void store.resolve();
    store.update(input({ prefer: "mine", theirs: newer }));
    expect(store.getState()).toMatchObject({ status: "saving", round: 0 });
    await last(calls).fail(new Error("no"));
    expect(store.getState()).toMatchObject({ status: "open", round: 1, fresh: ["name"] });

    void store.resolve();
    store.update(input({ prefer: "mine", theirs: { ...newer, city: "Lima" } }));
    await last(calls).done();
    expect(status(store)).toBe("done");
  });

  it("merges against what was passed during the save when the answer is newer", async () => {
    const { onResolve, calls } = slow();
    const store = createConflict(input({ prefer: "mine" }), onResolve);
    void store.resolve();
    store.update(input({ prefer: "mine", mine: { ...mine, note: "Hello" } }));
    await last(calls).done({ theirs: newer });
    expect((store.result().merged as Any).note).toBe("Hello");
  });
});

describe("one merge per change", () => {
  it("doesn't merge for equal content in new objects", () => {
    const store = createConflict(input({ at: new Date(1) }), vi.fn());
    const listener = vi.fn();
    store.subscribe(listener);
    // A merge makes new lists, so the same state means there was none.
    const before = store.getState();
    for (let i = 0; i < 3; i++) {
      store.update(
        input({ base: { ...base }, mine: { ...mine }, theirs: { ...theirs }, at: new Date(1) }),
      );
    }
    expect(store.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    store.update(input({ at: new Date(2) }));
    expect(store.getState().at).toEqual(new Date(2));
  });
});

describe("after the save", () => {
  it("stays done while the host still passes the version that was settled", async () => {
    const store = createConflict(input({ prefer: "mine" }), vi.fn());
    await store.resolve();
    // The host takes the merged record over before it drops `theirs`: merging those two would
    // look like somebody undid it all.
    const saved = store.result().merged as Any;
    store.update(input({ base: saved, mine: saved }));
    expect(status(store)).toBe("done");
  });

  it("opens the next conflict when a newer version comes", async () => {
    const store = createConflict(input({ prefer: "mine" }), vi.fn());
    store.write("name", "Old draft");
    await store.resolve();
    store.update(input({ theirs: { ...theirs, name: "Ada Z" } }));
    expect(store.getState()).toMatchObject({ status: "open", n: 2, round: 0, fresh: [] });
    expect(picks(store)).toEqual({});
    expect(store.getState().drafts.size).toBe(0);
  });
});

describe("deleted by somebody else", () => {
  it("lists what this person had changed, with no fields to settle", () => {
    const store = createConflict(input({ theirs: null }), vi.fn());
    expect(store.getState()).toMatchObject({ deleted: true, ask: true, clashes: [] });
    expect(store.getState().combined.map((c) => c.key)).toEqual(["name", "city", "note"]);
  });

  it("keeps mine or accepts it, and does neither unless told which", async () => {
    const onResolve = vi.fn();
    const store = createConflict(input({ theirs: null }), onResolve);
    await store.resolve();
    expect(onResolve).not.toHaveBeenCalled();
    await store.resolve("mine");
    expect(onResolve).toHaveBeenLastCalledWith(mine, expect.objectContaining({ deleted: true }));

    const other = createConflict(input({ theirs: null }), onResolve);
    await other.resolve("theirs");
    expect(onResolve).toHaveBeenLastCalledWith(null, expect.objectContaining({ deleted: true }));
  });

  it("can turn into a clash, and back", () => {
    const store = createConflict(input(), vi.fn());
    store.update(input({ theirs: null }));
    expect(store.getState()).toMatchObject({ deleted: true, round: 1, n: 1 });
    store.update(input());
    expect(store.getState()).toMatchObject({ deleted: false, round: 2 });
    expect(keys(store)).toEqual(["city", "name"]);
  });
});
