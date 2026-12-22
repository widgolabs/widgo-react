# Changelog widget — implementation plan

**Goal:** ship `@widgo/react/changelog`: a framework-free unread tracker and one
`<Changelog>` component, plus `useChangelog`, with a standalone `changelog.css`.

**Design:** `docs/design/2026-12-22-changelog-design.md` (decided; build it as
written, anti-goals included).

## Global constraints

- Zero runtime dependencies; React peers only. No `innerHTML`.
- `index` (14.52 KB), `feedback` (4.63 KB) and `consent` (3.63 KB) must not
  grow. Checked with `pnpm build && pnpm size` before and after.
- The changelog entry imports only `src/core/{store,disclosure,changelog}`,
  `src/react/shared/*` and `src/react/icons`; types only from
  `src/react/context`. Nothing from `slot.tsx` or the chat. Checked in the
  built chunks.
- CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual rules under
  `[data-styled="true"]`, reduced motion, print and forced colors.
- Test first; coverage ≥ 90 % lines/functions/statements, ≥ 85 % branches.

## File map

| File                             | Responsibility                                                  |
| -------------------------------- | --------------------------------------------------------------- |
| `src/core/changelog.ts`          | `unreadIds`, `changelogTracker(key)`: record, storage, sharing. |
| `src/changelog/types.ts`         | Public component types.                                         |
| `src/changelog/labels.ts`        | `defaultChangelogLabels`.                                       |
| `src/changelog/use-changelog.ts` | `useUnread` (internal) and `useChangelog`.                      |
| `src/changelog/entries.tsx`      | The list in `timeline`, `cards`, `compact`; dates; safe links.  |
| `src/changelog/announce.tsx`     | The toast and the spotlight.                                    |
| `src/changelog/changelog.tsx`    | `Changelog`: placements, launcher, badge, seen, announce.       |
| `src/changelog/index.tsx`        | Entry barrel.                                                   |
| `src/changelog.css`              | Standalone stylesheet.                                          |

## Interfaces

```ts
type ChangelogItem = { id: string; date: string | Date };
type ChangelogRecord = {
  seen: readonly string[]; // ids seen (pruned to those not older than `newest`)
  newest: number | null; // newest entry time seen, ms; null before the first open
  announced: readonly string[]; // ids already shown as a toast or spotlight
};
function unreadIds(
  entries: readonly ChangelogItem[],
  record: ChangelogRecord,
  unreadDays?: number, // 30
  now?: number,
): string[];
interface ChangelogTracker {
  persistent(): boolean; // storage readable and writable on this client
  getState(): ChangelogRecord;
  subscribe(listener: () => void): () => void;
  markSeen(entries: readonly ChangelogItem[], unreadDays?: number): string[]; // newly seen
  markAnnounced(id: string): void;
}
function changelogTracker(storageKey?: string | null): ChangelogTracker; // one per key
```

Unread rule: not in `seen`, and dated at or after `newest` (or, before the
first open, within the last `unreadDays` days). `>=` rather than `>` so an
entry added later on the same day as the newest seen one still counts;
`seen` holds the ones that were actually seen on that day. One tracker per
key, so a `useChangelog` in a menu and the `Changelog` panel share state.

## Tasks

1. **Unread logic** (`src/core/changelog.ts`, `test/unit/changelog.test.ts`).
   Tests first: first-visit window (`unreadDays`), seen ids, new entries
   after a visit (same day and later), removed entries, invalid dates,
   corrupt storage, blocked storage (read and write), `storageKey: null`,
   SSR (no `window`), one tracker per key, announced ids.
2. **Hook and list** (`use-changelog.ts`, `entries.tsx`, `labels.ts`,
   `types.ts`; `test/integration/changelog-entries.test.tsx`): sort newest
   first, the three layouts, `data-unread`, `<time dateTime>` in the given
   locale (date-only strings in UTC), tag, image (lazy), read more, unsafe
   links dropped, empty state; `useChangelog` count, `setOpen`, `markSeen`.
3. **Component** (`changelog.tsx`; `test/integration/changelog.test.tsx`):
   popover, drawer, modal; launcher icon (badge count, `9+`, name with the
   count), tab (dot), none; controlled and uncontrolled open; opening marks
   seen and fires `onSeen` once with the newly seen ids; the dots stay for
   the open panel; Esc and focus back to the launcher; footer link; small
   screen sheet; SSR.
4. **Announce** (`announce.tsx`; `test/integration/changelog-announce.test.tsx`):
   toast and spotlight show the newest unread entry once, mark it announced
   when shown, View/See all opens the panel, dismiss and Esc hide it; never
   without storage; `none` never opens anything.
5. **Stylesheet** (`src/changelog.css`, `test/unit/changelog-styles.test.ts`):
   tokens identical to the chat's under `:where([data-widgo-cl])`, rule
   scoping, styled switch, media queries, every placement, layout, launcher
   and announce mode.
6. **Packaging**: tsdown entry `changelog/index` and copy, codeSplitting
   groups unchanged for the old entries, package.json exports and attw
   exclusion, size-limit (measured, rounded up to 0.25 KB), minify checks,
   example alias and paths.
7. **Docs**: `## Changelog` in the v0.1 spec and its budgets, README section
   (with `useChangelog` in a menu and a note on Markdown bodies), AGENTS.md
   budgets and entry list, `test/types/readme-examples.tsx`.
8. **Example and e2e**: `example/changelog.html`, `example/src/changelog.tsx`
   with switches (`?placement=`, `?layout=`, `?launcher=`, `?announce=`,
   `?position=`, `?surface=`, `?theme=`, `?dir=rtl`, `?empty`, `?reset`), in
   the vite build inputs; `e2e/changelog.spec.ts`.
9. **Changeset** (`@widgo/react`: minor).
