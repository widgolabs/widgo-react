# Feedback widget — design

Status: draft for approval · 2026-12-22

## Why

`@widgo/react` is growing from one widget (chat) into a small library of drop-in
React widgets. Feedback is the second widget. It should prove the pattern for
the ones after it: one import per widget, shared building blocks, styles picked
per part with props, exactly like the chat's `position`, `mobile` and
`surface` props.

## Goals

- `import { Feedback } from "@widgo/react/feedback"`, one component, zero config
  beyond `onSubmit`.
- Every visual choice is a prop with a small fixed set of styles (below). Any
  combination works.
- Reuse the chat's tokens, theme (light/dark), surfaces, motion and a11y
  conventions so the two widgets look like one family on the same page.
- Pull the launcher button and the open/close state out of chat into a shared
  layer the feedback widget (and later widgets) use.

## Non-goals

- No survey builder: one rating, one optional follow-up, one thank-you. No
  multi-question flows, branching, or logic per score.
- No hosted backend, no storage, no analytics. The host gets the result in
  `onSubmit` and sends it wherever it likes.
- No targeting or triggers (show after N visits, on exit intent). The host
  decides when to render or open it.
- No screenshot capture in core.

## Anti-goals (failure even if it works)

- Chat users pay bytes for feedback: the `index` entry must not grow beyond
  the shared-layer refactor (target: no net growth).
- The chat's behaviour or DOM changes because of the refactor. All 658 chat
  tests and E2E stay green with no test edits except imports.
