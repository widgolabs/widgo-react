# Outbox widget — design

Status: built · 2026-12-26

## Why

On a bad connection an app either loses a change or says "you are offline" and
leaves the person guessing whether their work is safe. Outbox keeps every change
until the server has it, sends it when the connection is back, and always shows
what is still waiting. Queue libraries exist without a finished interface; this is
both, small. It is the twelfth widget on the shared layer.

## Goals

- `import { createOutbox, Outbox, useOutbox, refused, conflicted } from
"@widgo/react/outbox"`.
- No change is lost, we never have the same change on its way twice, and a person
  can always see what is waiting and whether it survives closing the page.
- Works with any backend: the host's `send` does the sending.
- Three genuinely different places to show it behind one `variant` prop.
- The store works without React and without the component.

## Non-goals

- No exactly-once. Nobody can promise that from a browser: an answer can get lost
  after the server has done the work. We send **at least once**, always under the
  same id, and the server uses the id to do it once.
- No service worker and no background sync. Sending happens while a page is open.
- No reading while offline, no cache, no merging. `@widgo/react/conflict` settles
  two versions; this one only says that somebody has to.
- No files or blobs. A stored payload is JSON.

## Anti-goals (failure even if it works)

- **A lost change.** Full storage, a blocked one, a reload in the middle of a send
  or a second tab never costs an item. Only the person or the host removes one.
- **A false promise.** "Kept on this device" is only said when it is so.
- **Noise.** A quick save with a good connection shows and says nothing, and ten
  failures are one announcement.
- **A hammered server.** With no way through, one request at a time tries.
- **Other widgets paying bytes.** Existing entries must not grow.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, no `innerHTML`, no persistence by default, CSS
unlayered with `[data-widgo-*]` selectors, px or tokens, visual rules under
`[data-styled="true"]`, reduced motion, print and forced colors handled. Test
first, coverage gates as in AGENTS.md. The widget takes no URLs from the host.

## API

```tsx
import { conflicted, createOutbox, Outbox, refused } from "@widgo/react/outbox";
import "@widgo/react/outbox.css";

export const outbox = createOutbox<Edit>({
  storageKey: "acme-outbox",
  async send(item, { signal }) {
    const res = await fetch("/api/edits", {
      method: "POST",
      headers: { "Idempotency-Key": item.id },
      body: JSON.stringify(item.payload),
      signal,
    });
    if (res.status === 409) throw conflicted("Someone else changed this task.");
    if (res.status === 422) throw refused("The title is too long.");
    if (!res.ok) throw new Error(`Status ${res.status}`);
  },
});

outbox.add({ label: "Renamed “Order tiles”", key: "task-12", payload: { title } });

<Outbox outbox={outbox} />;
```

### `createOutbox(options)`

| Option           | Type                                                             | Default        |
| ---------------- | ---------------------------------------------------------------- | -------------- |
| `send`           | `(item, { signal }) => unknown`, usually a promise               | required       |
| `storageKey`     | `string`; without it nothing is stored                           | —              |
| `storage`        | what `localStorage` can do: `length`, `key`, `getItem`, …        | `localStorage` |
| `limit`          | how many different keys go at once                               | `3`            |
| `timeout`        | milliseconds until a send is aborted and tried again             | `60000`        |
| `warnOnLeave`    | the browser asks before leaving while something isn't stored     | `false`        |
| `onStorageError` | `(error) => void`, when storage stops working                    | —              |
| `onDiscard`      | `(item) => void`, when a change is discarded, to undo it on show | —              |

It returns `getState`, `subscribe`, and:

| Method               | What it does                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------- |
| `add(change)`        | `{ label, payload, key?, detail?, replace? }`; returns the new id                                         |
| `retry(id?)`         | tries a refused item again, or all of them, and everything that waits for its next attempt                |
| `amend(id, payload)` | puts settled content in the place of an item that needs someone, under a new id, and sends it; returns it |
| `discard(id)`        | removes an item that isn't being sent                                                                     |
| `clear()`            | aborts what is being sent and removes everything, stored copies and other tabs included; for signing out  |

The state is `{ items, status, waiting, needs, connection, kept, allSent }`:

- an item is `{ id, label, detail?, key?, payload, status, attempts, reason? }`,
  with `status` one of `waiting`, `sending`, `failed`, `conflict`;
- `status` of the whole: `empty`, `sending`, `waiting` (no way through), `needs`
  (nothing moves until somebody settles something);
- `connection`: `ok`, `offline` (the browser says so), `failing` (the last attempt
  got no answer);
- `kept`: every item is in storage;
- `allSent` counts how often the outbox emptied because the last item was sent,
  which tells "all sent" from "all discarded".

`useOutbox(outbox, select?)` reads that state in React.

### `<Outbox>` props

