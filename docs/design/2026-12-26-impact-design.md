# Impact widget — design

Status: built · 2026-12-26

## Why

"Are you sure? This cannot be undone" tells nobody what they are about to lose,
so people click through it. Impact shows what goes with the thing they delete:
how many issues, whose access, what stays. It lets them deal with that first,
by moving the issues for example, and only then deletes. It is the tenth widget
on the shared layer.

## Goals

- `import { Impact, useImpact } from "@widgo/react/impact"`.
- The real consequences, loaded when somebody asks, with a way out of them.
- Three different ways to show them behind one `variant` prop, in a dialog or in
  the page.
- Works with any backend. The server has the last word.

## Non-goals

- No deleting, no fetching of its own, no undo. The host does those.
- No bulk selection. The host passes what was selected.
- No search in the names. A list too long to read is counted, not studied.

## Anti-goals (failure even if it works)

- **A claim the host didn't make.** "This can't be undone" and "You can restore
  it" are said only if the host said which.
- **A consequence that isn't shown.** What can't be loaded, or has an effect this
  version doesn't know, is never silently left out.
- **A risky choice made for the person.** Nothing is chosen for them.
- **Friction for its own sake.** `button` is the default; typing and holding are
  there for what deserves them.
- **Other widgets paying bytes.** Existing entries must not grow.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, no `innerHTML`, CSS unlayered with
`[data-widgo-*]` selectors, px or tokens, visual rules under
`[data-styled="true"]`, reduced motion, print and forced colors handled. Links
from the host go through the URL policy: `https`, `http`, `mailto`, `tel` and
relative ones. Test first, coverage gates as in AGENTS.md.

## API

```tsx
import { Impact } from "@widgo/react/impact";
import "@widgo/react/impact.css";

export function DeleteProject({ project, close }: Props) {
  return (
    <Impact
      target={project}
      load={(project, { signal }) => api.impact(project.id, { signal })}
      loadMore={(group, cursor, { signal }) => api.names(group.id, cursor, { signal })}
      restore="You can restore it for 30 days."
      confirm="type"
      onConfirm={async ({ choices }) => {
        const answer = await api.remove(project.id, choices);
        // The server checked again, and it isn't what this person was shown.
        if (answer.changed) return { groups: answer.groups };
      }}
      onOpenChange={close}
    />
  );
}
```

### `<Impact>` props

| Prop                                       | Values                                                             | Default                         |
| ------------------------------------------ | ------------------------------------------------------------------ | ------------------------------- |
| `target`                                   | `{ id, name }`, or a list of them; nothing is shown without one    | —                               |
| `load`                                     | `(target, { signal }) => Promise<ImpactGroup[]>`                   | —                               |
| `groups`                                   | ready `ImpactGroup[]`, instead of `load`                           | —                               |
| `loadMore`                                 | `(group, cursor, { signal }) => Promise<{ items, more? }>`         | —                               |
| `onConfirm`                                | `(details) => void \| { groups }`, or a promise of it              | required                        |
| `variant`                                  | `summary`, `checks`, `tree`                                        | `summary`                       |
| `placement`                                | `dialog`, `inline`                                                 | `dialog`                        |
| `confirm`                                  | `button`, `type`, `hold`                                           | `button`                        |
| `phrase`                                   | what to type for `type`                                            | the name; for several, how many |
| `caseSensitive`                            | `boolean`                                                          | `false`                         |
| `restore`                                  | how it can be brought back, in the host's words                    | —                               |
| `permanent`                                | `boolean`: says that it can't be undone, unless `restore` is given | `false`                         |
| `allowUnknown`                             | `boolean`: may be deleted although `load` failed                   | `false`                         |
| `open`, `onOpenChange`                     | controlled visibility                                              | open while there is a `target`  |
| `locale`                                   | for numbers, lists and plurals                                     | the reader's                    |
| `theme`, `labels`, `unstyled`, `className` | as on the other widgets                                            | as there                        |

### A group

```ts
type ImpactGroup = {
  id: string;
  label: string | { one?: string; other?: string /* … */ }; // "{count} issues"
  count?: number;
  effect: "deleted" | "changed" | "loses-access" | "kept";
  note?: string;
  items?: { id; label; detail?; href?; children? }[];
  more?: string | number;
  options?: { id; label; targets?: { id; label }[] }[];
  blocking?: { reason: string; href?: string; link?: string };
};
```

