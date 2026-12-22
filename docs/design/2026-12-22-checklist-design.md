# Onboarding checklist widget — design

Status: decided · 2026-12-22

## Why

"Get started: 3 of 5 done" checklists are one of the most effective onboarding
patterns, and the tools that provide them (Appcues, Userpilot, Intercom
Checklists) cost hundreds a month and inject their own scripts. The widget
itself is simple: a list of steps the host already knows how to complete, a
progress indicator, and a way to put it away. Checklist is the fifth widget on
the shared layer after chat, feedback, consent and changelog.

## Goals

- `import { Checklist } from "@widgo/react/checklist"`: one component that
  shows the host's steps and progress, inline or floating.
- The host stays the source of truth for what is done. The widget never marks
  a step done on its own.
- Every visual choice is a prop with a small fixed set of styles. Any mix
  works.
- The same family look as the other widgets: the chat's tokens, `surface`,
  `theme`, `unstyled` and `className`.

## Non-goals

- No product tours, tooltips anchored to page elements, or highlighting.
- No storage of step progress, no backend, no analytics. The host passes
  `done` on each step.
- No branching, gating or scoring (points, leaderboards).

## Anti-goals (failure even if it works)

- **Nagging.** A floating checklist never opens by itself, and once
  dismissed it stays dismissed for that visitor.
- **Lying progress.** The count and the bar always match the `done` flags
  the host passes. Hidden or optional steps never count against progress.
- **Other widgets paying bytes.** The `index`, `feedback`, `consent` and
  `changelog` entries must not grow.
- **Domain copy that can't be replaced.** Every string is a label; steps
  come from the host.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, gzip budgets enforced by size-limit. No
`innerHTML`. CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual
rules under `[data-styled="true"]`, reduced-motion, print and forced-colors
handled. Test first; coverage gates as in AGENTS.md. Spec first: this design
becomes a `## Checklist` section in the spec in the same PR as the code.

## API

```tsx
import { Checklist, type ChecklistStep } from "@widgo/react/checklist";
import "@widgo/react/checklist.css";

const steps: ChecklistStep[] = [
  { id: "profile", title: "Add your logo", description: "Shown on every invoice.", done: true },
  {
    id: "client",
    title: "Add your first client",
    description: "Name and email are enough to start.",
    action: { label: "Add client", onClick: () => router.push("/clients/new") },
    done: false,
  },
  {
    id: "bank",
    title: "Connect a bank account",
    action: { label: "Connect", href: "/settings/bank" },
    done: false,
  },
];

<Checklist
  steps={steps}
  placement="floating" // inline | floating | drawer | modal
  layout="accordion" // list | accordion | split
  progress="bar" // bar | ring | count
  done="check" // check | strike
  onComplete={() => track("onboarding_done")}
/>;
```

### `ChecklistStep`

| Field         | Type                                                     | Notes                                     |
| ------------- | -------------------------------------------------------- | ----------------------------------------- |
| `id`          | `string`                                                 | stable                                    |
| `title`       | `string`                                                 | required                                  |
| `description` | `ReactNode`                                              | optional                                  |
| `action`      | `{ label: string; onClick?: () => void; href?: string }` | a button, or a link with `href`           |
| `done`        | `boolean`                                                | required; the host's truth                |
| `optional`    | `boolean`                                                | shown with an "Optional" tag; not counted |

### Props

| Prop                                  | Values                                                     | Default             |
| ------------------------------------- | ---------------------------------------------------------- | ------------------- |
| `steps`                               | `ChecklistStep[]`                                          | required            |
| `placement`                           | `inline`, `floating`, `drawer`, `modal`                    | `inline`            |
| `layout`                              | `list`, `accordion`, `split`                               | `list`              |
| `progress`                            | `bar`, `ring`, `count`                                     | `bar`               |
| `done`                                | `check`, `strike`                                          | `check`             |
| `position`                            | `end`, `start` (floating launcher and panel, drawer side)  | `end`               |
| `dismissible`                         | `boolean`: a "Dismiss" control                             | `true`              |
| `storageKey`                          | `string`; `null` turns persistence off                     | `"widgo-checklist"` |
| `open`, `defaultOpen`, `onOpenChange` | open state of floating, drawer, modal                      | closed              |
| `onComplete`                          | `() => void`, once when the last counted step becomes done | —                   |
| `onDismiss`                           | `() => void`                                               | —                   |
| `onStepAction`                        | `(step) => void`, beside the step's own `onClick`          | —                   |
| `title`, `description`                | header copy (also in `labels`)                             | labels              |
| `surface`                             | `solid`, `glow`, `frosted`                                 | `solid`             |
| `theme`                               | `light`, `dark`                                            | the OS              |
| `labels`                              | `Partial<ChecklistLabels>`                                 | neutral English     |
| `unstyled`, `className`               | as on the chat                                             | `false`, —          |