| Prop                                       | Values                                                      | Default            |
| ------------------------------------------ | ----------------------------------------------------------- | ------------------ |
| `outbox`                                   | the store                                                   | required           |
| `variant`                                  | `pill`, `bar`, `inline`                                     | `pill`             |
| `position`                                 | pill: `end`, `start`; bar: `bottom`, `top`                  | `end` and `bottom` |
| `onReview`                                 | `(item) => void`: opens the host's way to settle a conflict | —                  |
| `max`                                      | how many rows are drawn; the rest is a count                | `50`               |
| `open`, `defaultOpen`, `onOpenChange`      | visibility of the list                                      | closed             |
| `locale`                                   | for plurals and numbers                                     | the reader's       |
| `theme`, `labels`, `unstyled`, `className` | as on the other widgets                                     | as there           |

### Gaps in the brief, and what was chosen

- **`replace: true`** takes the place of the last change with the same key, if that
  one isn't being sent. The new one gets a new id, because it has new content, and
  keeps the place in the list. Only the last: earlier ones may be partial changes
  the newer one doesn't contain. A refused or conflicting one is replaced as well,
  as the newer change would otherwise wait behind one nobody needs any more. With
  no key it does nothing.
- **What counts as the network.** Any rejection that isn't `refused` or
  `conflicted`. We can't tell a lost connection from a 503 or a bug in `send`, and
  trying again is the choice that loses nothing.
- **`refused(reason)` and `conflicted(reason?)`** make an `Error` with an `outbox`
  property. The shape is what counts (`{ outbox: "failed" | "conflict", message }`),
  so an error class of the host's own works too.
- **A conflict carries no data.** The other version may be hours old when somebody
  looks, so `onReview` gets the item and the host fetches what is current.
- **`amend`** was added. After a conflict the merged record has to go in the parked
  item's place: added at the end it would come after later changes to the same key
  and undo them. It gets a new id because the content is new.
- **`timeout`** was added. On a bad connection a request can hang for minutes, and
  it holds its key while it does. We abort the signal and wait for `send` to settle,
  so a host that ignores the signal gets no second send beside the first.
- **`onDiscard`** was added: the host has usually shown the change already and has
  to take it back.
- **Discard on screen** is for what needs somebody. A waiting change is on its way;
  the store's `discard` can still take it out.
- **No `surface`.** The reference has one plain card.
- **No `destroy`.** An outbox belongs to the page, like a chat. After `clear()` with
  nobody subscribed no listener, timer or lock is left.
- **"All sent" in another tab.** It is said there too, if that tab saw the last item
  being sent.

## Sending

- Items with the same key go strictly in the order they were added, one at a time.
  Items without a key are independent. Up to `limit` go at once.
- `failed` and `conflict` hold back their own key only. What waits behind them says
  so in the list.
- The id is 128 random bits, made once in `add` and the same on every attempt.
- **Backoff.** After a send with no answer the item waits 1 s, then 2, 4, … up to
  60 s, each cut by a random amount of up to half. Until something gets through
  again the whole outbox waits like that and tries one item at a time, the longest
  untried first, so one bad item can't stand in the way of the others and 200
  waiting ones don't knock at once.
- **Wake.** `online`, the page becoming visible, `retry()` and a newly loaded page
  try at once. `navigator.onLine === false` means nothing is tried; `true` proves
  nothing.
- **One timer**, for the nearest thing that is due: an attempt, a timeout, or giving
  the turn back. `online`, `offline` and `visibilitychange` are listened to only
  while there are items.
- A late answer for an item that is gone (after `clear()`) is dropped.

## Storage

- One entry per item, `<storageKey>:<id>`, rather than one list. Two tabs that add
  at the same moment write different entries, so neither can overwrite the other;
  with a list, that is a lost change.
- An entry has a format version. What can't be read, has another version or isn't
  complete is ignored and left alone: it may belong to a newer release of the app
  in another tab. `clear()` removes it too.
- Saved after every change. If a write fails the item stays in memory, `kept` turns
  false, `onStorageError` is called once, and every later change tries again. A
  payload that isn't JSON ends up the same way.
- `sending` is stored, so other tabs don't touch the item. On load nobody can be
  sending without having the turn, so once this page has it, such an item is waiting
  again.
- **Never store tokens.** `localStorage` can be read by every script on the origin.
  `send` adds credentials when it sends. The docs say so where `storageKey` is
  introduced.

## Several tabs

- Only the tab that has the turn sends. The turn is a Web Lock named after the
  storage key, asked for only when something is due, so the browser hands it on when
  a tab closes or crashes. The tab that gets it reads storage again before sending.
- A tab that adds something asks for the turn before it saves the item. The other way
  round, another tab could see an item with nobody's turn and send it as well.
- The turn is kept for 100 ms after the last answer. Storage and locks reach the next
  tab on different ways, and without the pause it could still see what was just sent.