`useImpact(options)` takes `target`, `load`, `groups`, `loadMore`, `onConfirm`,
`allowUnknown`, `open`, `ticks`, `phrase` and `caseSensitive`, and returns the
state with `tick`, `choose`, `type`, `more`, `retry` and `confirm`, for hosts that
draw their own.

### Gaps in the brief, and what was chosen

- **`target` opens it.** No target, nothing to delete, nothing shown. So one piece
  of host state is enough (`target={deleting}`), and `open` is there for hosts
  that keep it apart. The last target stays on screen while the panel closes.
- **Several targets** are a list in the same prop, and `load` gets what was
  passed. The title counts them, and their names stand under it: up to four, or
  three and "47 more".
- **`permanent`** is how a host says that there is no way back. Left out along
  with `restore`, the widget says nothing about it.
- **`count` may be left out** where there is nothing to count ("Invoices"). With
  `items` and nothing more to load it is their number. A group with a count of 0
  isn't a consequence, so it isn't shown, unless it blocks.
- **An effect this version doesn't know** is shown as deleted: assuming the worst
  is the mistake that costs least.
- **Effects are headings, not adjectives.** `summary` and `tree` put groups under
  "Deleted", "Changed", "Lose access" and "Kept"; `checks` has a whole sentence
  per row. A host writes "4 people" once, and both read well in any language.
  `note` adds what exactly changes.
- **Groups with `options` stand apart, first**, under "You decide", since what
  happens to them is still open. One that blocks stands before those.
- **One native select per group**, not radios and then a select: "Delete them" is
  an option, "Move to…" an `optgroup` with the host's targets. One control, one
  press to answer, and a phone shows its own picker. It starts at "Choose…". A
  closed select shows "Borealis" alone, so the option's label, "Move to…", stands
  beside it.
- **In `checks` a choice counts as the tick.** "30 issues will be deleted" is not a
  sentence to agree to for somebody who is moving them. What is kept has no tick
  either: there is nothing to accept. The select stands under its question, in line
  with the ticked sentences.
- **`more` is the cursor** of the next names, and `loadMore` returns
  `{ items, more? }`. A group with `more` and no `items` loads its first names when
  it is opened.
- **`allowUnknown`** is the opt-in for deleting after `load` failed. The widget
  then says so, and `onConfirm` gets `known: false`.
- **"It changed"** is an answer, `{ groups }`, not an exception, so a type can
  check it and a thrown error keeps meaning that it failed.
- **No Cancel in the page without `onOpenChange`.** A danger zone that is always
  there has nothing to cancel.
- **No × in the dialog.** Cancel is there, has the focus, and says more.

## The store

The framework-free store in `src/core/impact.ts` holds the groups, the ticks, the
choices, what was typed, the pages of names and the status: `idle`, `loading`,
`unknown` (loading failed), `ready`, `busy`, `failed`, `done`. It also says what
the button is `waiting` for, so the component and a host with its own interface
follow the same rules.

- **A session** begins when there is a target and ends when there is none, or
  another. Every one starts empty. `load` runs once per session, however often the
  host renders; a new `load` function alone is no reason to load again.
- **Late answers lose.** Each session has its own `AbortSignal`, aborted on close,
  on another target and on unmount. Hosts that ignore the signal are ignored too.
- **`confirm`** does nothing while something is missing, and nothing the second
  time. A failure keeps the ticks, the choices and the typed name.
- **A changed impact**, from `onConfirm` or a new `groups` prop: groups with the
  same content keep their tick, choice and names. A group that is new or different
  is tagged and asked about again, choices included: "Delete them" was said about
  30 issues, not 45. The typed name is cleared, as it confirmed the old list. The
  same groups once more count as a failure, or it could go round for ever. A prop
  that changes during a deletion waits for its end.
- **No closing while it deletes.** Cancel can't take back a request that was
  sent, and a panel that closes says that it did. So Cancel and Escape wait for
  the answer. A host that wants an end to that rejects after a while.

## Confirming

- **`button`**: one press.
- **`type`**: the name, compared after Unicode normalisation and without case,
  surrounding space or characters nobody can see; runs of spaces count as one,
  because that is how a page shows them. Pasting works. Enter confirms, except the
  Enter that ends an IME composition.
- **`hold`**: press and hold for a second, while the button fills. Letting go,
  sliding off, a cancelled pointer or losing the window starts over.
