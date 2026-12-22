# Feedback widget — implementation plan

**Goal:** ship `@widgo/react/feedback`, a one-component feedback widget, on a
shared layer extracted from the chat without changing the chat.

**Architecture:** a framework-free disclosure (open/close) built on a tiny
generic store, composed by the chat store; a shared launcher reading a
`DisclosureContext`; shared dialog helpers. The feedback widget lives under
`src/feedback/` and is its own tsdown entry, so chat users never load it.

**Design:** `docs/design/2026-12-22-feedback-design.md` (approved; build it
as written, including "Calls made during review").

## Global constraints

- Zero runtime dependencies; React peers only.
- `index` gzip must not grow net from the refactor (baseline **14 528 B**).
- No `innerHTML`; no CSS injection; no persistence; no telemetry.
- CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual rules under
  `[data-styled="true"]`, reduced-motion, print and forced-colors handled.
- Every string the widget shows is a label with a neutral English default.
- Test first; coverage ≥ 90 % lines/functions/statements, ≥ 85 % branches.
- Baseline: 50 test files, **658 tests**, all green.

## Review focus

1. Arrow keys on a `followUp="none"` scale must move focus without submitting
   on every key press; only click, Space or Enter commits.
2. A rejected `onSubmit` keeps the rating, comment and tags, and shows the
   `error` label; a synchronous throw behaves the same.
3. Controlled `open` with no `onOpenChange` stays as the host set it.
4. Reopening a floating placement after thanks shows a fresh form; `inline`
   keeps the thank-you card.
5. `followUp` with tags but no `tags` prop renders no empty group.

---

## File map

