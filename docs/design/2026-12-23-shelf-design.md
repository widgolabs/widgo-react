# Shelf widget — design

Status: built · 2026-12-23

## Why

People choosing between things (flats, flights, laptops, articles) juggle tabs.
Shops solve it with checkboxes and a compare bar, tied to one platform. Shelf is
a small place on the page where a visitor keeps things: drag an item to it or
press Keep, carry on browsing, then see the kept items side by side. It is the
sixth widget on the shared layer.

## Goals

- `import { Shelf, ShelfItem, KeepButton, useShelf } from "@widgo/react/shelf"`.
- Works for any item, on any React site, with no backend.
- Dragging feels physical, with a mouse and with a finger.
- Five genuinely different shelves behind one `variant` prop.

## Non-goals

- No cart, quantities, prices maths, accounts, sync, or analytics.
- No reordering inside the shelf, no several-shelves UI, no file drops. A drop
  chooses the place of the new item; what is already there keeps its order.
- No AI. A host can pass `useShelf().items` to anything it likes.

## Anti-goals (failure even if it works)

- **Drag only.** Everything a drag does, `KeepButton` does with a click or a key.
- **Hijacked scrolling or clicks.** On touch a drag starts with a long press, so
  a swipe always scrolls. A plain click on a link inside an item still works;
  the click that ends a drag never fires.
- **Lost items.** A shared link never replaces what the visitor kept, and an
  interrupted animation never costs an item.
- **Other widgets paying bytes.** Existing entries must not grow.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, no `innerHTML`, URLs allowlisted, CSS
unlayered with `[data-widgo-*]` selectors, px or tokens, visual rules under
`[data-styled="true"]`, reduced motion, print and forced colors handled. Test
first, coverage gates as in AGENTS.md.

## The idea: things stand on it, and they have weight

The first version was a dark pill with small square thumbnails in it, which is
what everyone has. A design pass made it a real shelf. Each change serves that
one idea:

| Change                                                                       | Why                                                                   |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `tray` and `bar`: upright cards behind a low front lip, each at its own lean | A shelf is something things stand on; a row of squares is a toolbar   |
| The neighbours part where an item is held, and it is inserted there          | The visitor sees where it will go before letting go                   |
| A landing drops the last few pixels, settles, and nudges its neighbours      | Weight                                                                |
| An item can be thrown                                                        | A flick is how a hand moves things; carrying them all the way is work |
| The compare view grows out of the shelf                                      | It is the shelf's content seen closer, not another window             |
| Rows that match step back; "Only differences" hides them                     | A marker on nearly every row marks nothing                            |
| `stack`: a plate during a drag, and a pile that grows and fans out           | A small pile in a corner is easy to miss from across the screen       |
| Everything pressable gives under a press; nothing animates for a key         | Feedback for the hand; a key is repeated too often to wait for        |

Two things from that pass were left out for size, in the order it gave:

- **Pulling a card off the shelf to remove it.** It needs a second kind of drag
  with its own hold, target and flight. The remove button does the job.
- **Cards that travel into the compare columns.** The view scales and fades from
  the shelf's place instead.

## API

```tsx
import { KeepButton, Shelf, ShelfItem } from "@widgo/react/shelf";
import "@widgo/react/shelf.css";

const fields = [
  { key: "price", label: "Price" },
  { key: "weight", label: "Weight" },
];

export function Laptops({ laptops }: { laptops: Laptop[] }) {
  return (
    <>
      {laptops.map((l) => {
        const item = {
          id: l.id,
          title: l.name,
          image: l.photo,
          href: `/laptops/${l.id}`,
          fields: { price: l.price, weight: l.weight },
        };
        return (
          <ShelfItem key={l.id} item={item}>
            <LaptopCard {...l} />
            <KeepButton item={item} />
          </ShelfItem>
        );
      })}
      <Shelf variant="tray" fields={fields} />
    </>
  );
}
```

### `ShelfEntry` (the item)