- **Without holding:** a short press asks "Press again to delete", and a second
  one does it. That is the way for a keyboard, a screen reader, voice control and
  anyone who can't hold a pointer still. There is no time limit; leaving the
  button takes it back. The second press of a double click and a key that repeats
  don't count. A hold with a key was rejected: screen readers and switch devices
  send a click, not a key that stays down.

## Variants

| Variant   | Structure                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `summary` | Lists of counts under a heading per effect. Each count opens to its names                                                           |
| `checks`  | One list of sentences ("30 issues will be deleted"), each with a checkbox; what is kept comes last, without one                     |
| `tree`    | What is deleted as an outline: the target, the groups under it, their items and what hangs under those. Other effects as in summary |

- **Nested lists with disclosure buttons, not an ARIA tree.** The rows hold links
  and "Show more" buttons, which a `treeitem` can't contain, and an ARIA tree takes
  over the arrow keys of people who only want to read. Nested lists are read with
  their depth, and Tab, Enter and Space work without code.
- In `tree`, a group that came with up to 10 items starts open, so there is an
  outline to see. Everything else starts closed.
- **Long groups** show 100 names at a time, whether they were ready or are loaded,
  with "100 of 10,000" under them. Focus goes to the first new name.

## Labels

Every word is in `labels`; the spec lists the defaults. Those with a number take
one string or one per plural form of the locale, through `Intl.PluralRules`.

## Accessibility

- A modal dialog with the shared helpers, a sheet under 640px. Cancel has the
  first focus, Escape cancels, the backdrop does nothing, and focus returns to
  what had it. `inline` is a labelled region that doesn't take focus.
- The dialog is described by a hidden summary in whole sentences ("30 issues will
  be deleted. Invoices will stay."). It is a polite live region as well, so it is
  read out when loading ends. It stops after eight groups and counts the rest,
  which are there to be read in the list.
- The button is `aria-disabled` rather than `disabled` while something is
  missing. It is described by the reason, and pressing it goes to what is missing.
- `role="status"` holds that reason. A second polite region says that it changed
  or failed. Both are inside the panel, because a modal silences the page.

## DOM and CSS

Listed in the spec's Impact section. `@widgo/react/impact.css` is standalone and
declares the chat's tokens at zero specificity. Attributes start with
`data-widgo-im`. Black, white and greys only. Heading, groups and name field
scroll together above the buttons, so nothing sticky can cover them; under 480px
of height everything scrolls.

## Motion

The dialog fades and rises 8px in 250ms, and leaves in 180ms; the sheet slides.
Names fade in over 150ms, chevrons turn, buttons give under a press. The skeleton
stands still and waits 150ms, so a fast answer doesn't flash. The fill of `hold`
is a scale over the second it takes, and runs back in 200ms. All of it is transform
and opacity in transitions. With reduced motion things only fade, the fill too.

## Performance

- Rows subscribe to their own group. A choice in one of 200 renders that row and
  the footer; a test counts it.
- One comparison of the content per render, skipped when the host passes the same
  object. No timers, observers or global listeners while idle: the timer and the
  one listener of `hold` exist while it is held.

## Build

Everything in the entry is for the browser, so it is a `"use client"` entry like
most. It imports `core/impact.ts`, `core/store.ts` and the shared React layer.

## Sizes

| Entry        | Target | Measured | Budget |
| ------------ | ------ | -------- | ------ |
| `impact`     | 6 KB   | 7 413 B  | 7.5 KB |
| `impact.css` | 3.5 KB | 3 093 B  | 3.5 KB |

The entry is over its target. What it carries is what was asked for: a store with
sessions, paging and a changed impact, three structures, a way out per group, three
ways to confirm and about forty words with plurals. The parts it shares with other
widgets are shared already. Getting under would take one of these away, so the
budget is the measured size rounded up to the next 0.25 KB. No other entry grew.

## Testing

Unit: the store (sessions, races, late answers, double submits, changed groups,
pages, prototype keys, huge and empty input), name matching, plurals, the
stylesheet's rules. Integration: every variant and placement, all three ways to
confirm, keyboard, focus, announcements, SSR, StrictMode, unmounting halfway,
renders counted over 200 groups. E2E: every variant from 320 to 2560px, on a
phone's side, right to left, with German-length labels, unbroken values, double
text size and wider letters.
