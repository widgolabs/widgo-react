# Cookie consent widget — design

Status: decided · 2026-12-22

## Why

Any site with EU or UK visitors has to ask before setting analytics or
marketing cookies. Today that means pasting OneTrust, Cookiebot or Iubenda:
heavy third-party scripts, often paid, slow to load and hard to restyle. The
free React options are mostly abandoned. Consent is the third widget on the
shared layer after chat and feedback, and it reuses the dialog helpers, the
store and the chat's tokens, surfaces and themes.

## Goals

- `import { CookieConsent, createConsent } from "@widgo/react/consent"`: a
  framework-free consent store plus one component that renders the banner,
  the preferences and an optional reopen button.
- The store answers the question every host actually has: "may I load this
  script now?" (`consent.has("analytics")`), and tells it when the answer
  changes (`subscribe`, `onChange`).
- Every visual choice is a prop with a small fixed set of styles, like the
  chat's `position` and the feedback widget's `placement`. Any mix works.
- Same family look as chat and feedback: the same tokens, `surface`, `theme`
  and `unstyled`.

## Non-goals

- No script blocking or auto-scanning of cookies. The host gates its own
  scripts with `has()` or `<ConsentGate>`.
- No vendor (IAB TCF) lists, no geo detection, no server-side consent log.
  `onChange` hands the host the record to log if it wants to.
- No Google Consent Mode integration in core. A README recipe shows the three
  lines that wire `onChange` to `gtag("consent", "update", …)`.

## Anti-goals (failure even if it works)

- **Dark patterns.** Reject is always as easy and as prominent as accept:
  same size, same style, same row. No pre-ticked optional categories. No
  close button that counts as consent, and Esc on the banner does nothing.
  There is deliberately no prop to make accept the primary button.
- **A flash for people who already chose.** A stored, valid decision means
  the banner never renders, not even for one frame after hydration.
- **Chat or feedback users paying bytes.** The `index` and `feedback` entries
  must not grow.
- **Domain copy that can't be replaced.** Every string is a label; categories
  come from the host.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, gzip budgets enforced by size-limit. No
`innerHTML`. CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual
rules under `[data-styled="true"]`, reduced-motion, print and forced-colors
handled. Test first; coverage gates as in AGENTS.md. Spec first: this design
becomes a `## Consent` section in the spec in the same PR as the code.

## API

```tsx
import { CookieConsent, ConsentGate, createConsent, useConsent } from "@widgo/react/consent";
import "@widgo/react/consent.css";

const consent = createConsent({
  categories: [
    { id: "necessary", label: "Necessary", description: "Sign-in and security.", required: true },
    { id: "analytics", label: "Analytics", description: "Anonymous usage stats." },
    { id: "marketing", label: "Marketing", description: "Ads on other sites." },
  ],
  version: "2026-12", // change it to ask everyone again
});

<CookieConsent
  consent={consent}
  placement="card" // bar | card | modal
  layout="list" // list | cards | accordion (the preferences)
  trigger="icon" // none | icon | link (reopens preferences after a choice)
  onChange={(record) => log(record)}
/>;

consent.has("analytics"); // false until granted
```

### Store: `createConsent(options)`

Framework-free, in `src/core/consent.ts`, built on `core/store.ts`.

| Option       | Type                                                                           | Default           |
| ------------ | ------------------------------------------------------------------------------ | ----------------- |
| `categories` | `{ id, label, description?, required? }[]`                                     | required          |
| `version`    | `string`                                                                       | `"1"`             |
| `storage`    | `"local"`, `"cookie"` or `{ get(): string \| null; set(value: string): void }` | `"local"`         |
| `key`        | `string` (storage key and cookie name)                                         | `"widgo-consent"` |
| `maxAgeDays` | `number`; an older decision counts as none                                     | `365`             |

Methods:

- `has(id): boolean`. Required categories are always true. Optional ones are
  true only after an explicit grant under the current `version`.
- `get(): ConsentState`, `{ decided, categories: Record<id, boolean>, at }`,
  and `subscribe(listener)`, the same shape as the chat store.
- `acceptAll()`, `rejectAll()` (optional ones off), `save(choices)` (a
  partial map; required ones stay on).
- `reset()` clears the stored record. `open()` and `close()` show or hide the
  preferences, so a footer link can call `consent.open()`.

The stored record is `{ v, at, c }`: version, an ISO timestamp, and the map
of optional categories. A record with another version, a missing id, a parse
error or an age over `maxAgeDays` counts as undecided. `cookie` storage
writes `key=<encoded json>; Path=/; Max-Age=<maxAgeDays>; SameSite=Lax` (plus
`Secure` on https) so a server can read it too. On the server, `has()`
returns false for optional ones and the store never touches storage.

