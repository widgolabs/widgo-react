# @widgo/react

## 0.4.0

### Minor Changes

- 0f62e5f: Add a "while you were away" catch-up at `@widgo/react/away`, with its own `away.css`: pass your account's recent activity and returning visitors see what happened since they were last here, as an inline or corner card with counts or your own text, and a grouped, event or single-item list. It never shows on a first visit or a quick reload, survives reloads and slow data until it is dismissed, and works across tabs or with a last-seen time kept on your server. A `useWhileAway` hook gives you the same logic for your own design.
- a9f92c8: Add a cart check at `@widgo/react/cart`, with its own `cart.css`: when a saved cart no longer matches the shop, it shows what got dearer, cheaper, short or sold out before the person pays, and asks only about the changes that matter. Each can be accepted, swapped or removed, and undone until the order is confirmed. Three layouts (`list`, `receipt`, `steps`) in a dialog or in the page, replacements with their price difference, totals from the shop or the sum of what is kept, and an order that changes once more on the way without losing an answer. `useCartCheck` has the same behaviour without the interface, `compareCart` is the comparison alone, for the browser or a server, and `formatMoney` writes an amount in minor units.
- b5ea5c3: Add an edit conflict widget at `@widgo/react/conflict`, with its own `conflict.css`: when somebody else saved a record while it was being edited, it combines both versions by itself and asks only about the fields both people changed. Three layouts (`sides`, `swap`, `steps`) in a dialog or in the page, words that differ marked, a third answer in the person's own words, records deleted meanwhile, and a newer version that arrives halfway without losing a choice. `useConflict` has the same behaviour without the interface, and `mergeRecords` is the merge alone, for the browser or a server.
- 1988149: Add a delete impact widget at `@widgo/react/impact`, with its own `impact.css`: before somebody deletes something, it shows what goes with it, loaded or ready, and lets them deal with that first, such as moving the files somewhere else. Three layouts (`summary`, `checks`, `tree`) in a dialog or in the page, names loaded page by page, groups that block with a link to where to fix it, and three ways to confirm (`button`, `type`, `hold`). When the server says that the impact has changed, it points out what is new and asks again. `useImpact` has the same behaviour without the interface.
- 20818cf: Add an outbox widget at `@widgo/react/outbox`, with its own `outbox.css`, for people who work with a bad or no connection: it shows which changes are waiting, sends them when the connection is back, and lets a person retry, discard or review the ones that failed. Three layouts (`pill`, `bar`, `inline`) on a store without React, `createOutbox`, that keeps the order per key, backs off, can keep the changes in storage and share them between tabs, and gives every change an id that stays the same on each attempt. It sends at least once, so the server uses that id to do the work once.
- 831399e: Add a permission widget at `@widgo/react/permission`, with its own `permission.css`: ask for the camera, microphone, location or notifications in your own words, in a dialog, strip or block, before the browser does. After a block it shows the steps for the visitor's own browser and carries on by itself once access is back. `usePermission` is the same behaviour without the UI.
- 2c64061: Add a compare shelf at `@widgo/react/shelf`, with its own `shelf.css`: visitors drag, throw or press Keep to put things on a shelf while they browse, then see them side by side as cards or a table, with the rows that differ standing out. Five shelves (`tray`, `stack`, `bar`, `edge`, `zone`) that fit every screen from 320px up, mouse, touch and keyboard, items remembered between visits, and links that share a comparison.

### Patch Changes

- b8afbb2: Fix `VoiceButton` when the browser answers late: a microphone granted after you cancel is released, a quick restart keeps going, and a sent message no longer comes back into the field. You can also send or type while still dictating, and it carries on from what the field holds.
- b8afbb2: Long chats stream more smoothly with `timestamps` on: earlier messages no longer render again for every piece of a reply. The typewriter's timer stops once it has caught up, and only replies that can animate listen for the reduced-motion setting.

## 0.3.0

### Minor Changes

