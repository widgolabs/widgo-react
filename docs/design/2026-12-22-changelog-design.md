# Changelog widget — design

Status: decided · 2026-12-22

## Why

SaaS apps want a "What's new" launcher with an unread dot that opens a list of
recent updates. Beamer, Headway, Canny and LaunchNotes all charge monthly for
it and inject their own iframes and scripts. Most of the pieces already exist
in the shared layer: the launcher with an unread badge, popover and dialog
handling, and the chat's tokens, surfaces and themes. Changelog is the fourth
widget after chat, feedback and consent.

## Goals

- `import { Changelog } from "@widgo/react/changelog"`: one component that
  takes the host's entries and shows them, with unread tracking built in.
- Every visual choice is a prop with a small fixed set of styles. Any mix
  works.
- The same family look as the other widgets: the chat's tokens, `surface`,
  `theme`, `unstyled` and `className`.

## Non-goals

- No hosted feed, CMS, fetching or RSS parsing. The host passes an array.
  It can build that array from anything it likes.
- No reactions, comments, voting or roadmap. One-way announcements only.
- No per-user targeting or segments. The host filters the array.
- No Markdown parser in core. `body` is a `ReactNode`, so a host that wants
  Markdown renders it itself, or passes the chat's `markdown` export.

## Anti-goals (failure even if it works)

- **Nagging.** Nothing opens by itself unless `announce` is set, and an
  announcement shows once per entry, ever.
- **A badge that lies.** "Unread" means newer than what this visitor has
  actually seen, and it stays right across reloads and when entries are
  added or removed.
- **Chat, feedback or consent users paying bytes.** Their entries must not
  grow.
- **Domain copy that can't be replaced.** Every string is a label.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, gzip budgets enforced by size-limit. No
`innerHTML`. CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual
rules under `[data-styled="true"]`, reduced-motion, print and forced-colors
handled. Test first; coverage gates as in AGENTS.md. Spec first: this design
becomes a `## Changelog` section in the spec in the same PR as the code.

## API

```tsx
import { Changelog, type ChangelogEntry } from "@widgo/react/changelog";
import "@widgo/react/changelog.css";

const entries: ChangelogEntry[] = [
  {
    id: "2026-12-20-dark-mode",
    date: "2026-12-20",
    title: "Dark mode",
    body: <p>Every screen now follows your system theme.</p>,
    tag: "New",
    image: { src: "/updates/dark.png", alt: "" },
    href: "/changelog/dark-mode",
  },
];

<Changelog
  entries={entries}
  placement="popover" // popover | drawer | modal
  layout="timeline" // timeline | cards | compact
  launcher="icon" // icon | tab | none
  announce="none" // none | toast | spotlight
/>;
```

### `ChangelogEntry`

| Field   | Type                           | Notes                                                        |
| ------- | ------------------------------ | ------------------------------------------------------------ |
| `id`    | `string`                       | stable; used for unread tracking                             |
| `date`  | `string` (ISO date) or `Date`  | sorts newest first; shown formatted                          |
| `title` | `string`                       | required                                                     |
| `body`  | `ReactNode`                    | optional                                                     |
| `tag`   | `string`                       | a small pill, such as "New" or "Fix"                         |
| `image` | `{ src: string; alt: string }` | optional; lazy-loaded                                        |
| `href`  | `string`                       | "Read more" link, opened by the host's normal link behaviour |

### Props

| Prop                                  | Values                                                  | Default             |
| ------------------------------------- | ------------------------------------------------------- | ------------------- |
| `entries`                             | `ChangelogEntry[]`                                      | required            |
| `placement`                           | `popover`, `drawer`, `modal`                            | `popover`           |
| `layout`                              | `timeline`, `cards`, `compact`                          | `timeline`          |
| `launcher`                            | `icon`, `tab`, `none`                                   | `icon`              |
| `announce`                            | `none`, `toast`, `spotlight`                            | `none`              |
| `position`                            | `end`, `start` (launcher, popover, drawer side, toast)  | `end`               |
| `storageKey`                          | `string`; `null` turns persistence off                  | `"widgo-changelog"` |
| `moreHref`                            | `string`: a "Full changelog" link in the footer         | —                   |
| `open`, `defaultOpen`, `onOpenChange` | controlled or uncontrolled open state                   | closed              |
| `onSeen`                              | `(ids: string[]) => void`, when entries are marked seen | —                   |
| `surface`                             | `solid`, `glow`, `frosted`                              | `solid`             |
| `theme`                               | `light`, `dark`                                         | the OS              |
| `labels`                              | `Partial<ChangelogLabels>`                              | neutral English     |
| `locale`                              | BCP 47 tag for date formatting                          | the browser's       |
| `unstyled`, `className`               | as on the chat                                          | `false`, —          |