- Domain copy in core (no "How likely are you to recommend…" default that
  can't be replaced; defaults are neutral and every string is a label).

## Constraints (from AGENTS.md)

Zero runtime deps; React peers only. Gzip budget enforced by size-limit. No
`innerHTML`. CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual
rules under `[data-styled="true"]`, reduced-motion / print / forced-colors
handled. Test first; coverage ≥ 90% lines/functions/statements, ≥ 85% branches.
Spec first: this design becomes a `## Feedback` section in the spec in the
same PR as the code.

## API

```tsx
<Feedback
  placement="popover" // inline | popover | modal | drawer | banner | tab
  scale="faces" // thumbs | faces | stars | numbers | nps | none
  followUp="comment" // comment | tags | both | none
  reveal="after-rating" // always | after-rating
  onSubmit={(result) => send(result)}
/>;
```

| Prop                                  | Values                                                                                                             | Default         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------- |
| `placement`                           | `inline`, `popover`, `modal`, `drawer`, `banner`, `tab`                                                            | `inline`        |
| `scale`                               | `thumbs`, `faces`, `stars`, `numbers`, `nps`, `none`                                                               | `thumbs`        |
| `points`                              | `faces`: 3 or 5; `numbers`: 5 or 7                                                                                 | 5               |
| `followUp`                            | `comment`, `tags`, `both`, `none`                                                                                  | `comment`       |
| `reveal`                              | `always`, `after-rating`                                                                                           | `after-rating`  |
| `tags`                                | `string[]`; required when `followUp` has tags                                                                      | —               |
| `position`                            | `end`, `start` (popover, tab, drawer side)                                                                         | `end`           |
| `surface`, `theme`                    | same values as chat                                                                                                | same as chat    |
| `open`, `onOpenChange`, `defaultOpen` | controlled/uncontrolled open for popover, modal, drawer, banner, tab                                               | uncontrolled    |
| `labels`                              | partial `FeedbackLabels` (title, question, low/high end labels, placeholder, send, thanks, close, per-point names) | neutral English |
| `onSubmit`                            | `(result: FeedbackResult) => void \| Promise<void>`                                                                | required        |
| `thanks`                              | `ReactNode` slot replacing the thank-you body                                                                      | —               |
| `children`                            | slot rendered above the send button (consent checkbox, screenshot picker…)                                         | —               |

```ts
type FeedbackResult = {
  scale: Scale; // which scale produced `rating`
  rating: number | null; // thumbs: 0|1, faces/stars/numbers: 1..points, nps: 0..10, none: null
  comment?: string;
  tags?: string[];
};
```

`onSubmit` returning a promise shows a sending state; a rejection returns to
the form with an error line (label `error`) and keeps the input.

Placement behaviour:

- `inline`: a card in normal flow. No open state. After thanks it stays as the
  thank-you card.
- `popover`: shared launcher button in the corner; panel opens above it, same
  geometry and mobile sheet as chat.
- `modal`: centred `<dialog>` via `showModal()`. Opened by the host (`open`).
- `drawer`: `<dialog>` docked to the `position` side, full height.
- `banner`: fixed bar at the bottom edge holding the scale; follow-up expands
  the bar upward. Dismiss button closes it.
- `tab`: vertical "Feedback" tab fixed to the `position` edge, middle of the
  viewport; it opens the same panel as `popover`, anchored beside the tab.

Flow, all placements: rating → (follow-up, revealed per `reveal`) → send →
thanks. `scale="none"` starts at the follow-up. `followUp="none"` submits on
rating, with no send button.

## Accessibility

- Scales are radio groups (`role="radiogroup"`, arrow keys move, one tab stop);
  thumbs are a two-option radio group. Each point has an accessible name from
  `labels` (faces: "Very bad"…"Very good"; numbers/nps: the number plus end
  labels on the extremes).
- Tags are toggle buttons (`aria-pressed`).
- Dialog placements trap focus via native `<dialog>`, return focus to the
  opener, close on Esc. Thanks is announced through the shared announcer.

## Shared layer (refactor of chat)

Extract from chat, without behaviour change:

- `src/core/disclosure.ts`: framework-free open/close store (`open`, `close`,
  `toggle`, `subscribe`, `getState`) that chat's store composes.
- `src/react/shared/launcher.tsx`: the launcher button reading a small
  `DisclosureContext` instead of `useChatContext`. Chat's `Launcher` becomes a
  thin wrapper adding unread state.
- Dialog open/close helpers from `panel.tsx` (`show`/`showModal` handling,
  Esc, backdrop click, focus return) move to `src/react/shared/dialog.ts`.
- CSS tokens already live in `styles.css`; feedback styles go in a new
  `feedback.css` that relies on the same custom properties.

## Packaging

- New entry `feedback/index` in `tsdown.config.ts` and `exports`
  (`./feedback`, `./feedback.css`), `"use client"` banner.
- New size budgets: `feedback` and `feedback.css`, set to measured size
  rounded up to the next 0.25 KB, with the reason in the PR.
- AGENTS.md and README move from "chat widget" to "widgets", with a Feedback
  section in the README and in the spec.

## Site

widgo.dev gets a Feedback page in the playground with the same per-part
pickers the chat playground uses. Follows once a release is on npm
(separate PR in widgo-site).

## Decided

- Same repo, separate import (`@widgo/react/feedback`), shared base extracted
  from chat.
- Placements, scales and follow-ups as listed, from the Mobbin review.
- Host owns copy, tags, consent, screenshot and destination.

## Calls made during review (owner to check)

- **Chat and feedback on one page.** Both default to the `end` corner. A
  popover feedback and the chat launcher would overlap, so the README shows
  `position="start"` or `placement="tab"` for that case; no auto-stacking.
- **CSS is standalone.** `feedback.css` declares the same custom properties
  with the same defaults as `styles.css`, so feedback-only users don't load
  the chat stylesheet. If both are loaded, the shared tokens agree.
- **After thanks.** `inline` keeps the thank-you card. Floating placements
  show thanks, then reset to a fresh form the next time they open.
- **Shared code and bundles.** `feedback/index` imports the shared launcher
  and dialog helpers directly; tsdown splits them into a shared chunk, so
  loading both entries doesn't duplicate them.

## Left to the builder

- Exact visual values (sizes, gaps, radii) taken from the chat's existing
  tokens; faces drawn as inline SVG icons in the chat's icon style, not emoji.
- Internal file split under `src/feedback/`.
- Whether `banner` animates height or uses the existing motion stylesheet.