- **Placements.**
  - `inline`: a `<section>` card in the page flow, named by its title
    (HoneyBook, Substack).
  - `floating`: a small launcher pill in the chosen bottom corner showing
    the title and progress ("Get started · 2 of 5", with the bar or ring),
    which opens the checklist as a popover above it, or the bottom sheet
    under 640px (Langdock). Uses the shared launcher and dialog handling.
  - `drawer`: full height on the chosen side (Navan), opened by the
    floating pill or by `open`.
  - `modal`: centred over a dimmed page (PayPal, Front), opened by `open`
    or the pill.
- **Layouts.**
  - `list`: one row per step: status circle, title, description, and the
    action as a small button on the row (Substack, Slack).
  - `accordion`: rows that expand to show the description and the action;
    the first not-done step starts expanded (Navan, Searchable). Expansion
    is a `button` with `aria-expanded`.
  - `split`: step titles on one side, the selected step's description and
    action on the other; the first not-done step starts selected (Copilot,
    Circle). Under 480px of panel width it falls back to `accordion`.
- **Progress.** `bar`: a thin bar with "2 of 5" beside it. `ring`: a small
  circular ring with the fraction inside (PayPal). `count`: the text only.
  All three use a `role="progressbar"` with `aria-valuenow`, `aria-valuemax`
  and `aria-valuetext` ("2 of 5 done").
- **Done steps.** `check`: a filled check circle; `strike`: the title struck
  through and muted. Done steps keep their position.
- **Complete.** When every counted step is done, the header shows
  `labels.complete` ("You're all set") and `onComplete` fires once per
  storage key. Floating placements then show the dismiss control prominently;
  nothing hides automatically.
- **Dismiss.** Hides the widget and stores that in `storageKey`, so it stays
  hidden on later visits. `onDismiss` fires. With `storageKey={null}` the
  dismissal lasts for the page's lifetime only.
- **Announcements.** A step turning done is announced in a visually hidden
  status region ("Add your first client done. 3 of 5 done.").

### Labels

`title` ("Get started"), `description` (none by default), `progress`
("{done} of {total} done"), `complete` ("You're all set"), `dismiss`
("Dismiss"), `open` ("Open checklist": the pill's name when the title isn't
enough), `close` ("Close"), `optional` ("Optional"), `stepDone` ("{title}
done").

## DOM and CSS

Root `[data-widgo-ck]` with `data-placement`, `data-layout`, `data-progress`,
`data-done`, `data-position`, `data-surface`, `data-theme`, `data-styled`,
`data-state`, `data-complete`. Parts use the `data-widgo-ck-*` prefix:
`panel`, `header`, `title`, `progress`, `list`, `step` (`data-done`,
`data-optional`, `data-expanded`), `status`, `step-title`, `step-body`,
`action`, `detail`, `dismiss`, `pill`. `@widgo/react/checklist.css` is
standalone like the other widget sheets: it declares every chat token with
the chat's default under `:where([data-widgo-ck])`.

## Sizes

New entries `checklist` (target ≤ 4.5 KB) and `checklist.css` (target ≤
3.5 KB), each budget set to the measured size rounded up to the next
0.25 KB. Existing entries must not grow.

## Testing

Unit tests for progress (optional steps, all done, none), dismissal storage
and `onComplete` once. Integration tests for every placement, layout,
progress and done style, the accordion and split selection rules, actions
(button and link), keyboard and focus, announcements, controlled open.
Playwright e2e in Chromium and mobile WebKit for inline, floating (pill and
popover, bottom sheet on mobile), drawer and modal, completing steps from
the example's controls, and dismissal surviving a reload.