`id: string` (stable), `title: string`, `image?: string` (through
`safeAvatarSrc`), `href?: string` (relative or allowlisted, same rule as the
checklist's action links), `fields?: Record<string, string | number>`. Plain
data only: it is stored as JSON. Without an image, the thumbnail is the title's
first letter.

### `<Shelf>` props

| Prop                                                  | Values                                            | Default         |
| ----------------------------------------------------- | ------------------------------------------------- | --------------- |
| `variant`                                             | `tray`, `stack`, `bar`, `edge`, `zone`            | `tray`          |
| `compare`                                             | `cards`, `table`, `false`                         | `cards`         |
| `fields`                                              | `{ key: string; label: string }[]`                | `[]`            |
| `differences`                                         | `boolean`: set the rows whose values differ apart | `true`          |
| `max`                                                 | `number`                                          | `4`             |
| `position`                                            | `end`, `start` (`stack` corner, `edge` side)      | `end`           |
| `storageKey`                                          | `string`; `null` keeps it in memory               | `"widgo-shelf"` |
| `share`                                               | `{ resolve, param? }`, see Sharing                | off             |
| `open`, `defaultOpen`, `onOpenChange`                 | the compare view                                  | closed          |
| `onCompare`                                           | `(items) => void`, when Compare is pressed        | —               |
| `onChange`                                            | `(items) => void`, after the kept items change    | —               |
| `surface`, `theme`, `labels`, `unstyled`, `className` | as on the other widgets                           | as there        |

`compare={false}` keeps the Compare button and only calls `onCompare`, for hosts
with their own compare page. If neither is given there is no Compare button.
`onChange` follows the store, so reading what was stored on load doesn't fire it.

`ShelfItem`: `item`, `storageKey?`, plus div attributes; renders one `div`.
`KeepButton`: `item`, `storageKey?`, `labels?`, `unstyled?`, plus button
attributes; `aria-pressed`, toggles. Children replace its default text.
`useShelf(storageKey?)` returns `{ items, max, has, add, remove, toggle, clear }`.
All of them meet through one framework-free store per `storageKey`: no
provider. `storageKey={null}` is therefore one page-wide shelf in memory, not
one per component. `add` returns `"added" | "already" | "full"`.

### Variants

| Variant | At rest                                                                                                                                  | While an item is dragged                                                  |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `tray`  | A dark floating ledge, bottom centre: cards standing behind its lip, faint outlines for the free places, "2 kept" and Compare on the lip | The cards part at the nearest gap                                         |
| `stack` | Kept thumbnails fanned in a pile in a corner, a count under it. Pressing it opens a list with Compare                                    | A plate appears behind it; the pile leans, grows and fans out as it nears |
| `bar`   | The whole bottom edge as a ledge: the count, "Pick 2 to 4 to compare", Clear all, Compare                                                | The bar lifts, the hint says "Drop here to keep it", and the cards part   |
| `edge`  | Slim tab docked to the side with the count; a mouse over it or a press slides out a column of thumbnails and Compare                     | It slides out by itself, and the thumbnails part                          |
| `zone`  | Only a small count pill, which opens the same list as `stack`                                                                            | The page fades a little and a wide upload area appears, see below         |

- With nothing kept, every variant stays hidden until a drag starts or the first
  item is kept, so the widget never sits on a page unused.
- On a ledge each card leans 1 to 3 degrees. The lean comes from the item's id,
  so it is the same on every render. A card under a mouse or with focus rises
  5px and straightens, and the lip shows its title in place of the count.
- `tray` and `bar` always show at least four places (or `max`, if fewer).
- `edge` doesn't open on focus alone, so a keyboard user can tab past it. A
  press pins it. It stays out for 1.2s after a landing.
- The lists of `stack` and `zone` close on Esc and a press outside.
- Every thumbnail has a remove button (visible on hover and focus, always on
  touch) named "Remove {title}". Removing moves focus to the next one, or the
  previous; after the last one, to the widget's root (in the compare view, to its
  close button).
- Compare needs two items; before that it is `aria-disabled`, and pressing it
  says what is missing.
- Cards scroll sideways rather than overflow, down to 320px.
- Safe-area insets are respected at the bottom and, on a phone on its side, at
  the ends.

### The drop area of `zone`

People know this one from uploading a picture, so it is drawn as one and not as
something of our own: a single soft grey surface with a thin dashed outline, and
in its middle a picture with a small plus, "Drop here to keep it" and, quieter,
"1 of 4 kept".

- The outline is an SVG rect, because CSS leaves the length of its dashes to the
  browser. The surface is sized so that every side holds whole dashes and every
  corner exactly three. It has 3:1 against the grey, in both themes.
- With an item over it the fill goes one step stronger, the outline darkens (in
  the dark theme both get lighter) and the icon lifts 4px, in 180ms.
- The held item would hide the words, so each of the three lines fades as the
  item covers it.
