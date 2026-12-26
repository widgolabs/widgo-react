# Conflict widget — design

Status: built · 2026-12-26

## Why

Someone edits a record, presses Save, and somebody else has saved it in the
meantime. Most apps either overwrite the other person silently or say "this
record changed, reload" and throw the edits away. Conflict puts the two versions
together by itself, and asks only about the fields both people changed to
different things. It is the ninth widget on the shared layer.

## Goals

- `import { Conflict, useConflict, mergeRecords } from "@widgo/react/conflict"`.
- Nobody loses work, and only real clashes ask for a decision.
- Works with any plain record and any backend; the host does the saving.
- Three genuinely different ways to settle it behind one `variant` prop.
- `mergeRecords` is pure and works on its own, also on a server.

## Non-goals

- No live editing together, no CRDTs, no merging inside a text: a field is
  settled as a whole, or written again by hand.
- No merging inside an array or a nested object. Each top-level key is one
  field.
- No fetching, no versions or ETags, no storage. The host knows when a save was
  refused and passes both versions in.

## Anti-goals (failure even if it works)

- **A lost edit.** Every value that didn't make it into the merged record is
  either one the person chose against or is handed to the host by name.
- **Needless questions.** A field only one side touched never asks.
- **A choice made for the person.** Nothing is selected for them unless the host
  says so with `prefer`.
- **Blame.** The words name who and when, and stop there.
- **Other widgets paying bytes.** Existing entries must not grow.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, no `innerHTML`, CSS unlayered with
`[data-widgo-*]` selectors, px or tokens, visual rules under
`[data-styled="true"]`, reduced motion, print and forced colors handled. Test
first, coverage gates as in AGENTS.md. The widget takes no URLs from the host.

## API

```tsx
import { Conflict } from "@widgo/react/conflict";
import "@widgo/react/conflict.css";

const fields = [
  { key: "name", label: "Name" },
  { key: "notes", label: "Notes", editable: true },
  { key: "due", label: "Due", format: (d: Date) => d.toDateString() },
];

export function SettleContact({ loaded, form, newer, save, done }: Props) {
  return (
    <Conflict
      base={loaded}
      mine={{ ...loaded, ...form }}
      theirs={newer?.record}
      author={newer?.author}
      at={newer?.at}
      fields={fields}
      onResolve={async (merged) => {
        const answer = await save(merged);
        // Changed once more while they were choosing: hand the newer one back.
        if (answer.conflict) return { theirs: answer.record, author: answer.author };
        done();
      }}
      onCancel={done}
    />
  );
}
```

### `<Conflict>` props

| Prop                                       | Values                                                                 | Default                                 |
| ------------------------------------------ | ---------------------------------------------------------------------- | --------------------------------------- |
| `base`                                     | the record as it was when editing began                                | —                                       |
| `mine`                                     | the whole record as this person wants it                               | required                                |
| `theirs`                                   | the record as it is saved now; `null` deleted; `undefined` no conflict | —                                       |
| `fields`                                   | `{ key, label, format?, editable? }[]`, in display order               | required                                |
| `variant`                                  | `sides`, `swap`, `steps`                                               | `sides`                                 |
| `placement`                                | `dialog`, `inline`                                                     | `dialog`                                |
| `prefer`                                   | `mine`, `theirs`: selects that side of every clash to begin with       | nothing                                 |
| `author`, `at`                             | who saved `theirs` (`string`) and when (`Date`, number or string)      | —                                       |
| `onResolve`                                | `(merged, details) => void \| answer`, or a promise of it              | required                                |
| `onCancel`                                 | `(details) => void`, when closed without saving                        | —                                       |
| `open`, `onOpenChange`                     | controlled visibility                                                  | open while there is something to settle |
| `autoResolve`                              | call `onResolve` without a question when nothing clashes               | `false`                                 |
| `locale`                                   | for dates and plurals                                                  | the reader's                            |
| `theme`, `labels`, `unstyled`, `className` | as on the other widgets                                                | as there                                |

`useConflict(options)` takes `base`, `mine`, `theirs`, `fields`, `prefer`,
`author`, `at`, `onResolve` and `autoResolve`, and returns the state
(`clashes`, `combined`, `merged`, `picks`, `left`, `status`, `error`, …) with
`choose`, `write`, `chooseAll` and `resolve`, for hosts that draw their own.

### Gaps in the brief, and what was chosen

- **`mine` is a whole record.** A key missing from `mine` but in `base` counts as
  removed by this person, because that is the only way a removal can be told. A
  form that holds a few fields is passed as `{ ...base, ...form }`; the README
  says so where it is first used.
