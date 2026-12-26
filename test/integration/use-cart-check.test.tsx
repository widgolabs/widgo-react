import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import * as api from "../../src/cart";
import { type UseCartCheckOptions, useCartCheck } from "../../src/cart";
import { before, later, loaves, now } from "../helpers/cart";

const options = (more: Partial<UseCartCheckOptions> = {}): UseCartCheckOptions => ({
  before,
  now,
  onConfirm: vi.fn(),
  ...more,
});
const hook = (initialProps: UseCartCheckOptions, strict = false) =>
  renderHook((props: UseCartCheckOptions) => useCartCheck(props), {
    initialProps,
    wrapper: strict ? StrictMode : undefined,
  });

describe("@widgo/react/cart", () => {
  it("exports the component, the hook, the plain comparison and the money format", () => {
    expect(Object.keys(api).sort()).toEqual([
      "CartCheck",
      "compareCart",
      "formatMoney",
      "useCartCheck",
    ]);
  });
});

describe("useCartCheck", () => {
  it("has the comparison on the first render", () => {
    const { result } = hook(options());
    expect(result.current).toMatchObject({
      status: "open",
      left: 4,
      currency: "EUR",
      was: "EUR",
      empty: false,
      total: { status: "ready", value: 2745, before: 3444, difference: -699 },
    });
    expect(result.current.rows).toHaveLength(6);
    expect(result.current.changes.map((r) => r.kinds)).toEqual([
      ["up"],
      ["gone"],
      ["fewer"],
      ["down"],
      ["up"],
    ]);
  });

  it("says when nothing changed, before and after something did", () => {
    const idle = { status: "idle", rows: [], changes: [], fresh: [], left: 0, empty: false };
    const { result, rerender } = hook(options({ now: undefined }));
    expect(result.current).toMatchObject(idle);
    rerender(options({ now: before }));
    expect(result.current).toMatchObject(idle);
    rerender(options());
    expect(result.current.left).toBe(4);
    rerender(options({ now: before }));
    expect(result.current).toMatchObject(idle);
    expect(result.current.picks.size).toBe(0);
    expect(result.current.total).toEqual({ status: "unknown" });
  });

  it("settles and confirms", async () => {
    const onConfirm = vi.fn();
    const { result } = hook(options({ onConfirm, replacements: () => loaves }));
    act(() => result.current.acceptAll());
    expect(result.current.left).toBe(1);
    act(() => result.current.offer("0:bread"));
    const [spelt] = result.current.offers.get("0:bread")?.lines ?? [];
    act(() => result.current.choose("0:bread", spelt));
    expect(result.current).toMatchObject({ left: 0, total: { value: 3195 } });
    expect(result.current.result().swapped).toHaveLength(1);
    await act(() => result.current.confirm());
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ total: 3195 }));
    expect(result.current.status).toBe("done");
  });

  it("uses the latest handlers", async () => {
    const [first, second] = [vi.fn(), vi.fn()];
    const cheaper = { now: { ...before, lines: before.lines.map((l) => ({ ...l, price: 1 })) } };
    const { result, rerender } = hook(options({ ...cheaper, onConfirm: first }));
    rerender(options({ ...cheaper, onConfirm: second }));
    await act(() => result.current.confirm());
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("keeps its choices through a render with new objects of the same content", () => {
    const { result, rerender } = hook(options());
    act(() => result.current.choose("0:milk", "accept"));
    const { changes, picks } = result.current;
    rerender(options({ before: structuredClone(before), now: structuredClone(now) }));
    expect(result.current.changes).toBe(changes);
    expect(result.current.picks).toBe(picks);
  });

  it("asks the host for the total once it has mounted, and drops the request on unmount", async () => {
    const signals: AbortSignal[] = [];
    const getTotal = vi.fn((_: unknown, { signal }: { signal: AbortSignal }) => {
      signals.push(signal);
      return new Promise<number>(() => {});
    });
    const { result, unmount } = hook(options({ getTotal }), true);
    expect(result.current.total.status).toBe("pending");
    // StrictMode mounts twice; only the last request is still wanted.
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
    unmount();
    expect(signals.every((s) => s.aborted)).toBe(true);
  });

  it("compares again when the shop's cart changes", () => {
    const { result, rerender } = hook(options());
    act(() => result.current.acceptAll());
    rerender(options({ now: later({ milk: { price: 259 } }) }));
    expect(result.current.fresh).toEqual(["0:milk"]);
    expect(result.current.left).toBe(2);
  });
});
