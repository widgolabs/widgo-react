# CartCheck widget — design

Status: built · 2026-12-26

## Why

A cart is saved on Monday and paid for on Friday. By then the oat milk costs
more, the bread is sold out and delivery has a new price. Shops either change
the total and say nothing, or stop at "some items are unavailable" and leave the
person to find out which. CartCheck compares the saved cart with what the shop
has now, shows every difference in one place, and asks only about the ones that
matter. It is the eleventh widget on the shared layer.

## Goals

- `import { CartCheck, useCartCheck, compareCart } from "@widgo/react/cart"`.
- No surprise at payment: the total that is confirmed is the total that was shown.
- Only changes that matter ask for a decision, and each can be accepted, swapped
  or removed.
- Three genuinely different ways to go through them behind one `variant` prop.
- `compareCart` is pure and works on its own, also on a server.

## Non-goals

- It is not a cart: no quantity steppers, no coupons, no "add more".
- It takes no payment and holds no card.
- No fetching, no storage. The host passes both carts in.
- No currency conversion.

## Anti-goals (failure even if it works)

- **A price nobody agreed to.** Nothing that costs more is accepted for the
  person, except a rise the host has declared too small to ask about, and that
  one is still shown.
- **A made-up total.** When the host prices the order, the widget never shows its
  own sum in place of theirs.
- **Pressure.** No countdowns, no "only 2 left!", no warning colours. Removing
  takes one press, on a button of the same size as the one that accepts.
- **A replacement chosen for the person.**
- **Other widgets paying bytes.** Existing entries must not grow.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, no `innerHTML`, CSS unlayered with
`[data-widgo-*]` selectors, px or tokens, visual rules under
`[data-styled="true"]`, reduced motion, print and forced colors handled. Test
first, coverage gates as in AGENTS.md. Image and link URLs go through the
existing URL policy.

## API

```tsx
import { CartCheck } from "@widgo/react/cart";
import "@widgo/react/cart.css";

export function Checkout({ saved, current, order, similar, watch, toPayment, toShop }: Props) {
  return (
    <CartCheck
      before={saved}
      now={current}
      replacements={(line, { signal }) => similar(line.id, signal)}
      onNotify={(lines) => watch(lines)}
      onConfirm={async (result) => {
        const answer = await order(result); // the server prices it again
        if (answer.changed) return { now: answer.cart };
        toPayment(answer.id);
      }}
      onEmpty={toShop}
    />
  );
}
```

```ts
type Cart = {
  currency: string; // ISO 4217, one per cart
  lines: CartLine[];
  fees?: { id: string; name: string; amount: number }[]; // delivery, service, discounts
  total?: number; // as the shop has it, with tax and discounts
};
type CartLine = {
  id: string;
  name: string;
  image?: string;
  href?: string;
  quantity: number;
  price: number; // for one, in minor units: 1240 is €12.40, ¥1,240 and KWD 1.240
  variant?: string;
  rule?: { min?: number; max?: number; step?: number }; // only read from `now`
  replaces?: string; // only read from `now`: the id this one was put in for
};
```

### `<CartCheck>` props

| Prop                                       | Values                                                                   | Default                                  |
| ------------------------------------------ | ------------------------------------------------------------------------ | ---------------------------------------- |
| `before`                                   | the cart as it was saved                                                 | —                                        |
| `now`                                      | the same cart as the shop has it now; `undefined` while that isn't known | —                                        |
| `variant`                                  | `list`, `receipt`, `steps`                                               | `list`                                   |
| `placement`                                | `dialog`, `inline`                                                       | `dialog`                                 |
| `tolerance`                                | a rise of at most this many minor units a line is told, not asked        | `0`                                      |
| `replacements`                             | `(line, { signal }) => lines`, or a promise of them                      | no swapping                              |
| `getTotal`                                 | `(result, { signal }) => number`, or a promise of it: the host's total   | the sum                                  |
| `onNotify`                                 | `(lines) => void`: offers "Tell me when it's back"                       | not offered                              |
| `onConfirm`                                | `(result) => void \| { now }`, or a promise of it                        | required                                 |
| `onEmpty`                                  | the same, for an order with nothing left in it                           | no button                                |
| `onCancel`                                 | `(result) => void`, when closed without confirming                       | —                                        |
| `open`, `onOpenChange`                     | controlled visibility                                                    | open while there is something to look at |
| `locale`                                   | for money and plurals                                                    | the reader's                             |
| `theme`, `labels`, `unstyled`, `className` | as on the other widgets                                                  | as there                                 |

`useCartCheck(options)` takes the options without the look and returns the state
(`status`, `rows`, `changes`, `picks`, `left`, `total`, `empty`, …) with
`choose`, `acceptAll`, `offer`, `retryTotal`, `result` and `confirm`.
`status` is `idle` when nothing changed.

`compareCart(before, now, { tolerance })` returns `rows` (the whole order, in its
order), `changes` (the rows with a difference), `before`, `now` and `difference`.

