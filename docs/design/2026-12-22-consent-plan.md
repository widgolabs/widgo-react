# Cookie consent widget — implementation plan

**Goal:** ship `@widgo/react/consent`: a framework-free consent store and one
`<CookieConsent>` component, plus `useConsent` and `<ConsentGate>`, with a
standalone `consent.css`.

**Design:** `docs/design/2026-12-22-consent-design.md` (decided; build it as
written, anti-goals included).

## Global constraints

- Zero runtime dependencies; React peers only. No `innerHTML`.
- `index` (14.52 KB) and `feedback` (4.63 KB) must not grow.
- The consent entry imports only `src/core/*`, `src/react/shared/{button,dialog}`
  and `src/react/icons`; nothing from the chat (`slot.tsx`, `context.ts`
  except types). Checked in the built chunks.
- CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual rules under
  `[data-styled="true"]`, reduced motion, print and forced colors.
- Test first; coverage ≥ 90 % lines/functions/statements, ≥ 85 % branches.
- Baseline: 58 test files, 727 tests, all green.

## File map

| File                          | Responsibility                                                          |
| ----------------------------- | ----------------------------------------------------------------------- |
| `src/core/consent.ts`         | `createConsent(options)`: storage adapters, record parse/validate, API. |
| `src/consent/types.ts`        | Public component types.                                                 |
| `src/consent/labels.ts`       | `defaultConsentLabels`.                                                 |
| `src/consent/use-consent.ts`  | `useConsent(store, id?)`, hydration-safe; `ConsentGate`.                |
| `src/consent/preferences.tsx` | Category list in `list`, `cards`, `accordion`, switches, footer.        |
| `src/consent/consent.tsx`     | `CookieConsent`: placements, trigger, mount rule, focus, status.        |
| `src/consent/index.tsx`       | Entry barrel.                                                           |
| `src/consent.css`             | Standalone stylesheet.                                                  |

## Interfaces

```ts
type ConsentCategory = { id: string; label: string; description?: string; required?: boolean };
type ConsentStorage = "local" | "cookie" | { get(): string | null; set(value: string): void };
type ConsentState = {
  decided: boolean;
  categories: Record<string, boolean>;
  at: string | null;
  open: boolean;
};
type ConsentRecord = { version: string; at: string; categories: Record<string, boolean> };
interface Consent {
  categories: readonly ConsentCategory[];
  version: string;
  get(): ConsentState;
  getState(): ConsentState;
  subscribe(l: () => void): () => void;
  has(id: string): boolean;
  record(): ConsentRecord | null;
  acceptAll(): void;
  rejectAll(): void;
  save(choices: Record<string, boolean>): void;
  reset(): void;
  open(): void;
  close(): void;
}
```

`open` lives in the state so the component and a footer link share it.
`getState` aliases `get` so the store has the chat store's shape.

## Tasks

1. **Store** (`src/core/consent.ts`, `test/unit/consent.test.ts`). Tests
   first: defaults (undecided, required true, optional false); `acceptAll`,
   `rejectAll`, `save` (partial, required stays on, unknown ids dropped);
   local round trip; cookie round trip and attributes (`Max-Age` in seconds,
   `Secure` on https); custom storage; version bump, expiry, corrupt JSON,
   missing id, wrong types all undecided; `reset` clears; `open`/`close`;
   storage that throws; no `window` (SSR) never touches storage.
2. **Hooks** (`src/consent/use-consent.ts`, `test/integration/consent-hooks.test.tsx`):
   `useConsent` with a server snapshot that is the undecided state, so
   hydration never mismatches; `ConsentGate` with `fallback`.
3. **Preferences** (`src/consent/preferences.tsx`, `test/integration/consent-preferences.test.tsx`):
   switches (`role="switch"`, `aria-checked`), "Always on" for required,
   prefilled draft, the three layouts, accordion `aria-expanded`, footer.
4. **Component** (`src/consent/consent.tsx`, `test/integration/consent.test.tsx`):
   no-flash mount rule; bar/card regions; modal with `showModal`, Esc and
   `cancel` ignored on the banner; buttons equal and in one row, single OK;
   Customise opens preferences (modal dialog for bar/card, in place for
   modal); Esc/close leave without saving; trigger none/icon/link reopening
   prefilled; `consent.open()` from outside; focus restore; status
   announcement; `onChange`; exit motion via `afterTransition`; SSR render.
5. **CSS** (`src/consent.css`, `test/unit/consent-styles.test.ts`): token
   parity with `styles.css`, scoping, styled switch, media queries.
6. **Packaging**: tsdown entry `consent/index` with the client banner and the
   css copy; `package.json` exports `./consent`, `./consent.css`; attw
   exclusion; minify-css checks; size-limit entries at measured size rounded
   up to the next 0.25 KB; example vite alias, tsconfig path, build input.
7. **Docs**: `## Consent` in the spec, README section (Consent Mode recipe,
   footer `consent.open()`), README sizes, AGENTS budgets and entry list,
   type-checked README examples in `test/types/readme-examples.tsx`.
8. **Example and e2e**: `example/consent.html`, `example/src/consent.tsx`
   with `?placement= ?layout= ?trigger= ?side= ?position= ?surface= ?theme=
   ?dir=rtl ?customize=0 ?storage=cookie ?reset`; `e2e/consent.spec.ts`.
9. **Changeset**: `@widgo/react` minor.