- A full shelf shows the same area muted, with "The shelf is full.", and nothing
  in it reacts.
- The page behind fades halfway towards its own background instead of darkening.
  On a darkened page the grey would look white.

### Every screen

Checked from 320x568 to 2560x1440, on a phone's side, with twice the text size,
with German-length words and right to left:

- Every control is at least 44px for a finger, though it may look smaller.
- The lips of `tray` and `bar` wrap. A long count takes two lines in `tray`; in
  `bar` Compare moves to a line of its own. Under 640px `bar` shows either the
  hint or "Clear all", whichever is of use at that moment.
- The drop area is about a third of the screen's height, from 120 to 200px, so it
  never fills a phone on its side. It is at most 760px wide.
- `edge` and the lists are never higher than the screen and scroll inside, with
  Compare always in view. On a phone on its side the list of `stack` opens beside
  the pile, as there is no room above it.
- The compare view is a sheet under 640px of width and under 480px of height. Its
  close button keeps to the corner however many lines the header takes.

### Dragging

- Pointer events, not HTML5 drag and drop, so it works on touch and the moving
  picture can be styled.
- Mouse and pen: starts after 6px of movement. Touch: after a 220ms hold with
  less than 8px of movement; an earlier move is a scroll. After pick-up,
  touchmove is prevented until the drag ends. iOS only honours a non-passive
  listener that was there when the touch started, so it is always attached. The
  context menu from the long press is suppressed during a drag only.
- Never starts from an `input`, `textarea`, `select`, `button`, contenteditable
  or `[data-widgo-no-drag]`. Native image and link dragging is prevented.
- **The ghost.** A 132px square picture with the title under it, which the
  `Shelf` renders and places with a transform per frame, never through React
  state. It eases from the item to the pointer, tilts with horizontal speed (at
  most 8 degrees) and shrinks as it nears the shelf, where the title fades. The
  source item is dimmed.
- **The target** is the shelf's box grown by 48px. Over it: `data-over`.
  It is looked at every frame and at the release, not only on a move: an empty
  shelf slides in during the drag and may arrive under a pointer that has
  already stopped. An item that was only held, never moved, isn't dropped.
- **Making room.** Over `tray`, `bar` and `edge` the place nearest the pointer
  opens and the others slide aside with a transition, so it follows the pointer
  back and forth. The drop inserts there (`add(entry, at)` in the store).
  `stack`, `zone`, `KeepButton` and `useShelf` add to the end. A full shelf, or
  one that already has the item, makes no room.
- **Throwing.** A release outside the target still counts when the pointer was
  moving at 0.6px/ms or more over its last 80ms and that path, flown on for
  250ms, comes within reach. Slower, short or past it, the item goes back.
  Speed is measured with the events' own timestamps: a busy page handles moves
  late and all at once, which would look like a different speed.
- **The store changes at the drop or the press.** The flight is only a picture
  of it, so nothing is lost if it is cut short.
- **Landing.** The ghost flies onto the place of its new card (220ms), which
  then drops the last 8px and settles with one small overshoot while its
  neighbours give way (170ms): under 400ms together. In `edge` when closed and in
  `zone` it goes into the tab or pill.
- Elsewhere, on Esc, `pointercancel` or window blur it flies back (200ms) and
  nothing changes. Full or already kept: the shelf shakes once, the reason is
  announced, and the item flies back.
- `KeepButton` uses the same flight from its own item when pressed with a
  pointer. From the keyboard the item is simply there.
- Reduced motion: no flight, tilt, lean towards the pointer, settling or shake;
  things fade in place. The cards keep their resting lean, which is a place and
  not a movement.

### Compare view

A modal dialog (a sheet on phones, either way up) using the shared dialog
helpers, opened by Compare, closed by Esc, the backdrop or the close button, returning focus. It
grows from the shelf's place (280ms) and shrinks back to it (200ms); opened with
a key it is just there. The sheet slides up.

- `cards`: one column per item with a large image, title (a link with `href`),
  its fields under it, and a remove button. Rows line up across the columns. A
  dashed "Add another" card fills the next place while below `max`; pressing it
  closes the view.
- `table`: a real `<table>` with items as column headers and fields as row
  headers; the first column sticks while the rest scrolls sideways.