`formatMoney(amount, currency, locale)` is exported too, so a host's own words
round the same way.

### Kinds of change

| Kind       | When                                                  | Asks                                   | In "accept all" |
| ---------- | ----------------------------------------------------- | -------------------------------------- | --------------- |
| `up`       | one costs more; a fee rose, is new or a discount went | yes, unless the rise is in `tolerance` | yes             |
| `down`     | one costs less; a fee fell or went                    | no                                     | —               |
| `currency` | the cart is in another currency now                   | yes                                    | yes             |
| `fewer`    | fewer can be had than were wanted                     | yes, with the lower quantity proposed  | yes             |
| `rule`     | a quantity rule moved the quantity                    | yes                                    | yes             |
| `gone`     | missing from `now`, or there with quantity 0          | yes                                    | no              |
| `replaced` | the shop put another product in (`replaces`)          | yes                                    | no              |
| `added`    | in `now` only                                         | yes, unless it is free                 | no              |

A line has as many kinds as apply and stays one row. It asks if any of them asks.

### Gaps in the brief, and what was chosen

- **One currency per cart**, not per line. Mixed carts can't be added up, so they
  can't be written down. If `now` is in another currency than `before`, every
  line has the kind `currency`, no `up` or `down`, and there is no difference in
  the total: both are shown, each in its own.
- **Minor units come from ISO 4217, in a small table of our own.** `Intl` in some
  engines uses CLDR's display digits instead, which are 0 for HUF or IDR where
  payment providers count two. That would show an amount a hundred times too high,
  and a server and a browser could disagree. The digits are passed to
  `Intl.NumberFormat` explicitly.
- **Amounts are formatted from a decimal string**, never divided, so large totals
  keep their last digit.
- **Bad amounts throw.** A price that isn't a safe integer is a `RangeError` naming
  the line. Rounding it would hide a mistake in money. From `onConfirm` or
  `replacements` it counts as a failure of that call, so the checkout stays up.
- **What `now` says about quantity.** Its `quantity` is what can be had. If that
  breaks the line's `rule`, the nearest allowed quantity below is proposed, or the
  minimum. A rule that changes nothing about this order isn't mentioned.
- **`tolerance` is per line**, in minor units, on the rise times the quantity. A
  percentage would need rounding and would hide more on dear things. It doesn't
  cover new lines or another currency.
- **Told rows have no buttons.** The host said they don't need an answer. A hook
  user can still call `choose` on them.
- **A fee can only be accepted.** Nobody can take delivery out of an order here;
  "Back to cart" is the way out.
- **The shop's replacement and a new line** ask, and "accept all" leaves them
  alone, since taking another product is a choice of product, not of price. A free
  extra is told.
- **Undecided rows count in the total as the shop has them.** The new total is
  what will be paid if everything is accepted, and falls as things are removed.
- **Ready replacements** are what `replacements` returns without a promise. One
  prop does both, and no loading state shows.
- **When replacements load.** In `list` and `receipt` when "Swap" is pressed; in
  `steps` when the step of a sold-out line comes up, as the cards are the step.
- **A replacement's price difference** is for the whole line against what the line
  cost before, because that is what changes in the total. `quantity` defaults to
  the quantity that was wanted.
- **"Tell me when it's back"** is a choice like the others: undone in place, and
  handed to `onNotify` once the order went through.
- **Host totals.** `now.total` holds for the order exactly as `now` has it. Once a
  choice changes what is kept, `getTotal` is asked. While it answers, the last
  total stays, dimmed, "Updating the total" stands in for the difference, and
  Confirm waits, because a total that is about to change can't be agreed to. If it
  fails, it can be tried again. With `now.total` but no `getTotal`, a changed order
  shows "Shown at payment" rather than a sum of ours. An old total is only
  compared when both come from the same source.
- **The answer to a re-priced order.** `{ now }` from `onConfirm` is the order that
  was sent, priced again. Lines removed before are not expected in it and stay
  removed. An accepted line stays accepted at the same quantity and at most the
  agreed price; a swap likewise. Anything else asks again and is marked "New". A
  swap missing from the answer is sold out.
- **A new `now` prop while it is open** is the saved cart again, so a swap missing
  from it stays. A new `before` is another cart and starts over.
- **Everything left out.** "There's nothing left in this order" stands where the
  total was, with one button that calls `onEmpty`. Sold-out rows nobody answered
  count as left out, so nobody has to dismiss ten of them to leave. The rows stay,
  so everything can still be undone or swapped.
- **"Accept all" is in `list` and `receipt` only.** `steps` is there to look at one
  thing at a time, and there it would answer questions that aren't in sight.
- **Replacement cards don't link anywhere.** The whole card picks it, and a link
  inside a label would leave the checkout by a slip of the finger.
- **The × is only in the dialog.** Part of a page has nothing to close; "Back to
  cart" is there in both.
- **An answer that equals the saved cart** leaves nothing to look at, so the status
  is `idle` and the widget goes. The host's next step is the same as when nothing
  had changed.