- **Fields without a listing.** They merge by the same rules. If one clashes
  there is nothing to show the person, so `merged` keeps the saved value (theirs)
  and the clash goes to the host in `details.unlisted`, both values included.
  Keeping theirs is the choice that can't overwrite somebody unseen.
- **An unsettled clash in `merged`** holds theirs too, for the same reason: a host
  that saves the output of `mergeRecords` without looking at `clashes` loses
  nothing that was already saved.
- **Nothing clashes.** The component renders nothing, `useConflict` exposes the
  merged record, and with `autoResolve` `onResolve` is called at once. Off by
  default, because saving without a press is the host's decision. If that call
  fails, the panel appears with the error and a way to try again.
- **"It changed again"** is an answer, not an exception:
  `onResolve` returns `{ theirs, author?, at? }`. A type can check that, and a
  thrown error keeps meaning that saving failed.
- **No `defaultOpen`.** It opens because there is a conflict. Closed without
  control, it stays closed for that conflict and opens for the next one.
- **No `surface`.** The references have one plain panel.
- **`onOpenChange`** is called when the person closes the panel, and when a save
  that failed after that brings it back. Not for opening by itself: the host
  passed `theirs`, so it knows.
- **The backdrop doesn't close it.** Choices would go with a stray press.
  Escape, × and "Back to editing" do close, and the host gets the choices so far
  in `onCancel`.
- **Nothing in a record is a link**, so the URL policy has nothing to do here. A
  node from `format` is the host's own.

## Merge

`mergeRecords({ base?, mine, theirs })` returns `{ merged, clashes, combined }`.
For each key of any of the three:

| Mine against base | Theirs against base | Result                         |
| ----------------- | ------------------- | ------------------------------ |
| same              | same                | base                           |
| changed           | same                | mine, in `combined`            |
| same              | changed             | theirs, in `combined`          |
| changed           | changed, equal      | that value                     |
| changed           | changed, different  | a clash; `merged` holds theirs |
| no base           | different           | a clash; `merged` holds theirs |

- **Equality** is deep for plain objects and arrays, by time for dates, and `NaN`
  equals itself. Anything else (a `Map`, a `File`, a class instance) is compared
  by identity: that asks a question too many rather than losing a change. It
  walks a list instead of recursing and remembers the pairs it has seen, so
  cyclic and very deep input is safe.
- **Missing and `null`.** A missing key and `undefined` are the same thing, as in
  JSON. `null` is a value: clearing a field is a change. If one side cleared a
  field and the other removed it, both mean "nothing here", so the result is
  `null` with no question.
- `__proto__` and `constructor` are ordinary keys. Records are read with
  `Object.hasOwn` and built with `Object.fromEntries`, so no prototype changes.

## Settling

The framework-free store in `src/core/conflict.ts` holds the merge, the picks,
what was typed, and the status (`open`, `saving`, `failed`, `done`).

- It merges when the input changes in content, not per render: a host may pass
  new object literals each time.
- **Newer version**, from the prop or from an answer: merge again against the
  same `base`. A choice stands while neither of its two values moved. Otherwise
  the field is open again, tagged "New", and named in a polite message. What was
  typed is always kept. The old prop doesn't undo a newer answer.
- Changes from the prop during a save wait until the save has ended.
- Save with choices left moves focus to the first open field and says how many
  are left. A second press during a save does nothing.
- A failed save keeps every choice and shows a message; the button becomes "Try
  again". It stays that way until it is tried again or a newer version comes,
  whatever else the host changes. The error itself goes to the hook, not on
  screen: it is rarely words for a reader.
- An answer with the version that was merged already is a failed save too, or
  `autoResolve` could go round for ever.
- Closing during a save is allowed. The save goes on, and the panel comes back if
  it fails. Its answer is dropped if the conflict is gone by then.
- `details` in `onResolve` and `onCancel`: `choices` (key to `{ from, value }`),
  `combined`, `unlisted`, `deleted`.

### Deleted remotely

`theirs: null`. All variants show the same view: who deleted it, the list of
what this person had changed, "Accept the deletion" (`onResolve(null)`) and "Keep
mine" (`onResolve(mine)`). There are no fields to compare, so there is nothing
for the variants to differ in.

## Variants