- **Fallback.** Web Locks need a secure context and a browser from 2022. Without them
  the turn is an entry in storage, with a tab's id and an end 10 seconds ahead,
  renewed while it is needed. A tab writes it, waits 100 ms and looks whether it is
  still its own. That makes an overlap unlikely, not impossible: a page the browser
  has frozen for longer than that can wake up in the middle of a send. After a crash
  the next page waits up to 10 seconds. The id on every item covers both.
- Other tabs hear about changes through the `storage` event.
- `clear()` leaves word for the other tabs first, so they drop what they hold in
  memory and abort what they are sending.

## Variants

| Variant  | Structure                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `pill`   | A small floating pill in a corner. The list opens above it, as a bottom sheet under 640px                                           |
| `bar`    | A slim bar along the bottom or top edge of the window. The list comes out from behind it. The bar is its heading and closes it      |
| `inline` | A line in the host's own header or toolbar, always there. The list opens as a popover on the side with more room; a sheet on phones |

- With `inline`, "Saved" stays, and the popover then says "All sent" or "Nothing is
  waiting".
- The popover starts at the button's start, or ends at its end where that doesn't fit,
  and never leaves the window. It is placed again on a resize, and when the changes or
  the button's words change, because a page that shows the changes too moves the
  button. That is a layout read per change, only while the popover is open.
- `pill` and `bar` appear when something can't get through or needs somebody, or when
  sending takes longer than half a second. After the last item they say "All sent"
  for two seconds and leave; not while the list is open or the keyboard is on them.
- One list for all three: a round icon, the label, and a plain sentence (the host's
  `detail`, or the reason it was refused). What needs somebody comes first. The list
  scrolls beyond 560px, and beyond half the window from the bar; after `max` rows it
  says how many more there are. In a low window, or with very large text, the whole
  panel scrolls.
- The line under the title answers the question that matters: "Kept on this
  device until they're sent, even if you close this page." or "Keep this page open
  until they're sent."
- **Discard** asks in the row: its buttons change to "Discard" and "Keep". "Keep" is
  where "Discard" was and has focus, so a double press discards nothing. Escape
  keeps it too.

## Labels

Every word is in `labels`; the spec lists the defaults. The ones with a number take
one string or one per plural form of the locale.

## Accessibility

- The panel is a `<dialog>`: not modal beside the page, modal as a sheet. It takes
  focus when it opens, so its title is read, and gives it back. Escape closes it.
- A polite region says that the connection went, that it is back and sending, that
  everything is sent, and how many need somebody. It says so once the state has held
  for half a second, so ten items failing together are one sentence.
- After Retry or Discard, focus goes to the next item that needs somebody, or to the
  panel.
- The state of an item is in words for screen readers, not only in the icon. Buttons
  carry the item's label in their description.

## DOM and CSS

Listed in the spec's Outbox section. `@widgo/react/outbox.css` is standalone and
declares the chat's tokens at zero specificity. Attributes start with
`data-widgo-ob`. Black, white and greys only.

## Motion

The pill fades and rises 8px in 200ms, and the bar slides in from its edge. The list
grows from its button from scale 0.96 in 250ms and leaves in 180ms; from the bar, and
as a sheet, it slides. All of it is transform and opacity in transitions, so it can be
interrupted. Nothing spins or pulses while it waits. With reduced motion things only
fade.

## Performance

- A row renders when its own item changes. A test counts it over 200 items.
- Labels and other props are compared by content, so new literals each render don't
  reach the rows.
- Nothing is attached while there is nothing to do, except the `storage` listener of
  a mounted component whose outbox has a `storageKey`: that is how it hears of the
  other tabs.

## Build

`createOutbox`, `refused` and `conflicted` can be used in a module without
`"use client"`, so the entry has no such line itself: the interface and the hook are
in a chunk of their own that has it (`outbox-ui`).

## Sizes

| Entry        | Target | Measured | Budget |
| ------------ | ------ | -------- | ------ |
| `outbox`     | 7 KB   | 6 931 B  | 7 KB   |
| `outbox.css` | 3.5 KB | 2 964 B  | 3.5 KB |

## Testing

Unit: the store with fake timers (backoff, timeout, wake), storage (quota, blocked,
corrupt, other versions, prototype keys), two stores on one storage with and without
Web Locks, a reload in the middle of a send, and seeded random runs that check that
nothing is lost, that keys keep their order and that no item overlaps itself; the
stylesheet's rules. Integration: every variant, keyboard, focus, announcements, SSR,
StrictMode, renders counted over 200 items. E2E in Chromium and mobile WebKit: going
offline and back, a reload while offline, two pages at once, and every variant from
320 to 2560px, on a phone's side, right to left, with German-length labels and
unbroken values.