- **Duplicate ids.** Two lines with the same id (one shirt, two sizes) pair up in
  order, first with first. Each row has its own `key`.

## Behaviour

The store in `src/core/cart.ts` has the statuses `idle`, `open`, `saving`,
`failed` and `done`.

- A row with an answer can be changed or undone until the order is confirmed.
- `confirm` does nothing while a question is open, the total is pending, or a
  confirm is running. Pressing the button then moves to the first open row.
- A failed confirm keeps every choice.
- Late answers are dropped: replacements by row, totals by request, confirms by
  run. Each request gets a signal that aborts when it is replaced or unmounted.
- After `done` only a different `now` opens it again, so a host may save the new
  cart first.
- Closing while a confirm runs is allowed. If it then fails or the cart changed
  again, the panel comes back.

**The server must price the order again.** What comes back from a browser is a
wish, not a price list. The README says so next to `onConfirm`.

## Variants

- **`list`**: a row per change. Picture with the quantity on it, name, what
  changed, old and new price at the end, the choices below. Told rows are the same
  without choices. 520px.
- **`receipt`**: the whole order in one narrow column without pictures: quantity,
  name, amount. Changed lines are marked in place with a bar at the start and
  their choices. Fees follow, then the old and the new total. 440px.
- **`steps`**: one open change at a time, large, with the replacements as a grid of
  cards. Answering goes on by itself, except after picking a card, where "Next"
  does, so cards can be compared. The end is a review of every change with its
  answer, and only there can the order be confirmed. 520px.

`dialog` is a modal, a bottom sheet under 640px. `inline` sits in the checkout
page and measures its own width.

## Labels

Every word is in `labels`, with `{amount}`, `{name}`, `{count}`, `{quantity}` and
so on filled in. Counts take a form per plural category. Defaults are short and
say what changed, not who is to blame.

## Accessibility

- The dialog takes focus itself, so its title is read. Escape closes it; focus
  returns to where it was.
- Each row is a list item; its buttons carry the product's name. After an answer
  focus goes to "Undo" in the same row, never to the page.
- Replacements are native radio buttons in a labelled group.
- Old and new prices have hidden words, as a line through a number isn't read.
- The new total is announced politely, once it has been still for half a second:
  arrow keys in the replacements change it with every press.
- "New" and "Removed" are words, never only a tint.
- Confirm is `aria-disabled`, not disabled, so it can say what is missing.

## DOM and CSS

Attributes start with `data-widgo-ct`. The stylesheet declares the chat's tokens
like the other widgets, adds `--widgo-ct-width`, and changes layout by container
width. 44px targets on coarse pointers. In forced colors edges are drawn; on paper
nothing is.

What stands in for a total ("Shown at payment", or that it didn't load) is on the
total's own line, so "Total" never stands alone. The dialog's middle scrolls and
keeps at least 112px; with less room than that, as with very large text on a small
phone, the whole panel scrolls instead.

## Motion

Transitions of `transform` and `opacity` only. The panel comes in over 250ms and
leaves in 180ms, a step comes in from its side over 200ms, buttons give to 0.97.
With reduced motion only opacity moves.

## Performance

Rows subscribe to their own answer and replacements, so one answer renders that
row and the summary; a test counts it with 200 rows. New objects with the same
content cost one string comparison. There are no observers or global listeners,
and the only timer is the one that waits to announce a total.

## Build

Like the conflict widget: `cart/index` stays free of the client directive so
`compareCart` runs on a server, `cart-compare` is a chunk for it, and `cart-ui`
holds the interface and the store. `core/url.ts` gets a group of its own: a group
takes what it imports along, and otherwise `index`, `markdown`, `gif` and `shelf`
would load the cart for it.

## Sizes

| Entry      | Target  | Measured | Budget  |
| ---------- | ------- | -------- | ------- |
| `cart`     | 7 KB    | 10 262 B | 10.3 KB |
| `cart.css` | 3.75 KB | 3 727 B  | 3.75 KB |

`cart` is over its target. The comparison and the store alone are about 4.7 KB: exact
money, kinds of change that combine, the host's totals, swaps with their races, and
pricing an order again without losing an answer. The three variants, the
replacements and the review take about 4.5 KB more, and the words about 1 KB.
Getting under 7 KB means dropping a variant and the second pricing, which are the
point of the widget. No existing entry grew.

## Testing

- **Unit**: money in 0, 2, 3 and 4 digits, huge and negative; the table of kinds and
  their combinations; duplicate ids, `__proto__` ids; the store with races, late
  answers, double submits, re-pricing; a seeded property test that the total is the
  sum of what is kept; the stylesheet's rules.
- **Integration**: every variant and placement, keyboard, focus, announcements, SSR,
  StrictMode, failing promises, unmounting, render counts.
- **E2E**: the flows in a browser, and the layout from 320 to 2560px with long words,
  RTL, large text and wide fonts.
- **Leaks**: open, busy and pending unmounts.