- 59bf46d: Add a "What's new" changelog widget at `@widgo/react/changelog`, with its own `changelog.css`: pass your entries and get a launcher with an honest unread badge, a popover, drawer or modal in three layouts, and an optional one-time toast or spotlight for the newest update.
- 3e3b36e: Add an onboarding checklist at `@widgo/react/checklist`, with its own `checklist.css`: pass your steps and whether each is done, and show them inline or behind a floating pill, drawer or modal, as a list, accordion or split view with a bar, ring or count. Progress always matches your `done` flags, optional steps don't count, and once dismissed it stays dismissed.
- a9f8827: Add a cookie consent widget at `@widgo/react/consent`, with its own `consent.css`: a small consent store plus a banner in bar, card or modal form, preferences in three layouts and an optional reopen button. Reject is always as easy as accept, and visitors who already chose never see the banner flash.
- a481a85: Add a feedback widget at `@widgo/react/feedback`, with its own `feedback.css`: one component with six placements, five rating scales, an optional comment or tag follow-up and a choice of press animations. The chat's launcher and dialog handling now live in a shared layer both widgets use, with no change to the chat.

## 0.2.0

### Minor Changes

- 651c5fe: Add message tones: a reply whose `data.tone` is a short lowercase token is exposed as `data-widgo-tone` on its message element, so hosts can style individual replies with plain CSS. The library ships no tone styles.

## 0.1.0

### Minor Changes

- fcb9efc: Reply avatars, verdict animations, two dictation styles and custom panel backgrounds.
  
  - `avatarPlacement?: "header" | "messages" | "both"` moves the same `avatar` node beside replies, as a 28px face in a 36px gutter under the last assistant bubble of each run. The render function also receives `{ message }` there. `Chat.MessageAvatar` exposes the part.
  - `feedback` takes `animation?: "none" | "pop" | "burst" | "bounce"` (default `pop`); the pressed icon fills and animates only when a verdict is set. The choice is `data-feedback-animation` on the root.
  - `VoiceButton` takes `variant?: "simple" | "aura" | "wave"`: a composer-wide aura with a stop button, or a 24-bar `getUserMedia` + `AnalyserNode` waveform with cancel and confirm. `voice` rises from 1.5 KB to 3 KB for those two styles; it is still its own entry and the core never imports it.
  - `background?: string | { light: string; dark: string }` writes `--widgo-panel-bg-light` and `--widgo-panel-bg-dark` through React's `style` object, never a stylesheet. `--widgo-panel-bg` resolves them per theme, and gradients use `data-panel-bg="image"` with theme rules because `light-dark()` cannot hold an image. The host owns the text contrast on its background.
  - `glow` now drifts a soft haze behind the composer and up into the panel; `frosted` blurs and saturates more, and frosts the header and composer.
  - With `tools`, the photo button joins the tools row at 32px with the same hover and press; without tools it keeps its place.
  - Fixes: a pressed verdict no longer loses its accent fill to the shared hover tint, and a chosen reply option keeps `--widgo-accent-fg` when it is disabled history. Stacked suggestions and actions centre their labels and icons.
  - Labels: `voiceCancel`, `voiceConfirm`.
  
  Budgets: `index` rises from 12.5 KB to 13 KB and `styles.css` from 7.25 KB to 7.75 KB, to fit the reply avatar, like animations and custom panel backgrounds.