### Component: `<CookieConsent>`

| Prop                    | Values                                                      | Default         |
| ----------------------- | ----------------------------------------------------------- | --------------- |
| `consent`               | the store                                                   | required        |
| `placement`             | `bar`, `card`, `modal`                                      | `card`          |
| `side`                  | `bottom`, `top` (bar and card)                              | `bottom`        |
| `position`              | `end`, `start` (card and the icon trigger)                  | `end`           |
| `layout`                | `list`, `cards`, `accordion`                                | `list`          |
| `trigger`               | `none`, `icon`, `link`                                      | `none`          |
| `customize`             | `boolean`: show the Customise button                        | `true`          |
| `surface`               | `solid`, `glow`, `frosted`                                  | `solid`         |
| `theme`                 | `light`, `dark`                                             | the OS          |
| `labels`                | `Partial<ConsentLabels>`                                    | neutral English |
| `onChange`              | `(record: ConsentRecord) => void`, after every saved choice | —               |
| `children`              | extra content under the message (a policy link)             | —               |
| `unstyled`, `className` | as on the chat                                              | `false`, —      |

- **Placements.** `bar` is full width on the chosen edge, with the message on
  one side and the buttons on the other; it wraps on small screens. `card` is
  a floating card in the chosen corner, 360px wide, and full width under
  640px. `modal` is centred over a dimmed page with `showModal()`, for sites
  that want a choice before use. `bar` and `card` are non-modal
  `role="region"` landmarks named by the title: they never steal focus and
  never block the page.
- **Buttons.** Reject all, Accept all and (with `customize`) Customise, all
  in one row, Reject and Accept styled identically. With no optional
  categories there is a single OK button.
- **Preferences.** Customise opens the preferences: in place for `modal`, as
  a modal dialog for `bar` and `card`. Each category shows its label,
  description and a switch (`role="switch"`). A required one shows a fixed
  "Always on" instead. Optional switches start off. Footer: Reject all,
  Accept all, Save choices. Esc and the close button leave the preferences
  without saving; the banner stays until a real choice.
  - `list`: rows divided by hairlines (Luma).
  - `cards`: each category in a bordered card (FLORA).
  - `accordion`: rows that expand to show the description, with the switch on
    the row (Mercor, SchoolAI).
- **Trigger.** After a choice, `icon` shows a small round cookie button in
  the chosen bottom corner and `link` a small "Cookie settings" text button
  in the same place. Either opens the preferences, prefilled with the
  current choices. `none` leaves it to the host (`consent.open()`).
- **No flash.** The component renders nothing until mounted, then only if
  the store is undecided (or the preferences are open), so hydration never
  shows the banner to someone who already chose.
- **After a choice** the banner closes with the chat's exit motion, focus
  goes back to where it was if it was inside, and a visually hidden status
  region announces `labels.saved`.

### Extras

- `useConsent(store, id?)`: subscribes; returns `has(id)` or the state.
- `<ConsentGate consent category fallback?>`: renders its children only
  once the category is granted, for embeds such as video or maps.

### Labels

`title` ("Cookies"), `message` ("We use cookies to run this site and, with
your permission, to understand how it's used."), `accept` ("Accept all"),
`reject` ("Reject all"), `customize` ("Customise"), `ok` ("OK"),
`preferences` ("Cookie preferences"), `save` ("Save choices"), `close`
("Close"), `required` ("Always on"), `settings` ("Cookie settings": the
trigger's name and the link's text), `saved` ("Your cookie choices were
saved.").

## DOM and CSS

Root `[data-widgo-cc]` with `data-placement`, `data-side`, `data-position`,
`data-layout`, `data-surface`, `data-theme`, `data-styled`, `data-state`.
Parts use the `data-widgo-cc-*` prefix: `banner`, `title`, `message`,
`actions`, `accept`, `reject`, `customize`, `prefs`, `category`, `switch`,
`required`, `trigger`. `@widgo/react/consent.css` is standalone like
`feedback.css`: it declares every chat token with the chat's default under
`:where([data-widgo-cc])`.

## Sizes

New entries `consent` (target ≤ 4.25 KB) and `consent.css` (target ≤ 3 KB),
each budget set to the measured size rounded up to the next 0.25 KB. `index`
and `feedback` must not grow.

## Testing

Unit tests for the store: storage round trips (local, cookie, custom), the
version bump, expiry, a corrupt record, required categories, SSR (no
`window`). Integration tests for every placement, layout and trigger,
keyboard and focus, and the no-flash rule (a decided store renders nothing on
mount). Playwright e2e in Chromium and mobile WebKit for bar, card and modal,
the preferences, and a reload that keeps the choice.