- **Placements.** `popover` is the chat's floating panel above the launcher
  (the bottom sheet under 640px). `drawer` is full height on the chosen side.
  `modal` is centred over a dimmed page. All three are `<dialog>` with the
  shared open, close and focus handling.
- **Layouts.**
  - `timeline`: a date heading per entry, the tag pill, title, body and the
    image under it (Tally).
  - `cards`: each entry in a bordered card, image on top (Turo, Dropbox).
  - `compact`: one row per entry with a small thumbnail, the title and a
    two-line excerpt; a row with `href` is a link (incident.io).
    Unread entries get a small accent dot and `data-unread` in every layout.
- **Launcher.** `icon` is the shared round launcher with a megaphone glyph
  and the unread count badge. `tab` is the feedback widget's edge tab, with a
  dot while there are unread entries. `none` renders no launcher: the host
  opens it with `open`/`onOpenChange` or the `useChangelog` hook below.
- **Announce.** With unread entries on mount, `toast` shows the newest one as
  a small card beside the launcher (the chat's message popup: title, excerpt,
  View and dismiss), and `spotlight` shows it as a modal with the image, title,
  body and a "See all updates" button (Relume, Gumloop). Either shows once per
  entry: dismissing or viewing marks it announced in storage. `none` never
  opens anything by itself.
- **Unread.** Storage keeps the ids seen and the newest date seen. An entry is
  unread if its id was never seen and its date is newer than the newest date
  seen at the previous visit, so a first-time visitor sees only recent entries
  as unread, not the whole history: on the very first visit, only entries from
  the last `30` days count (`unreadDays` prop, default 30). Opening the panel
  marks everything visible as seen (`onSeen` fires once with those ids). No
  storage (SSR, blocked storage, `storageKey={null}`) means everything within
  `unreadDays` counts as unread, and nothing is written.
- **Empty.** No entries shows `labels.empty` in the panel and no badge.
- **Dates.** `Intl.DateTimeFormat(locale, { dateStyle: "medium" })`, rendered
  in a `<time dateTime>`.

### Extras

- `useChangelog(entries, options?)`: `{ unread, open, setOpen, markSeen }`,
  for a host that draws its own button (a "What's new" item in a menu) with
  `launcher="none"` and passes `open`/`onOpenChange` through.

### Labels

`title` ("What's new"), `open` ("What's new": the launcher's name),
`close` ("Close"), `unread` ("{n} new": the badge's accessible text),
`more` ("Read more"), `all` ("Full changelog"), `seeAll` ("See all
updates"), `dismiss` ("Dismiss"), `view` ("View"), `empty` ("No updates
yet.").

## DOM and CSS

Root `[data-widgo-cl]` with `data-placement`, `data-layout`, `data-position`,
`data-surface`, `data-theme`, `data-styled`, `data-state`, `data-unread`
(count). Parts use the `data-widgo-cl-*` prefix: `panel`, `header`, `list`,
`entry` (`data-unread`), `date`, `tag`, `title`, `body`, `image`, `more`,
`footer`, `toast`, `spotlight`, `badge`. The launcher is the shared
`[data-widgo-launcher]`. `@widgo/react/changelog.css` is standalone like
`feedback.css` and `consent.css`: it declares every chat token with the
chat's default under `:where([data-widgo-cl])`.

## Sizes

New entries `changelog` (target ≤ 4.5 KB) and `changelog.css` (target ≤
3.25 KB), each budget set to the measured size rounded up to the next
0.25 KB. `index`, `feedback` and `consent` must not grow.

## Testing

Unit tests for the unread logic (first visit window, seen ids, new entries
after a visit, removed entries, blocked storage, SSR). Integration tests for
every placement, layout, launcher and announce mode, the badge count, focus
and Esc, `onSeen`, controlled open, empty entries. Playwright e2e in Chromium
and mobile WebKit for popover, drawer and modal, the badge clearing on open
and staying clear after a reload, and both announce modes showing once.
