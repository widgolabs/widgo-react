# While away widget — design

Status: decided · 2026-12-25

## Why

People come back to an app and have to piece together what changed: which
comments came in, whether the export finished, what happened to the order. The
app already knows; nobody says it. WhileAway is a short catch-up of the
activity in the visitor's own account since they were last here. It is the
sixth widget on the shared layer, after chat, feedback, consent, changelog and
checklist.

It is not product news (that is the Changelog) and not a notification inbox:
there is no bell and no unread management. It appears when there is something
to say, then goes away.

## Goals

- `import { WhileAway } from "@widgo/react/away"`: one component that shows
  what happened between the visitor's last activity and their return.
- `useWhileAway`: the same logic for a host that draws its own.
- The last-seen logic is right in the cases that make such cards annoying:
  reloads, crashes, late data, several tabs, wrong clocks.
- Every visual choice is a prop with a small fixed set of styles. Any mix
  works.
- The same family look as the other widgets: the chat's tokens, `surface`,
  `theme`, `unstyled` and `className`.

## Non-goals

- No bell, badge, unread counts, or marking single items as read.
- No fetching, no backend, no analytics. The host passes the items.
- No writing of summaries. The `written` text is the host's.
- No swipe gestures.

## Anti-goals (failure even if it works)

- **Crying wolf.** It never shows on a first visit, after a quick reload, or
  with nothing to report.
- **Losing the news.** A digest nobody dismissed is still there after a
  reload, a crash or a slow network. Nothing is stamped "seen" by loading.
- **Shoving the page.** The inline card never makes the page below it snap.
- **Other widgets paying bytes.** No existing entry may grow.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, gzip budgets enforced by size-limit. No
`innerHTML`. CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual
rules under `[data-styled="true"]`, reduced-motion, print and forced-colors
handled. Test first; coverage gates as in AGENTS.md. Spec first: this design
becomes a `## While away` section in the spec in the same PR as the code.

## API

```tsx
import { WhileAway, type WhileAwayItem } from "@widgo/react/away";
import "@widgo/react/away.css";

const items: WhileAwayItem[] = [
  {
    id: "c-81",
    date: "2026-12-25T07:40:00Z",
    group: "comments",
    title: "Mara replied on Autumn lookbook",
    href: "/files/lookbook#c-81",
    image: { src: "/people/mara.jpg" },
    action: { label: "Reply", onClick: () => openThread("c-81") },
  },
  {
    id: "o-1042",
    date: "2026-12-25T02:10:00Z",
    group: "orders",
    title: "Order 1042 needs a new address",
    importance: 1,
  },
];

<WhileAway
  items={items} // undefined while loading
  groups={{
    comments: { label: "Comments", count: { one: "comment", other: "comments" } },
    orders: { label: "Orders", count: { one: "order", other: "orders" } },
  }}
  summary="counts" // counts | written
  list="grouped" // grouped | events | single
  placement="inline" // inline | corner
/>;
```

### `WhileAwayItem`

| Field        | Type                                                     | Notes                                                    |
| ------------ | -------------------------------------------------------- | -------------------------------------------------------- |
| `id`         | `string`                                                 | stable                                                   |
| `date`       | `string \| Date`                                         | when it happened: an ISO date with a time, or a `Date`   |
| `title`      | `string`                                                 | required                                                 |
| `group`      | `string`                                                 | a key of `groups`, or the group's name itself            |
| `href`       | `string`                                                 | makes the title a link; an unsafe one is dropped         |
| `image`      | `{ src: string; alt?: string }`                          | a face or thumbnail; an unsafe `src` is dropped          |
| `icon`       | `ReactNode`                                              | instead of an image; decorative                          |
| `meta`       | `string`                                                 | a quiet detail beside the time, such as "Design team"    |
| `action`     | `{ label: string; onClick?: () => void; href?: string }` | shown by `events` and `single`                           |
| `importance` | `number`                                                 | default 0; higher comes first and is picked for `single` |

### `WhileAwayGroup`

| Field   | Type              | Notes                                                            |
| ------- | ----------------- | ---------------------------------------------------------------- |
| `label` | `string`          | the group's heading                                              |
| `count` | `WhileAwayPlural` | the word beside a number, by plural category; `label` without it |
| `icon`  | `ReactNode`       | beside the heading, and for an event with no image or icon       |

`WhileAwayPlural` is a string, or strings by `Intl.PluralRules` category
(`{ one: "order", other: "orders" }`). A heading and a counted noun are two
fields because they are two words in many languages: the Russian heading is
none of the three counted forms.

### Props