- fcb9efc: Add emoji, voice and GIF tools to the composer, each as its own entry so the core stays small.
  
  - `Chat.Composer` and `ChatWidget` take a `tools` slot, drawn in a `[data-widgo-tools]` row before attach and send.
  - `useComposer()` exposes `insert`, `addFiles`, `sendAttachment`, `focus`, `getDraft`, `setDraft` and `disabled`.
  - `chat.send` accepts ready-made `Attachment`s beside `File`s. They are never uploaded, are marked `done`, and never reach the adapter as `files`.
  - `@widgo/react/emoji`: `EmojiButton` with a searchable, keyboard-driven picker of about 400 built-in emoji and an in-memory recents row.
  - `@widgo/react/voice`: `VoiceButton` dictating through the browser's speech-to-text, with interim results and a quiet recording state.
  - `@widgo/react/gif`: `GifButton` with a debounced, abortable search that the host backs with its own API key; the library ships no key and calls no GIF API.
  - `@widgo/react/tools.css` styles the three tools, with the same card look as the menu and the same frosted treatment.
  
  Budgets: `index` rises from 12 KB to 12.5 KB for the composer API, the tools slot and twelve new labels. The new entries are budgeted at 6 KB (`emoji`), 1.5 KB (`voice`), 2 KB (`gif`) and 2.5 KB (`tools.css`), and `styles.css` stays at 7 KB.
- fcb9efc: Add follow-up suggestions: the `suggestions` chunk and `push({ suggestions })` set `Message.suggestions` on a reply, and the widget shows the latest settled reply's suggestions in the suggestions area above the composer. They reuse the `suggestions` prop's layout, send their text on click, clear as soon as the reader sends anything, and never fall back to the starter list.
- fcb9efc: Add generic notice and action presets with composable parts: `notice` and `actions` on `<ChatWidget>`, plus `Chat.Notice`, `Chat.NoticeDismiss`, `Chat.Actions` and `Chat.Action`. Add opt-in photo attachments through `attachments` on the widget and composer, `chat.send(text, files)`, and `Message.attachments`; adapters receive the files of the latest user message.
- fcb9efc: Add four opt-in variants on top of the preset and its parts. `menu` puts a keyboard-driven header menu before Expand, with host entries and an optional "start new conversation" item that resets the chat. `home` opens the panel on a big greeting with a "Start a conversation" row and a host-owned conversation list; picking one calls the new `chat.load(messages)`, which replaces the conversation and aborts any run. `surface` chooses a `glow` aura or a `frosted` blur, and `mobile="sheet"` docks the small-screen panel below the top edge with a grab handle and a dimmed, tappable backdrop. New parts: `Chat.Menu`, `Chat.MenuTrigger`, `Chat.MenuItem`, `Chat.Home`, `Chat.Conversations` and `Chat.Back`; new labels: `menu`, `newConversation`, `startConversation`, `conversations` and `back`; new token: `--widgo-glow`. Everything is opt-in. Gzip budgets stay at 12 KB for `index` and 7 KB for `styles.css`.
- 1ccf402: First release: a tiny, backend-agnostic chat widget for React with SSE and plain-text adapters, an opt-in Markdown renderer and composable `Chat.*` primitives.
- fcb9efc: Open the panel as a bottom sheet on small screens by default. `mobile="fullscreen"` keeps the edge-to-edge modal; `sheet` docks the panel to the bottom with a dimmed backdrop and a grab handle.
  
  Both mobile modes are now placed against the visual viewport: `visualViewport` `resize` and `scroll` write the visible height and offset while the panel is open on a coarse pointer, so the header stays at the top and the composer stays above the on-screen keyboard. Opening a small-screen panel pins the page at its scroll offset and restores it on close, which fixes the header being pushed above the visible area on iOS Safari when the host page was already scrolled.
