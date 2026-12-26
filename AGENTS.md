# Widgo Chat — rules for contributors and agents

`@widgo/react` is a small library of backend-agnostic React widgets (chat,
feedback, cookie consent, changelog, onboarding checklist, permission, while-away catch-up, compare shelf, edit conflict, delete impact, cart check and outbox), one entry per widget on a shared layer. These rules apply to every human and every automated agent working in this repo. If a
rule here conflicts with a tool's default, this file wins.

## Source of truth

| What                                | Where                                 |
| ----------------------------------- | ------------------------------------- |
| Spec (exact values, API, behaviour) | `docs/design/2026-12-12-v0.1-spec.md` |

Change behaviour only by changing the spec first, in the same PR.

## Product rules (non-negotiable)

1. **Small.** Gzip budgets are enforced by `pnpm size`. Never raise one
   without a written reason in the PR.

   | Entry            | Budget   |
   | ---------------- | -------- |
   | `index`          | 14.75 KB |
   | `adapters`       | 1 KB     |
   | `markdown`       | 2.5 KB   |
   | `emoji`          | 6 KB     |
   | `voice`          | 3 KB     |
   | `gif`            | 2 KB     |
   | `feedback`       | 4.75 KB  |
   | `consent`        | 3.75 KB  |
   | `changelog`      | 4.75 KB  |
   | `checklist`      | 4.25 KB  |
   | `permission`     | 9 KB     |
   | `away`           | 4.25 KB  |
   | `shelf`          | 10.25 KB |
   | `conflict`       | 7.85 KB  |
   | `impact`         | 7.5 KB   |
   | `cart`           | 10.3 KB  |
   | `outbox`         | 7 KB     |
   | `styles.css`     | 7.75 KB  |
   | `motion.css`     | 1.5 KB   |
   | `tools.css`      | 2.5 KB   |
   | `feedback.css`   | 3.75 KB  |
   | `consent.css`    | 3 KB     |
   | `changelog.css`  | 4 KB     |
   | `checklist.css`  | 3.75 KB  |
   | `permission.css` | 3.5 KB   |
   | `away.css`       | 3 KB     |
   | `shelf.css`      | 6 KB     |
   | `conflict.css`   | 4 KB     |
   | `impact.css`     | 3.5 KB   |
   | `cart.css`       | 3.75 KB  |
   | `outbox.css`     | 3.5 KB   |

2. **Zero runtime dependencies.** `react` and `react-dom` are peers only.
   Adding to `dependencies` requires an owner decision.
3. **Slots, not features.** Core ships behaviour and a frame. Nothing
   domain-specific goes in `src/`: no privacy notice copy, no emergency
   button, no mascot. Generic `Notice` and `Actions` parts are allowed;
   their words, icons and links stay with the host.
4. **React only. npm only.** No web component, no script embed, no copy-paste
   registry.
5. **Safe by default:**
   - no `innerHTML`/`dangerouslySetInnerHTML`;
   - URLs are allowlisted (`https`, `http`, `mailto`, `tel`);
   - no CSS injection from JS;
   - no telemetry;
   - no persistence by default.
6. **CSS:**
   - unlayered;
   - `[data-widgo-*]` attribute selectors;
   - px or tokens, never `rem`;
   - visual rules under `[data-styled="true"]`;
   - reduced-motion, print and forced-colors handled.

## Code

- TypeScript strict, `isolatedDeclarations`, ESM only.
- Named exports only (no default exports in `src/`).
- One responsibility per file. `src/core` is framework-free and must
  never import React.
- Each widget is its own entry (`src/feedback/` → `@widgo/react/feedback`,
  `src/consent/` → `@widgo/react/consent`, `src/changelog/` →
  `@widgo/react/changelog`, `src/checklist/` → `@widgo/react/checklist`,
  `src/permission/` → `@widgo/react/permission`,
  `src/away/` → `@widgo/react/away`,
  `src/shelf/` → `@widgo/react/shelf`,
  `src/conflict/` → `@widgo/react/conflict`,
  `src/impact/` → `@widgo/react/impact`,
  `src/cart/` → `@widgo/react/cart`,
  `src/outbox/` → `@widgo/react/outbox`), with its own standalone
  stylesheet. Code two widgets need lives in `src/core` or
  `src/react/shared/`; a widget never imports another widget's files, and
  chat users never pay for it. A new widget must not grow `index` or another
  widget's entry: check `pnpm build && pnpm size`, and keep the shared
  modules in the chunk groups of `tsdown.config.ts`.