| Prop                    | Values                                                | Default         |
| ----------------------- | ----------------------------------------------------- | --------------- |
| `items`                 | `WhileAwayItem[]`; `undefined` while loading          | required        |
| `groups`                | `Record<string, WhileAwayGroup>`                      | —               |
| `summary`               | `counts`, `written`                                   | `counts`        |
| `text`                  | `ReactNode`: the host's text for `summary="written"`  | —               |
| `list`                  | `grouped`, `events`, `single`                         | `grouped`       |
| `placement`             | `inline`, `corner`                                    | `inline`        |
| `position`              | `end`, `start` (the side of `corner`)                 | `end`           |
| `max`                   | `number`: rows before "N more"                        | `5`             |
| `minAway`               | `number`, in milliseconds                             | 4 hours         |
| `storageKey`            | `string`; `null` keeps it for this mount only         | `"widgo-away"`  |
| `lastSeen`              | `string \| number \| Date \| null`: the host's record | —               |
| `onLastSeen`            | `(at: Date) => void`: save it                         | —               |
| `onDismiss`             | `() => void`                                          | —               |
| `surface`               | `solid`, `glow`, `frosted`                            | `solid`         |
| `theme`                 | `light`, `dark`                                       | the OS          |
| `labels`                | `Partial<WhileAwayLabels>`                            | neutral English |
| `locale`                | BCP 47 tag for numbers, plurals and times             | the browser's   |
| `unstyled`, `className` | as on the chat                                        | `false`, —      |

### Labels