- fcb9efc: Add opt-in reply presets: a `caption` notice that scrolls with the conversation, `bubbles` and `tiles` layouts for suggestions and actions, timestamps, like/dislike feedback, clickable options inside a reply, `thinking` styles and a title badge. Core gains `Message.options`, `Message.feedback`, `Attachment.status`, the `options` chunk and `chat.rate()`. The `styles.css` budget rises from 5.5 to 7 KB because every new layout and state is drawn in CSS and stays opt-in, so the default widget is unchanged.
- c8f7c1f: Redesign the default styles (layered surfaces, a filled composer, calmer motion) and add an unread badge on the launcher and message popups for replies that arrive while the panel is closed. `ChatState` gains `unread`, `ChatWidget` gains `popups`, and `Chat.Popups` is a new part. New tokens: `--widgo-surface`, `--widgo-shadow`, `--widgo-launcher` and `--widgo-launcher-fg`; `--widgo-radius` is now 20px. Thinking replies show a morphing orb, a shimmering label that ticks between steps, and a soft streaming caret.
- fcb9efc: Reply entrances, avatar specs, a bubble typing indicator and quieter verdicts.
  
  - `replyAnimation?: "grow" | "fade" | "blur" | "typewriter" | "slide" | "none"` on `ChatWidget` and `Chat.Root`, exposed as `data-reply-animation`. Default `grow`. Every style lets the bubble grow with the streamed text; nothing reserves its final box. `grow`, `fade`, `blur` and `slide` and the streamed runs live in the new opt-in `@widgo/react/motion.css`; `typewriter` reveals at about 60 characters a second with the existing streaming caret. Markdown replies keep one wrapper and restart its beat instead of being split.
  - `thinking="bubble"` puts the three typing dots inside the reply's own bubble: the same `[data-widgo-message]` element keeps its fill and grows as the text replaces the dots.
  - `avatar` also takes an `AvatarSpec`: an image `{ src, alt? }` or initials `{ initials, color?, gradient? }`. Image URLs are `https:`, `http:`, relative, `blob:`, or a raster data URI; SVG data URIs are refused. An image failure falls back to a neutral glyph. Initials take a contrast-safe text colour. `avatarShape?: "circle" | "rounded"` defaults to `circle`. Nodes and render functions keep working, and no avatar is drawn when the prop is omitted.
  - `feedback` takes `background?: boolean` (default `false`): without it the buttons never paint a circle, in any state, and a verdict reads by the accent colour and filled glyph; the focus ring stays. The thumbs-down is a dedicated mirrored path, not a rotated copy, and both glyphs are nudged to their optical centre.
  - Row suggestions are single-line pills sized to their text: whole pills wrap onto the next row, and an over-wide pill ellipsises instead of growing taller.
  - New exports: `AvatarSpec`, `AvatarImage`, `AvatarInitials`, `AvatarContent`, `AvatarShape` and `ReplyAnimation`.
  
  Budgets: new `motion.css` entry at 1.5 KB (758 B measured). `styles.css` stays within 7.75 KB (7.67 KB) by moving the feedback keyframes to `motion.css`. `index` rises from 13 KB to 14.5 KB (14.3 KB measured): the previous 13 KB budget had 30 B of headroom, and the streamed-run renderer, typewriter clock and avatar-spec renderer are runtime work no stylesheet can carry.

### Patch Changes

- fcb9efc: Polish from a design review: a visible empty send button with 5.4:1 contrast, 24px touch targets for the notice dismiss and attachment remove buttons, a 3:1 composer focus ring, tabular times, styled file chips, press feedback on the remaining buttons, and gentler launcher motion. The `styles.css` budget rises from 7 KB to 7.25 KB to fit these accessibility and polish fixes.
  
  Borderless defaults: the header no longer has a tinted band or divider, suggestions, reply options and home rows are filled instead of outlined, and actions gain a `flat` variant that is now the default (`outline` stays available). Action icons line up with their labels.
- fcb9efc: Harden streamed replies and URL handling.
  
  - `fetchSSE` and the store drop malformed `options` and `suggestions` items, so an unexpected backend payload cannot take the widget down.
  - The SSE reader accepts CR-only line endings and drops a single event larger than 1 MB instead of buffering it without end.
  - A streaming Markdown reply is re-parsed on a beat (at most every 120ms) and once more when it settles, instead of on every delta.
  - Links render their parsed URL; attachment images accept only `http:`, `https:` and `blob:`; an avatar data URI must be a bare raster `data:image/(png|jpeg|webp|gif)` with an optional `;base64`.
