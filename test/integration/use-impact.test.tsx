import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { type ImpactGroup, type UseImpactOptions, useImpact } from "../../src/impact";
import { apollo, issues, movable, people } from "../helpers/impact";

type Options = UseImpactOptions<typeof apollo>;
const options = (more: Partial<Options> = {}): Options => ({
  target: apollo,
  groups: [movable, people],
  onConfirm: vi.fn(),
  ...more,
});
const hook = (initialProps: Options, strict = false) =>
  renderHook((props: Options) => useImpact(props), {
    initialProps,
    wrapper: strict ? StrictMode : undefined,
  });

describe("useImpact", () => {
  it("has the same rules without the interface", async () => {
    const onConfirm = vi.fn();
    const { result } = hook(options({ ticks: true, phrase: "Apollo", onConfirm }));
    expect(result.current).toMatchObject({ status: "ready", left: 2, waiting: "choices" });
    act(() => result.current.choose("issues", "move", "cassini"));
    act(() => result.current.tick("people", true));
    expect(result.current).toMatchObject({ left: 0, waiting: "phrase" });
    await act(() => result.current.confirm());
    expect(onConfirm).not.toHaveBeenCalled();
    act(() => result.current.type("apollo"));
    await act(() => result.current.confirm());
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ choices: { issues: { option: "move", target: "cassini" } } }),
    );
    expect(result.current.status).toBe("done");
  });

  it("uses the latest handlers, and loads for a target and not for a function", async () => {
    const first = vi.fn(async (): Promise<ImpactGroup[]> => [issues]);
    const second = vi.fn(async (): Promise<ImpactGroup[]> => [people]);
    const [before, after] = [vi.fn(), vi.fn()];
    const { result, rerender } = hook(
      options({ groups: undefined, load: first, onConfirm: before }),
    );
    await act(async () => {});
    expect(result.current.groups).toEqual([issues]);
    rerender(options({ groups: undefined, load: second, onConfirm: after }));
    await act(async () => {});
    expect(second).not.toHaveBeenCalled();
    await act(() => result.current.confirm());
    expect([before, after].map((f) => f.mock.calls.length)).toEqual([0, 1]);
    rerender(options({ groups: undefined, load: second, target: { id: "b", name: "B" } }));
    await act(async () => {});
    expect(result.current.groups).toEqual([people]);
  });

  it("is idle while closed, and works under StrictMode", async () => {
    const load = vi.fn(async (): Promise<ImpactGroup[]> => [issues]);
    const { result, rerender } = hook(options({ groups: undefined, load, open: false }), true);
    expect(result.current.status).toBe("idle");
    expect(load).not.toHaveBeenCalled();
    rerender(options({ groups: undefined, load }));
    await act(async () => {});
    expect(load).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("ready");
    expect(result.current.waiting).toBeNull();
  });

  it("tries again and loads names", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([{ ...people, more: 1 }]);
    const loadMore = vi.fn(async () => ({ items: [{ id: "a", label: "Ada" }] }));
    const { result } = hook(options({ groups: undefined, load, loadMore }));
    await act(async () => {});
    expect(result.current).toMatchObject({ status: "unknown", error: new Error("offline") });
    await act(async () => result.current.retry());
    await act(() => result.current.more("people"));
    expect(result.current.pages.get("people")?.items).toEqual([{ id: "a", label: "Ada" }]);
  });
});