- `differences`: rows whose values aren't all equal get `data-differs` and are
  set in full ink at a heavier weight; the others get `data-same` and recede to
  the muted colour (still 4.5:1). Screen readers hear "Differs" after the row's
  name. "Only differences" hides the matching rows; it is there only when it
  would hide some rows and leave some.
- A missing field shows "—". Dropping to one item keeps the view open; dropping
  to none closes it.

### Sharing

With `share={{ resolve, param = "shelf" }}` the compare view has a "Copy link"
button. The link is the current URL with `?shelf=id1,id2` (each id
`encodeURIComponent`-ed). Only ids travel, never titles or images, so a crafted
link can't put words on the host's page. If the clipboard refuses, the link is
shown selected in a read-only field. On load, if the parameter is there, at most
`max` ids go to `resolve(ids): ShelfEntry[] | Promise<ShelfEntry[]>` and the
compare view opens on the returned items as a visiting set, headed "Shared with
you", with "Keep these" to add them (up to `max`). The visitor's own shelf is
untouched until then. A rejected or empty `resolve` opens nothing. Closing
removes the parameter with `history.replaceState`.

### Storage

`localStorage[key]` holds the entries as JSON, validated on read: anything
malformed is dropped, item by item. Blocked or full storage falls back to
memory. Other tabs follow through the `storage` event. Nothing renders kept
items before hydration.

### Announcements

A polite live region: "{title} kept. 2 of 4.", "{title} removed.", "Shelf
cleared.", "The shelf is full.", "{title} is already kept.", "Link copied."

### Labels

`shelf` ("Your shelf"), `keep` ("Keep"), `kept` ("Kept"), `count` ("{count}
kept"), `compare` ("Compare"), `compareTitle` ("Compare"), `hint` ("Pick 2 to
{max} to compare"), `drop` ("Drop here to keep it"), `dropCount` ("{count} of
{max} kept", in the drop area of `zone`), `remove` ("Remove {title}"), `clear` ("Clear all"), `add` ("Add another"), `close`, `copyLink`
("Copy link"), `copied` ("Link copied"), `shared` ("Shared with you"),
`keepShared` ("Keep these"), `differs` ("Differs"), `onlyDifferences` ("Only
differences"), `announceKept`, `announceRemoved`, `announceCleared`, `full`,
`already`.

## DOM and CSS

Listed in the spec's Shelf section. `@widgo/react/shelf.css` is standalone and
declares the chat's tokens at zero specificity, like the other sheets.
`ShelfItem` and `KeepButton` live outside the root, so their rules hang off
their own attributes, and `KeepButton` carries its own tokens and `data-styled`.

Look: black, white and greys from the tokens. No accent colour, no gradients.
Movement is transform and opacity only.

## Sizes

| Entry       | First target | After the design pass | Measured |
| ----------- | ------------ | --------------------- | -------- |
| `shelf`     | 6.5 KB       | 8 KB                  | 10.25 KB |
| `shelf.css` | 4.5 KB       | 5.5 KB                | 6 KB     |

`shelf` is over its ceiling even without the two parts left out above. No one
piece explains it. Of about 26 KB minified, the shelf with its five structures is
7.1, the compare view with sharing 4.3, the row that parts and settles 3.5, the
drag controller 2.8, the store 2.3, the ghost 1.8 and the item with its button
1.6. Getting under 8 KB would take a feature away, such as sharing or a compare
style, and that is the owner's choice. The budget is the measured size rounded up
to the next 0.25 KB. No other entry grew.

`shelf.css` went from 5.5 KB to 6 KB for the upload area and for fitting every
screen: the touch targets, the wrapping lips, the lists on a phone's side and the
insets. What could be simplified first was.

## Testing

Unit: store (add, add at a place, full, already, remove, clear, corrupt storage,
blocked storage, storage event, null key, one per key), the lean, drag maths,
the throw (towards, away, near miss, slow, still) and the start/cancel state
machine, share encode/decode, the stylesheet's rules. Integration: every variant
and compare style, making room and inserting in both directions, landing with
and without reduced motion, KeepButton, focus after remove, announcements, link
safety, sharing, SSR. E2E in Chromium and mobile WebKit: a real mouse drag for
each variant, drop outside, the landing's exact place, parting in LTR and RTL, a
throw with a mouse and a finger, Esc, click-through after a drag, touch scroll
does not drag, reload keeps items, compare, shared link, reduced motion. One
spec takes every variant and both compare views through eleven screen sizes, and
checks that nothing scrolls sideways, is cut short, covered or off the screen.
