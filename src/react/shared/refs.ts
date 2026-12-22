import { type Ref, useMemo } from "react";

function setRef<T>(ref: Ref<T> | undefined, node: T | null): void {
  if (typeof ref === "function") ref(node);
  else if (ref) (ref as { current: T | null }).current = node;
}

export function composeRefs<T>(...refs: (Ref<T> | undefined)[]): (node: T | null) => void {
  return (node) => {
    for (const r of refs) setRef(r, node);
  };
}

/** A stable callback ref feeding both refs; the second is always a `useRef` object or similar. */
export function useComposedRefs<T>(
  a: Ref<T> | undefined,
  b: Ref<T> | undefined,
): (node: T | null) => void {
  return useMemo(() => composeRefs(a, b), [a, b]);
}
