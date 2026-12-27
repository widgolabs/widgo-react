import {
  type ForwardRefExoticComponent,
  forwardRef,
  type RefAttributes,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { holds, type ShelfStore, shelfStore } from "../core/shelf";
import { rectOf, shelfDrag } from "../core/shelf-drag";
import { Icon } from "../react/icons";
import { useComposedRefs } from "../react/shared/refs";
import { defaultShelfLabels } from "./labels";
import { flag } from "./thumbs";
import type { KeepButtonProps, ShelfItemProps } from "./types";

const BOOKMARK = "M7 3h10a2 2 0 0 1 2 2v16l-7-5-7 5V5a2 2 0 0 1 2-2Z";
const no = () => false;

// A boolean snapshot, so keeping one item re-renders that card and not the whole grid.
const useKept = (store: ShelfStore, id: string): boolean =>
  useSyncExternalStore(store.subscribe, () => holds(store.getState().items, id), no);

/** Makes what is inside draggable to the shelf: at once with a mouse, after a hold on touch. */
export const ShelfItem: ForwardRefExoticComponent<ShelfItemProps & RefAttributes<HTMLDivElement>> =
  forwardRef<HTMLDivElement, ShelfItemProps>(function ShelfItem(
    { item, storageKey, onPointerDown, ...rest },
    ref,
  ) {
    const store = shelfStore(storageKey);
    const drag = shelfDrag(store);
    const kept = useKept(store, item.id);
    const away = useSyncExternalStore(
      drag.subscribe,
      () => {
        const s = drag.getState();
        return s?.entry.id === item.id && s.phase !== "land";
      },
      no,
    );
    const node = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      const el = node.current as HTMLDivElement;
      // iOS only honours a listener that isn't passive and was there when the touch started, so it
      // is always on and only holds the page still during a drag.
      const onTouchMove = (e: Event) => {
        if (e.cancelable && drag.getState()?.phase === "drag") e.preventDefault();
      };
      // The browser's own image and link dragging would end the pointer events.
      const onDragStart = (e: Event) => e.preventDefault();
      el.addEventListener("touchmove", onTouchMove, { passive: false });
      el.addEventListener("dragstart", onDragStart);
      return () => {
        el.removeEventListener("touchmove", onTouchMove);
        el.removeEventListener("dragstart", onDragStart);
      };
    }, [drag]);

    return (
      <div
        {...rest}
        ref={useComposedRefs(ref, node)}
        data-widgo-sh-item=""
        data-kept={flag(kept)}
        data-dragging={flag(away)}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          if (!e.defaultPrevented) drag.press(e.nativeEvent, e.currentTarget, item);
        }}
      />
    );
  });

/** Everything a drag does, with a click or a key: keeps its item, or lets go of it again. */
export const KeepButton: ForwardRefExoticComponent<
  KeepButtonProps & RefAttributes<HTMLButtonElement>
> = forwardRef<HTMLButtonElement, KeepButtonProps>(function KeepButton(
  { item, storageKey, labels: own, unstyled = false, onClick, children, ...rest },
  ref,
) {
  const store = shelfStore(storageKey);
  const kept = useKept(store, item.id);
  const labels = { ...defaultShelfLabels, ...own };
  return (
    <button
      type="button"
      aria-pressed={kept}
      {...rest}
      ref={ref}
      data-widgo-sh-keep=""
      data-styled={unstyled ? "false" : "true"}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented) return;
        if (kept) return store.remove(item.id);
        const from = e.currentTarget.closest("[data-widgo-sh-item]") ?? e.currentTarget;
        // A click without a count is a key press, and those don't wait for a picture to arrive.
        if (store.add(item) === "added" && e.detail) shelfDrag(store).fly(item, rectOf(from));
      }}
    >
      {children ?? (
        <>
          <Icon d={BOOKMARK} size={16} />
          {kept ? labels.kept : labels.keep} <span data-widgo-sr="">{item.title}</span>
        </>
      )}
    </button>
  );
});
