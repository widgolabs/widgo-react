import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import * as api from "../../src/conflict";
import { type ConflictField, type UseConflictOptions, useConflict } from "../../src/conflict";

type Contact = { name: string; phone: string; city: string };
const base: Contact = { name: "Ada", phone: "1", city: "Oslo" };
const mine: Contact = { ...base, name: "Ada M", phone: "2" };
const theirs: Contact = { ...base, name: "Ada T", city: "Bern" };
const fields: ConflictField<Contact>[] = [
  { key: "name", label: "Name" },
  { key: "phone", label: "Phone" },
  { key: "city", label: "City" },
];
type Options = UseConflictOptions<Contact>;
const options = (more: Partial<Options> = {}): Options => ({
  base,
  mine,
  theirs,
  fields,
  onResolve: vi.fn(),
  ...more,
});
const hook = (initialProps: Options, strict = false) =>
  renderHook((props: Options) => useConflict(props), {
    initialProps,
    wrapper: strict ? StrictMode : undefined,
  });

describe("@widgo/react/conflict", () => {
  it("exports the component, the hook and the plain merge", () => {
    expect(Object.keys(api).sort()).toEqual(["Conflict", "mergeRecords", "useConflict"]);
  });
});

describe("useConflict", () => {
  it("has the merge on the first render", () => {
    const { result } = hook(options());
    expect(result.current).toMatchObject({
      status: "open",
      left: 1,
      merged: { name: "Ada T", phone: "2", city: "Bern" },
      combined: [
        { key: "phone", from: "mine" },
        { key: "city", from: "theirs" },
      ],
      unlisted: [],
      deleted: false,
    });
    expect(result.current.clashes).toEqual([
      { key: "name", base: "Ada", mine: "Ada M", theirs: "Ada T" },
    ]);
  });

  it("is empty while there is no conflict, before and after one", () => {
    const empty = { status: "idle", clashes: [], combined: [], left: 0, merged: null };
    const { result, rerender } = hook(options({ theirs: undefined }));
    expect(result.current).toMatchObject(empty);
    rerender(options());
    expect(result.current.left).toBe(1);
    rerender(options({ theirs: undefined }));
    expect(result.current).toMatchObject(empty);
  });

  it("settles and saves", async () => {
    const onResolve = vi.fn();
    const { result } = hook(options({ onResolve }));
    act(() => result.current.choose("name", "mine"));
    expect(result.current).toMatchObject({ left: 0, merged: { name: "Ada M" } });
    act(() => result.current.write("name", "Ada MT"));
    expect(result.current.drafts.get("name")).toBe("Ada MT");
    act(() => result.current.chooseAll("theirs"));
    expect(result.current.picks.get("name")).toBe("theirs");
    await act(() => result.current.resolve());
    expect(onResolve).toHaveBeenCalledWith(
      { name: "Ada T", phone: "2", city: "Bern" },
      expect.objectContaining({ choices: { name: { from: "theirs", value: "Ada T" } } }),
    );
    expect(result.current.status).toBe("done");
  });

  it("uses the latest onResolve", async () => {
    const [first, second] = [vi.fn(), vi.fn()];
    const { result, rerender } = hook(options({ onResolve: first, prefer: "mine" }));
    rerender(options({ onResolve: second, prefer: "mine" }));
    await act(() => result.current.resolve());
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("keeps its choices through a render with new objects of the same content", () => {
    const { result, rerender } = hook(options());
    act(() => result.current.choose("name", "mine"));
    const { clashes } = result.current;
    rerender(
      options({ base: { ...base }, mine: { ...mine }, theirs: { ...theirs }, fields: [...fields] }),
    );
    expect(result.current.clashes).toBe(clashes);
    expect(result.current.left).toBe(0);
  });
});

describe("autoResolve", () => {
  const free = { mine: { ...base, phone: "2" } };

  it("does nothing by itself when nothing clashes", async () => {
    const onResolve = vi.fn();
    const { result } = hook(options({ ...free, onResolve }));
    await act(async () => {});
    expect(result.current).toMatchObject({ status: "open", left: 0, clashes: [] });
    expect(onResolve).not.toHaveBeenCalled();
  });

  it("saves at once when asked to, and only once under StrictMode", async () => {
    const onResolve = vi.fn();
    const { result } = hook(options({ ...free, onResolve, autoResolve: true }), true);
    await act(async () => {});
    expect(onResolve).toHaveBeenCalledTimes(1);
    expect(onResolve.mock.calls[0]?.[0]).toEqual({ name: "Ada T", phone: "2", city: "Bern" });
    expect(result.current.status).toBe("done");
  });

  it("never answers a real clash or a deletion", async () => {
    const onResolve = vi.fn();
    const { rerender } = hook(options({ onResolve, autoResolve: true, prefer: "mine" }));
    await act(async () => {});
    rerender(options({ onResolve, autoResolve: true, theirs: null }));
    await act(async () => {});
    expect(onResolve).not.toHaveBeenCalled();
  });

  it("doesn't save from under someone who has been asked already", async () => {
    const onResolve = vi.fn();
    const { rerender, result } = hook(options({ onResolve, autoResolve: true }));
    rerender(options({ onResolve, autoResolve: true, theirs: { ...base, city: "Bern" } }));
    await act(async () => {});
    expect(result.current).toMatchObject({ status: "open", left: 0 });
    expect(onResolve).not.toHaveBeenCalled();
  });

  it("goes on by itself when the answer is a newer version without a clash", async () => {
    const onResolve = vi
      .fn()
      .mockResolvedValueOnce({ theirs: { ...theirs, city: "Rome" } })
      .mockResolvedValueOnce(undefined);
    hook(options({ ...free, onResolve, autoResolve: true }));
    await act(async () => {});
    expect(onResolve.mock.calls.map(([m]) => m.city)).toEqual(["Bern", "Rome"]);
  });

  it("stops at the first failure", async () => {
    const onResolve = vi.fn().mockRejectedValue(new Error("offline"));
    const { result } = hook(options({ ...free, onResolve, autoResolve: true }));
    await act(async () => {});
    expect(onResolve).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ status: "failed", error: new Error("offline") });
  });
});