| File                                     | Responsibility                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/core/store.ts`                      | `createStore<S>(initial)` → `{ get, set(patch), subscribe }`; shallow change check, replace-not-mutate.       |
| `src/core/disclosure.ts`                 | `disclosure(store, onOpen?, onClose?)` → `{ open, close, toggle }`; `createDisclosure(open?)` → `Disclosure`. |
| `src/react/shared/use-store.ts`          | `useStore(store, select)`: the old `useChat` body, generic.                                                   |
| `src/react/shared/disclosure-context.ts` | `DisclosureContext`, `useDisclosureContext()`.                                                                |
| `src/react/shared/launcher.tsx`          | `BaseLauncher`: toggle button, `aria-expanded`, `aria-controls`, `asChild`, `badge`.                          |
| `src/react/shared/dialog.ts`             | `showDialog`, `closeDialog`, `matches`, `useIsoLayoutEffect`, `afterTransition`.                              |
| `src/feedback/types.ts`                  | Public types.                                                                                                 |
| `src/feedback/labels.ts`                 | `defaultFeedbackLabels`, `pointNames`.                                                                        |
| `src/feedback/scale.tsx`                 | `ScaleGroup`: radio groups for every scale.                                                                   |
| `src/feedback/faces.tsx`                 | Face, star and thumb icon paths.                                                                              |
| `src/feedback/form.tsx`                  | `FeedbackForm`: rating → follow-up → send → thanks.                                                           |
| `src/feedback/feedback.tsx`              | `Feedback`: placements, open state, reset after thanks.                                                       |
| `src/feedback/index.tsx`                 | Entry barrel.                                                                                                 |
| `src/feedback.css`                       | Standalone stylesheet.                                                                                        |

## Tasks

### Task 1 — Shared store and disclosure (core)

- Create `src/core/store.ts`, `src/core/disclosure.ts`; test
  `test/unit/disclosure.test.ts`.
- Interfaces:
  - `type Store<S> = { get(): S; set(patch: Partial<S>): void; subscribe(l: () => void): () => void }`
  - `createStore<S extends object>(initial: S): Store<S>` — notifies only
    when some patched key changes (`!==`), copies listeners before calling.
  - `type DisclosureState = { open: boolean }`
  - `disclosure<S extends DisclosureState>(store: Store<S>, onOpen?: Partial<S>, onClose?: Partial<S>): { open(): void; close(): void; toggle(): void }`
  - `interface Disclosure { getState(): DisclosureState; subscribe; open; close; toggle }`
  - `createDisclosure(open?: boolean): Disclosure`
- Tests: starts closed / `createDisclosure(true)` starts open; `open`,
  `close`, `toggle` flip state and notify once; no notify when already in
  that state; unsubscribe stops calls; `onOpen`/`onClose` patches applied.
- Then `createChat` uses `createStore` and `disclosure(store, { unread: 0 }, { expanded: false })`.
  All 658 tests must pass untouched.
- Commit: `refactor(core): extract a disclosure store from the chat`

### Task 2 — Shared React layer

- Create `use-store.ts`, `disclosure-context.ts`, `launcher.tsx`, `dialog.ts`
  under `src/react/shared/`; tests `test/integration/shared-launcher.test.tsx`,
  `test/unit/dialog.test.ts`.
- Interfaces:
  - `useStore<S, T>(store: { getState(): S; subscribe(l: () => void): () => void }, select: (s: S) => T): T`;
    `use-chat.ts` exports `useChat` as `useStore` narrowed to `Chat`.
  - `type DisclosureContextValue = { store: { getState(): DisclosureState; subscribe; toggle(): void }; panelId: string; launcherRef: RefObject<HTMLButtonElement | null>; labels: { open: string; close: string } }`
  - `BaseLauncher` props: `{ asChild?: boolean; label?: string; badge?: ReactNode } & ButtonHTMLAttributes`.
    Name is `labels.close` while open, else `label ?? labels.open`; a host
    `aria-label` wins. Renders `data-widgo-launcher`.
  - `afterTransition(el: HTMLElement, done: () => void, fallbackMs: number): () => void`
    — calls `done` once on the element's own `transitionend`, the fallback,
    or at once if every transition duration is zero; returns a cancel.
- Chat: `Root` provides `DisclosureContext` (store = the chat); `Launcher`
  becomes a wrapper computing the unread name and badge; `Panel` imports the
  helpers. Thumb paths move to `icons.tsx`.
- Tests: base launcher toggles a `createDisclosure` store, names follow
  state, `asChild`, host `onClick` preventDefault skips toggle;
  `afterTransition` fires on own transitionend only, on fallback, at once
  for zero duration, and cancel stops it.
- Gate: all 658 chat tests green with no edits; `pnpm build && pnpm size`
  shows `index` ≤ 14 528 B.
- Commit: `refactor(react): share the launcher and dialog helpers`

### Task 3 — Labels, scales, icons

- Create `types.ts`, `labels.ts`, `faces.tsx`, `scale.tsx`; test
  `test/integration/feedback-scale.test.tsx`, `test/unit/feedback-labels.test.ts`.
- Types (exported): `FeedbackPlacement`, `FeedbackScale`
  (`thumbs|faces|stars|numbers|nps|none`), `FeedbackFollowUp`,
  `FeedbackReveal`, `FeedbackResult`, `FeedbackLabels`, `FeedbackProps`.
- Label defaults: title "Feedback", question "How was your experience?",
  low "Poor", high "Excellent", placeholder "Tell us more (optional)",
  comment "Comment", tagsGroup "Tags", send "Send", sending "Sending…",
  thanks "Thanks for your feedback.", error "Couldn't send. Please try
  again.", close "Close", open "Give feedback", dismiss "Dismiss",
  thumbs ["Bad", "Good"], faces ["Very bad", "Bad", "Okay", "Good",
"Very good"], faces3 ["Bad", "Okay", "Good"], star "{n} of {max}".
- `pointNames(scale, points, labels): { value: number; name: string }[]`:
  thumbs 0..1; faces 1..3|5; stars 1..5; numbers 1..5|7; nps 0..10; numbers
  and nps names are the number, with `, low` / `, high` on the extremes.
  `points` outside the allowed set falls back to 5.
- `ScaleGroup({ scale, points, value, onChange(value, commit), labelledBy })`:
  `role="radiogroup"`, children `role="radio"` buttons with `aria-checked`,
  roving `tabIndex` (checked, else first); Arrow keys (mirrored under RTL),
  Home, End move focus and call `onChange(v, false)`; click / Space / Enter
  call `onChange(v, true)`. Stars mark `data-filled` up to the value.
- Commit: `feat(feedback): add rating scales and labels`

### Task 4 — Form flow

- Create `form.tsx`; test `test/integration/feedback-form.test.tsx`.
- `FeedbackForm({ scale, points, followUp, reveal, tags, labels, onSubmit, thanks, children, onDone, ids, onClose? })`.
- Behaviour: follow-up visible when `reveal="always"`, after a rating, or
  `scale="none"`. Tags are `aria-pressed` buttons. Send is disabled with no
  rating, comment or tag. `followUp="none"` commits on rating (no send
  button). Promise → `data-status="sending"`, send disabled; reject or throw
  → error line `role="alert"` with `labels.error`, input kept; resolve →
  thanks (`thanks` slot or `labels.thanks`), focus moves to thanks when it
  was inside, live region `[data-widgo-sr][role=status]` says `labels.thanks`.
- Result shape: `{ scale, rating, comment?, tags? }`, comment trimmed and
  omitted when empty, tags omitted when none.
- Commit: `feat(feedback): add the rating and follow-up flow`

### Task 5 — Placements

- Create `feedback.tsx`, `index.tsx`; test `test/integration/feedback-placements.test.tsx`.
- Root `<div data-widgo-fb data-placement data-position data-styled data-surface data-theme data-state>`.
- `inline`: `<section>` card, never closes, keeps thanks.
- `popover`/`tab`: `BaseLauncher` + `<dialog data-widgo-fb-panel>`;
  `show()` (modal under 640 px, `data-fullscreen`). Tab launcher shows
  `labels.title` as text.
- `modal`/`drawer`: `showModal()`; `cancel` and backdrop click close.
- `banner`: `<section role="region">` fixed at the bottom; open by default
  (`defaultOpen` defaults to true for banner only); dismiss closes.
- Open state: internal `createDisclosure`; `open` prop syncs it; every user
  close/open goes through `onOpenChange` and only moves the store when
  uncontrolled. Esc closes non-modal panels. Focus returns to the opener.
  Floating placements remount the form when reopened after thanks.
- Commit: `feat(feedback): add the six placements`

### Task 6 — `feedback.css`

- Create `src/feedback.css`; test `test/unit/feedback-styles.test.ts`
  asserting: tokens declared under `:where([data-widgo-fb])` with the same
  defaults as `styles.css`; no `rem`; no `@layer`; visual rules under
  `[data-styled="true"]`; has reduced-motion, print and forced-colors blocks.
- Commit: `feat(feedback): add the feedback stylesheet`

### Task 7 — Packaging

- `tsdown.config.ts` entry `feedback/index` (client banner) and copy
  `feedback.css`; `package.json` exports `./feedback`, `./feedback.css`;
  `check:package` excludes `feedback.css`; `.size-limit.json` entries at
  measured size rounded up to the next 0.25 KB; `scripts/minify-css.mjs`
  covers the new file if it lists files.
- Commit: `build: ship the feedback entry and stylesheet`

### Task 8 — Docs

- Spec: `## Feedback` section (API, labels, behaviour, CSS, budgets).
  README: Feedback section and the chat+feedback same-page note. AGENTS.md:
  widget library wording, new budgets.
- Commit: `docs: document the feedback widget`

### Task 9 — Example and e2e

- `example/feedback.html` + `example/src/feedback.tsx` (`?placement=`,
  `?scale=`, `?followUp=`); vite input and aliases.
- `e2e/feedback.spec.ts`: inline submit → thanks; popover opens from the
  launcher, submit, Esc closes and focus returns; modal opens from a host
  button, Esc closes.
- Commit: `test(e2e): cover the feedback placements`

### Task 10 — Changeset and final check

- `.changeset/feedback-widget.md` (`@widgo/react`: minor).
- `pnpm check`, `pnpm e2e`.
- Commit: `chore: add a changeset for the feedback widget`
