# Onboarding checklist widget — implementation plan

**Goal:** ship `@widgo/react/checklist`: a framework-free progress and dismissal
tracker and one `<Checklist>` component, with a standalone `checklist.css`.

**Design:** `docs/design/2026-12-22-checklist-design.md` (decided; build it as
written, anti-goals included).

## Global constraints

- Zero runtime dependencies; React peers only. No `innerHTML`.
- `index` (14 518 B), `feedback` (4 628 B), `consent` (3 635 B) and
  `changelog` (4 732 B) must not grow. Checked with `pnpm build && pnpm size`
  before and after.
- The checklist entry imports only `src/core/{store,disclosure,checklist}`,
  `src/react/shared/*` and `src/react/icons`; types only from
  `src/react/context`. Nothing from `slot.tsx`, the chat or another widget.
  Checked in the built chunks.
- CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual rules under
  `[data-styled="true"]`, reduced motion, print and forced colors.
- Test first; coverage ≥ 90 % lines/functions/statements, ≥ 85 % branches.

## File map

| File                          | Responsibility                                                 |
| ----------------------------- | -------------------------------------------------------------- |
| `src/core/checklist.ts`       | `checklistProgress`, `checklistTracker(key)`: dismissed, done. |
| `src/checklist/types.ts`      | Public component types.                                        |
| `src/checklist/labels.ts`     | `defaultChecklistLabels`, `fill` for `{name}` templates.       |
| `src/checklist/progress.tsx`  | Bar, ring and count, as a progressbar or as the pill's mirror. |
| `src/checklist/steps.tsx`     | The step list in `list`, `accordion`, `split`; safe actions.   |
| `src/checklist/checklist.tsx` | `Checklist`: placements, pill, dismiss, complete, announce.    |
| `src/checklist/index.tsx`     | Entry barrel.                                                  |
| `src/checklist.css`           | Standalone stylesheet.                                         |

## Interfaces

```ts
type ChecklistItem = { done: boolean; optional?: boolean };
type ChecklistCount = { done: number; total: number; complete: boolean };
function checklistProgress(steps: readonly ChecklistItem[]): ChecklistCount;
// complete: at least one counted step, and every counted step done.

type ChecklistRecord = { readonly dismissed: boolean; readonly completed: boolean };
interface ChecklistTracker {
  getState(): ChecklistRecord;
  subscribe(listener: () => void): () => void;
  dismiss(): void;
  /** Records completion; true only the first time for this key. */
  complete(): boolean;
}
function checklistTracker(storageKey?: string | null): ChecklistTracker; // one per key
```

Storage is `localStorage[key] = {"d":bool,"c":bool}`, read through on every
read; blocked storage or a failed write keeps the record in memory; `null`
and the server get a fresh memory-only tracker. The component reads it with
`useSyncExternalStore` and a server snapshot of "dismissed", so nothing
renders before hydration and a dismissed checklist never flashes.

Split and accordion share one DOM (each step a heading button with
`aria-expanded` over its body; one step expanded at a time). `split` lays
the buttons and the open body side by side with a grid, and a container
query on the panel turns it back into the accordion under 480px.

## Tasks

1. **Core** (`src/core/checklist.ts`, `test/unit/checklist.test.ts`). Tests
   first: counting (optional excluded, none, all done, only optional),
   dismiss stored and notified, complete true once per key and stored,
   reload keeps both, corrupt storage, blocked read, failed write,
   `storageKey: null`, SSR, one tracker per key, default key.
2. **Progress and steps** (`progress.tsx`, `steps.tsx`, `labels.ts`,
   `types.ts`; `test/integration/checklist-steps.test.tsx`): progressbar
   attributes for bar/ring/count, the three layouts, first not-done step
   expanded/selected, toggling, done check/strike (`data-done`), optional
   tag, actions as button (onClick + onStepAction) or safe link (unsafe href
   rendered as a button).
3. **Component** (`checklist.tsx`; `test/integration/checklist.test.tsx`):
   inline section; floating pill (name, progress, aria-expanded) and
   popover, sheet under 640px; drawer and modal (modal dialogs, backdrop
   click); controlled and uncontrolled open; Esc and focus back to the pill;
   dismiss hides, stores, fires `onDismiss`, survives a remount; complete
   header and `onComplete` once; announcements; SSR renders nothing.
4. **Stylesheet** (`src/checklist.css`, `test/unit/checklist-styles.test.ts`):
   tokens identical to the chat's under `:where([data-widgo-ck])`, scoping,
   styled switch, media queries, every placement, layout, progress, done
   style, position, the pill and the container query.
5. **Packaging**: tsdown entry `checklist/index` and copy, codeSplitting
   groups unchanged, package.json exports and attw exclusion, size-limit
   (measured, rounded up to 0.25 KB), minify checks, example alias and paths.
6. **Docs**: `## Checklist` in the v0.1 spec and its budgets, README section
   (wiring `done` from app state, a router action), AGENTS.md budgets and
   entry list, `test/types/readme-examples.tsx`.
7. **Example and e2e**: `example/checklist.html`, `example/src/checklist.tsx`
   with page controls to mark steps done/undone and switches (`?placement=`,
   `?layout=`, `?progress=`, `?done=`, `?position=`, `?surface=`, `?theme=`,
   `?dir=rtl`, `?complete`, `?reset`), in the vite build inputs;
   `e2e/checklist.spec.ts`.
8. **Changeset** (`@widgo/react`: minor).