`title` ("While you were away"), `duration` ("{duration} since your last
visit"), `more` ("{n} more", a `WhileAwayPlural`), `less` ("Show less"),
`dismiss` ("Dismiss").

### `useWhileAway(items, options)`

Takes `minAway`, `storageKey`, `lastSeen` and `onLastSeen`; returns
`{ items, from, to, dismiss }`. `items` are the ones to report, in order, and
empty when there is nothing to show; `from` and `to` are `Date`s, or null. A
component and a hook with the same `storageKey` share one tracker, so
dismissing one dismisses both.

## Last seen

This is the heart of the widget. The logic is framework-free, in
`src/core/away.ts`.

### The record

One small JSON value in `localStorage`: `a`, when the visitor was last active
here, and `w`, the window `[from, to]` of an absence that has not been
dismissed, or null. Only timestamps: nothing about the items is kept.

AGENTS.md says "no persistence by default". The siblings treat a widget whose
whole purpose is to remember as the exception (`storageKey` on by default,
`null` to turn it off), and this one follows them; without a record there is
no "since you were last here".

### Active

`a` is stamped when the page becomes visible, on input (pointer, wheel, key;
at most every 30 seconds), and when the page is hidden or closed.

- **Input, not a timer.** A timer would keep stamping a page left visible on
  an unattended desk all night. With input, that tab counts as away and the
  card shows on the first movement in the morning. The price is that four
  hours of watching without touching anything reads as away.
- Crashing loses at most the last 30 seconds.
- A page that loads or closes in the background stamps nothing: a browser
  restoring its tabs is not a visit.

### Returning

On load, on becoming visible and on input, with `gap = now - a`:

- no record: a first visit. Stamp, show nothing.
- `gap < minAway`: stamp.
- `gap >= minAway`: open the window `[a, now]` and stamp, in one write.

If a window is still open, it keeps its start and its end moves to now, so
two nights away make one digest. The window is what survives reloads and
crashes; the stamp can then move freely. The card shows the items dated in
`(from, to]`, so it waits for as long as the network takes.

- **Dismiss** clears the window.
- **Nothing to report.** If the items are loaded and none falls in the
  window, the window is dropped when the visitor leaves; otherwise the next
  absence would start from an older one and report things that happened while
  they were here. It is not dropped at once, because a host that shows cached
  items first replaces them a moment later. With `items` undefined it is
  always kept.

### `minAway`: 4 hours

Longer than lunch, a meeting or a commute, when people remember where they
were; shorter than a night or half a working day away, when they don't. A
value under a minute is treated as a minute: activity is only stamped every
30 seconds, so less can't be told from being here.

### Several tabs

The record is shared, so activity in one tab is activity in all. A `storage`
event refreshes the others at once, so a dismissal closes the card
everywhere. A background tab never stamps.

### Clocks and bad data

- A stamp later than now means the clock was set back. Which of the two was
  wrong can't be known, so the visitor counts as active now. An open window
  is cut at now, and dropped if it starts later.
- Items dated after the window, or with a date that doesn't parse, are left
  out.
- A record that isn't two sane numbers reads as a first visit. That includes
  times before 2020: a machine that boots in 1970 and then corrects itself
  would otherwise report everything ever.
- Storage that can't be read or written: the record lives in memory for the
  page, so a tab left open still works. When a write fails, the stored value
  is removed as well, because a stale one would show the same digest on every
  load.

### The host's record

With `lastSeen` or `onLastSeen`, nothing is stored in the browser.

- `undefined` is "still loading" and nothing happens; `null` is a first
  visit.
- `onLastSeen(at)` is called when the visitor leaves or dismisses, and at
  most every five minutes while they are active. It is **not** called while a
  digest is open, so the host's value stays at the start of the absence and a
  reload shows the digest again.
- A `lastSeen` later than the start of the open window means another tab or
  device moved on, so the card closes. An earlier one is ignored: it is a
  late echo of an older save.
- A save on leaving needs `fetch(…, { keepalive: true })` or `sendBeacon`.

### Where to mount it

"Here" is wherever the component or the hook is mounted. An app that shows
the card on its dashboard only should call `useWhileAway(undefined)` in its
shell, or time spent on other pages counts as away.

## The card

- **One object.** A heading with a quiet line for how long and a dismiss
  button at its end; the summary; the list; "N more". One padding, hairlines
  that run the full width, no boxes inside the box.
- **Order.** Importance, then newest first. Groups follow their first item, so
  the counts and the headings agree.
- **`max`** cuts the ordered items before they are grouped, so a busy group
  can't push out the others. "N more" is a toggle with `aria-expanded` that
  becomes "Show less": focus stays where it is.
- **`counts`** always counts everything in the window, not only visible rows.
  Groups with nothing are left out.
- **`written`** shows the host's `text` above the list. Without a `text`
  there is no summary; it doesn't fall back to counts, which would jump when
  the text arrives.
- **`grouped`**: headings over single-line rows, the time at the end.
  Actions aren't shown; the title is the link.
- **Links.** The whole row is the target of its title's link, so a finger
  needn't hit the words. An action sits above it.
- **`events`**: a tile, the title over the details, an action at the end.
- **`single`**: the first item, larger, with its button. "N more" opens the
  others as events.
- **`corner`** is a `<section>`, not a dialog: it never takes focus and the
  page stays usable. Esc dismisses it when focus is inside. Its height is
  capped: the header and "N more" stay put while the rest scrolls. Under
  640px it spans the bottom, 12px from the edges, and slides up like a sheet.
- **Dismissing** with focus inside moves focus to the empty root, so Tab goes
  on from the same place in the page. The root goes once focus leaves it.
- **Announcement.** A polite status reads the title and the counts, joined by
  `Intl.ListFormat`, when the card appears ("While you were away. 3 comments,
  1 order").

### Words

Counts, "N more" and the length of the absence go through
`Intl.PluralRules` and `Intl.NumberFormat`; times through
`Intl.RelativeTimeFormat` in its narrow style, always numeric ("yesterday"
would be wrong for 30 hours ago). Labels only place the result.

### Server rendering

The server renders nothing: it can't know when this visitor was last here.
Relative times are only ever rendered in the browser, so they can't mismatch.

### Motion

- Inline: the row the card sits in grows from `0fr` to `1fr` while the card
  fades in and settles 8px, so the page below glides. This is the one place
  that animates layout; transform and opacity alone would make the page snap.
  260ms in, 200ms out, strong ease-out, interruptible transitions.
- In a flex column the parent's `gap` is taken up while folded, so the page
  doesn't snap by it at the end. A grid parent's gap can't be.
- Corner: 16px and a fade on wide screens; its full height on small ones.
- "N more" glides the list's height from where it is, both ways.
- Reduced motion keeps the fades and drops all movement.

## DOM and CSS

Root `[data-widgo-aw]` with `data-placement`, `data-position`,
`data-summary`, `data-list`, `data-surface`, `data-theme`, `data-styled` and
`data-state`. Parts use the `data-widgo-aw-*` prefix: `fold`, `card`,
`header`, `title`, `duration`, `dismiss`, `body`, `counts`, `count`, `text`,
`list`, `group`, `group-title`, `row`, `media`, `main`, `what`, `eyebrow`,
`name`, `detail`, `meta`, `time`, `action`, `more`. Nothing renders while
there is nothing to show. The one exception is the empty root that holds
focus after a dismissal (`data-state="parked"`); it is out of the flow, so it
adds no gap to the host's layout.
`@widgo/react/away.css` is standalone like the other widget sheets.

## Sizes

New entries `away` (target about 4.5 KB) and `away.css` (target about
3.75 KB), each budget set to the measured size rounded up to the next
0.25 KB (4.25 KB and 3 KB). Existing entries must not grow.

## Testing

Unit tests drive the tracker with a fake clock through every rule in "Last
seen", plus ordering and the words. Integration tests cover each summary,
list and placement, "N more", loading and late items, focus, announcements,
the host's record, and SSR with hydration. Playwright e2e in Chromium and
mobile WebKit covers a real return visit with the clock moved on, a reload,
two tabs, dismissing, expanding, the corner card on a phone, and overflow.
