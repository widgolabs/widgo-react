import {
  cloneElement,
  type ForwardRefExoticComponent,
  forwardRef,
  isValidElement,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefAttributes,
  useMemo,
} from "react";

type AnyProps = Record<string, unknown>;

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

function mergeProps(slot: AnyProps, child: AnyProps): AnyProps {
  const merged: AnyProps = { ...slot, ...child };
  for (const key of Object.keys(slot)) {
    const a = slot[key];
    const b = child[key];
    if (/^on[A-Z]/.test(key) && typeof a === "function" && typeof b === "function") {
      merged[key] = (event: { defaultPrevented?: boolean }) => {
        b(event);
        if (!event?.defaultPrevented) a(event);
      };
    } else if (key === "className") {
      merged[key] = [a, b].filter(Boolean).join(" ") || undefined;
    } else if (key === "style" && a && b) {
      merged[key] = { ...(a as object), ...(b as object) };
    }
  }
  return merged;
}

export type SlotProps = { children?: ReactNode } & AnyProps;

/** Renders its single child with the slot's props merged in; the engine behind `asChild`. */
// forwardRef rather than ref-as-prop: React 18 drops `ref` on plain function components.
export const Slot: ForwardRefExoticComponent<SlotProps & RefAttributes<HTMLElement>> = forwardRef<
  HTMLElement,
  SlotProps
>(function Slot({ children, ...props }, ref) {
  const child = isValidElement(children)
    ? (children as ReactElement<AnyProps> & { ref?: Ref<HTMLElement> })
    : null;
  // React 19 keeps the ref in props; React 18 keeps it on the element.
  const childRef = child
    ? ((child.props.ref as Ref<HTMLElement> | undefined) ?? child.ref)
    : undefined;
  // A fresh callback ref each render would detach and reattach every ref on each commit.
  const composed = useComposedRefs(ref, childRef);
  if (!child) return null;
  return cloneElement(child, { ...mergeProps(props, child.props), ref: composed } as AnyProps);
});