- Formatting and linting with Biome: `pnpm format` to fix and `pnpm lint`
  to check. Don't hand-format, and don't disable rules inline without a
  comment explaining why.
- Comments explain _why_, not _what_. Match the surrounding style.

## Tests

The suites are split by kind:

| Kind        | Location            | Scope                                                                                                        |
| ----------- | ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Unit        | `test/unit/`        | Pure logic: store, stream runner, adapters, URL policy, markdown parser, CSS assertions. No React rendering. |
| Integration | `test/integration/` | React components with a real `createChat` store and a fake adapter, via Testing Library (happy-dom).         |
| E2E         | `e2e/`              | Playwright against `example/`, in Chromium and mobile WebKit (iPhone 15), including a hostile-host-CSS page. |

Rules:

- **Test first.** Write the failing test, watch it fail, then implement.
- Every bug fix lands with a test that reproduces it.
- **Coverage gate:** lines, functions and statements ≥ 90%, branches
  ≥ 85% (`pnpm test:coverage`).
- No snapshot tests for behaviour. Assert roles, attributes and text.
- Tests must not hit the network. Stub `fetch` and the adapters.
- Every widget has a case in `example/src/leaks.tsx`. `e2e/leaks.spec.ts` mounts and
  unmounts it over and over and fails if nodes, listeners or memory stay behind.

## Before you push

`pnpm check` must pass. It runs lint, typecheck, unit and integration
tests with coverage, build, `publint` + `attw`, and size-limit. CI runs
the same steps plus e2e.

## Git

- **Conventional Commits:** `feat(core): …`, `fix(react): …`, `test: …`,
  `docs: …`, `build: …`, `ci: …`, `chore: …`. The header is at most 100
  characters, in the imperative.
- One logical change per commit. Commit per plan task.
- **Never mention AI tools in commits or PRs.** That means no product or
  model names, no "Generated with" lines, and no AI
  `Co-Authored-By` trailers. The `commit-msg` hook rejects them.
- Never commit secrets, `.env` files, `dist/` or `coverage/`.
- `main` is protected. Work on a branch and open a PR. PRs use the
  template, add a changeset when published behaviour changes, and need
  green CI.
- Don't push, publish, tag or force-push unless the owner asks.

## Releases

Changesets handles versioning. Merging to `main` opens or updates a
"chore: version packages" PR. Merging that PR publishes to npm with
provenance (`release.yml`).

## Multi-agent work

- Only one agent writes to a checkout at a time. Reviewers are read-only.
- Delegated agents get a bounded task with exact files, interfaces and
  tests from the plan. Their output is verified (tests run, diff read)
  before it is accepted.
- No secrets in delegated prompts.

## Commands

| Command                                                  | What it does                                                      |
| -------------------------------------------------------- | ----------------------------------------------------------------- |
| `pnpm install`                                           | Install dependencies and set up git hooks                         |
| `pnpm test` / `pnpm test:unit` / `pnpm test:integration` | Run Vitest                                                        |
| `pnpm test:coverage`                                     | Run Vitest with coverage gates                                    |
| `pnpm e2e`                                               | Playwright (needs `pnpm exec playwright install chromium webkit`) |
| `pnpm lint` / `pnpm format`                              | Biome check / fix                                                 |
| `pnpm typecheck`                                         | `tsc --noEmit`                                                    |
| `pnpm build`                                             | tsdown → `dist/`                                                  |
| `pnpm size`                                              | Gzip budgets                                                      |
| `pnpm check`                                             | Everything CI runs except e2e                                     |
| `pnpm changeset`                                         | Record a release note                                             |