| Variant | Structure                                                                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sides` | A row per clash with yours and theirs in two columns, a radio in each cell, and "Use all mine" / "Use all theirs" in the column heads. Under 560px of its own width the choices of a field stack |
| `swap`  | The whole record as it will be saved, one line per listed field. A clashing field is marked and is a button that opens a menu with both values                                                   |
| `steps` | One clash at a time, both values large, "1 of 3" with a bar, Back and Next, then a review of every choice with "Change"                                                                          |

- `sides` and `steps` put native radios inside labels, so arrow keys, forms and
  screen readers work without code.
- "Write something else" is a third radio under a field with `editable`. It opens
  a text field holding mine to start from. In `swap` it is the third item in the
  menu.
- `steps` allows Next without a choice; the review then says "Not chosen yet". A
  person who wants to see everything first can. A newer version that adds a clash
  leaves someone in the review where they are, and the next conflict starts at its
  first clash.
- The menu of `swap` is a manual `popover`, so a scrolling panel can't cut it off. It is
  placed from one reading of the button's place when it opens, and closes when
  a scroll has moved the button. A scroll event alone isn't enough: Safari sends it
  late, for a scroll that ended before the menu opened.
- "3 other changes were combined" is a native `<details>` under the fields, in the
  order of `fields`.
- In a dialog the middle scrolls between the heading and the buttons. Under 480px
  of height all of it scrolls and nothing sticks: a footer that stayed would cover
  what has focus once its words wrap. The body is a `<div>` around the
  `<fieldset>`, because Chromium doesn't scroll a fieldset a flex box has shrunk.

### Words that differ

When both values are shown as strings, the words only one of them has are
marked. Shared words at the start and end are cut off first; the middle uses a
longest common subsequence, only up to 40,000 cells, and texts over 20,000
characters in total aren't marked at all. If no word is shared nothing is marked:
two different names need no highlighting. Marks are an underline and weight, not
colour alone.

## Labels

Every word is in `labels`; the spec lists the defaults. They name who and when,
and never whose fault it is. The two with a number (`left`, `combined`) take one
string or one per plural form of the locale. "Change" in the review adds the
field's name to its accessible name, so that label needs no `{field}`.

## Accessibility

- A modal dialog (a sheet under 640px) with the shared helpers: focus goes to the
  panel, so its title is read, and returns to where it was. `inline` is a
  labelled region that doesn't take focus.
- Each field is a `radiogroup` named by its label. The value is part of the
  radio's name, after "Yours" or "Theirs".
- `role="status"` holds the count; a second polite region says what changed again
  or failed. Both are inside the panel, because a modal silences the page.
- Save is `aria-disabled` rather than `disabled` while choices are left, so it
  can be found and can explain itself.
- The menu is `role="menu"` with `menuitemradio`; arrows, Home, End, Escape and
  Tab work as expected.

## DOM and CSS

Listed in the spec's Conflict section. `@widgo/react/conflict.css` is standalone
and declares the chat's tokens at zero specificity. Attributes start with
`data-widgo-cf`. Black, white and greys only.

## Motion

The dialog fades and rises 8px in 250ms, and leaves in 180ms; the sheet slides.
The menu grows from its button from scale 0.96 in 150ms. A step fades and moves
12px in the direction of travel. Buttons give under a press. All of it is
transform and opacity in transitions, so it can be interrupted. With reduced
motion things only fade.

## Performance

- Rows subscribe to their own field. Choosing a side in a record of 200 renders
  that row and the footer; a test counts it.
- One merge per change of input. No timers, observers or global listeners while
  idle: the scroll listener of the menu exists while it is open.

## Build

`mergeRecords` has to run on a server, and a function from a `"use client"` module
can't be called there. So the entry has no such line itself: the interface and the
hook are in a chunk of their own that has it (`conflict-ui`), and the merge is in
another (`conflict-merge`).

## Sizes

| Entry          | Target | Measured | Budget  |
| -------------- | ------ | -------- | ------- |
| `conflict`     | 6 KB   | 7 809 B  | 7.85 KB |
| `conflict.css` | 3.5 KB | 3 837 B  | 4 KB    |

The `conflict` budget went from 7.75 to 7.85 KB for measuring the column heads of
`sides`: they stay in view while the choices scroll, and at large text sizes they
covered the choices, and what had focus.

Both are over. The JS is the merge and its equality, the store that merges again,
word marking and three structures, plus the shared dialog and button. In the
stylesheet the tokens every widget declares cost 352 B and the reset against host
styles 118 B, and no other rule more than 59 B. What is left is all something that
was asked for. Existing entries didn't change.

## Testing

Unit: the merge table, equality, prototype keys, words and their cap, the store
(re-merge, late answers, double submits), the stylesheet's rules. Integration:
every variant and placement, keyboard, focus, announcements, SSR, StrictMode, a
newer version while open, failing saves, renders counted over 200 fields. E2E in
Chromium and mobile WebKit: every variant from 320 to 2560px, on a phone's side,
right to left, with German-length labels and unbroken values.
