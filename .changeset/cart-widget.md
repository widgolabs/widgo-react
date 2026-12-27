---
"@widgo/react": minor
---

Add a cart check at `@widgo/react/cart`, with its own `cart.css`: when a saved cart no longer matches the shop, it shows what got dearer, cheaper, short or sold out before the person pays, and asks only about the changes that matter. Each can be accepted, swapped or removed, and undone until the order is confirmed. Three layouts (`list`, `receipt`, `steps`) in a dialog or in the page, replacements with their price difference, totals from the shop or the sum of what is kept, and an order that changes once more on the way without losing an answer. `useCartCheck` has the same behaviour without the interface, `compareCart` is the comparison alone, for the browser or a server, and `formatMoney` writes an amount in minor units.
