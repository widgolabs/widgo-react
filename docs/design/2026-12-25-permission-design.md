# Permission widget — design

Status: decided · 2026-12-25

## Why

Sites fire the browser's permission prompt cold. People block it, the browser
remembers, and nothing on the page tells them how to undo it. Permission asks
first in the page's own words, points at the browser's prompt while it is
open, and, when access is blocked, shows the steps for the visitor's own
browser and carries on by itself once access is back. That recovery step is
the reason the widget exists. It is the sixth widget on the shared layer.

## Goals

- `import { Permission } from "@widgo/react/permission"`: camera, microphone,
  location and notifications, one or several at a time.
- `usePermission`, the same behaviour without the UI, on the same
  framework-free store.
- Say what is really wrong. Unblock steps appear only for a block they can
  fix.
- Never ask twice: what the browser hands over goes to the host.
- The family look: the chat's tokens, `surface`, `theme`, `unstyled` and
  `className`.

## Non-goals

- No other permissions (clipboard, screen sharing, Bluetooth).
- No device picker, preview or level meter. The host has the stream.
- No "continue without the camera". The host decides what is optional and
  asks for less.
- No push subscription. The widget gets the permission; the host subscribes.

## Anti-goals (failure even if it works)

- **A cold prompt.** Nothing prompts on mount, on focus or on a change event.
  Only a press does.
- **A fake prompt.** The sketch is a picture: grey bars, tilted, hidden from
  assistive tech, nothing to press.
- **A light left on.** A stream nobody takes is stopped, including one that
  arrives after unmount.
- **Wrong directions.** Steps come from official help pages, or the generic
  guide is used.
- **Other widgets paying bytes.** Existing entries must not grow.

## Constraints (from AGENTS.md)

Zero runtime deps, React peers only, gzip budgets enforced by size-limit. No
`innerHTML`. CSS unlayered, `[data-widgo-*]` selectors, px or tokens, visual
rules under `[data-styled="true"]`, reduced-motion, print and forced-colors
handled. Test first; coverage gates as in AGENTS.md. This design becomes a
`## Permission` section in the spec in the same PR as the code.

## API

```tsx
import { Permission } from "@widgo/react/permission";
import "@widgo/react/permission.css";

<Permission
  permissions={[
    { name: "camera", reason: "So your team can see you." },
    { name: "microphone", reason: "So your team can hear you." },
  ]}
  open={open}
  onOpenChange={setOpen}
  onGrant={({ takeStream }) => join(takeStream())}
/>;
```

### Props

| Prop                                  | Values                                                                     | Default         |
| ------------------------------------- | -------------------------------------------------------------------------- | --------------- |
| `permissions`                         | `{ name, reason? }[]`: `camera`, `microphone`, `location`, `notifications` | required        |
| `placement`                           | `dialog`, `strip`, `block`                                                 | `dialog`        |
| `ask`                                 | `reasons`, `picture`, `plain` (the dialog's look)                          | `reasons`       |
| `hint`                                | `drawing`, `arrow`, `none` (while the browser's prompt is open)            | `drawing`       |
| `open`, `defaultOpen`, `onOpenChange` | open state of the `dialog` placement                                       | closed          |
| `onGrant`                             | `(grant) => void`: everything asked for is allowed                         | —               |
| `onStatusChange`                      | `(state) => void`, including the first check                               | —               |
| `onDismiss`                           | `() => void`                                                               | —               |
| `request`                             | `(names) => Promise<{ stream?, position? } \| void>`                       | the browser's   |
| `storageKey`                          | `string`; `null` keeps "Not now" for this mount only                       | `null`          |
| `guides`                              | `Partial<Record<PermissionGuideId, PermissionGuide>>`                      | the built-ins   |
| `title`, `description`                | copy (also in `labels`)                                                    | labels, reasons |
| `surface`, `theme`, `labels`          | as on the other widgets                                                    |                 |
| `unstyled`, `className`               | as on the other widgets                                                    | `false`, —      |

`usePermission({ permissions: ["camera"], onGrant, onStatusChange, request })`
returns `{ status, permissions, prompting, request }`.

### States

Each permission has its own status, and the widget's status is the most
pressing of them.

| Status        | Means                                   | What is shown                |
| ------------- | --------------------------------------- | ---------------------------- |
| `checking`    | the first look at the Permissions API   | nothing                      |
| `ready`       | can be asked for                        | the ask                      |
| `asking`      | a request is running                    | the hint                     |
| `granted`     | allowed                                 | nothing, ever                |
| `dismissed`   | the prompt was closed without a choice  | the ask, offering it again   |
| `blocked`     | this site is blocked in the browser     | the browser's guide          |
| `system`      | the operating system blocks the browser | the operating system's guide |
| `missing`     | no such device                          | what is wrong, "Try again"   |
| `busy`        | another app or tab has the device       | what is wrong, "Try again"   |
| `failed`      | anything else, such as no position fix  | what is wrong, "Try again"   |
| `unsupported` | the browser has no such API             | what is wrong                |
| `insecure`    | not a secure context                    | what is wrong                |
| `frame`       | the frame isn't allowed to ask          | what is wrong                |

### Telling them apart

The insecure, frame and unsupported checks come first and never prompt. Firefox
and Safari can't say what their frame allows, so there the frame is found out
by asking: a refusal within 200 ms in a cross-origin frame is `frame`. A block
the browser remembers looks the same from inside, and "open it in its own tab"
is the way out of both. After a failed request, the error and a fresh
Permissions API query decide:

1. `NotFoundError`, `OverconstrainedError`: `missing`. With camera and
   microphone together, `enumerateDevices` says which one.
2. `NotReadableError`, `AbortError`: `busy`.
3. Denied, and the message names the system, or the API says `granted`:
   `system`. The site is allowed, so what refused is outside the browser.
4. Denied, and the API says `denied`: `blocked`. The other permissions keep
   their own answer, so a partial result shows per permission.
5. Denied, and the API still says `prompt`: `dismissed` if somebody had time
   to answer, `blocked` if it failed within 200 ms, because then no prompt was
   shown. That is how a browser that remembers a refusal without reporting it
   behaves.
6. Denied with no Permissions API: `blocked`.

### Decisions

Gaps in the brief, each with the simplest choice.

- **`placement` defaults to `dialog`.** It is first in the list and the only
  one that uses `ask`. The strip is the first choice among the two in-page
  forms.
- **The host opens the dialog**, as with the other modals. Opening it later
  when access is already granted shows nothing and goes straight to `onGrant`,
  so one press handler serves new and returning visitors. Mounted open, it
  shows nothing and starts nothing.
- **The grant is taken, not given.** `onGrant` gets `takeStream()`. If it
  isn't called before the callback returns, the tracks are stopped. A callback
  that only logs can't leave the camera light on.
- **Order: notifications, location, then camera and microphone.**
  Notifications need the press's activation most. The stream comes last, so
  none is held while something else is still refused. A position already
  obtained is reused on retry. The first refusal ends the round.
- **A granted permission stays granted** for the life of the store. Some
  browsers forget it when the stream stops, and the widget must not come back
  for that.
- **Continuing by itself** needs a sign that the visitor wants it: a press, or
  the guide being open. It happens only when the API reports every permission
  as `granted`, so it can't prompt. If a setting goes back to "ask", the ask
  returns and waits for a press.
- **"Not now"**, ×, Esc and the backdrop all close the dialog and call
  `onDismiss`. In the strip and block, only "Not now" dismisses; the others
  close the guide.
- **An allowed site can still be refused** by the system or for want of a device.
  A dialog opened with access already granted stays out of sight, but wanted,
  until its request is over, so that reason can show. The strip and block render
  nothing while the API says `granted`.
- **The `picture` ask has two cards**, as its reference does: the first two
  permissions, or a tick and the only one.
- **Where two buttons share a row, "Not now" comes first** and the main button
  last. Stacked, the main button is on top.
- **`prompting` is false on a retry after a block**, so no hint appears for a
  prompt that most likely won't.
- **Web apps on the iOS Home Screen** have no address bar, so they get the
  generic guide. So does a system block on notifications, which the systems'
  privacy pages don't list.
- **`storageKey` is off by default.** With a key, "Not now" is remembered in
  `localStorage`: strip and block stay hidden and `defaultOpen` is ignored. An
  explicit `open` still opens.
- **Guides ship in the entry, not behind `import()`.** They are small, and a
  chunk that fails to load (offline, or a redeploy since the page opened)
  would fail at the one moment the widget exists for.
- **`arrow`** is drawn only for Chrome, Edge and Firefox on desktop, which
  open the prompt under the address bar's left end. Safari, phones, unknown
  browsers and right-to-left browser languages, where that end may be
  mirrored, get the drawing.
- **The widget takes no URLs**, so the URL policy has nothing to check.
- **Drawings aren't mirrored in RTL.** They match the steps, which say
  "left", as the help pages do.

### Labels

Every string, including the four permission names, the status tags and the
titles and texts of each problem. The wide button of the `reasons` and
`picture` asks is `allowAll` ("Allow {permission}"); the others are `allow`
("Allow"). `{permission}` is the names joined ("camera and microphone");
`{browser}` is the browser's name. Guides use the same placeholders.

## Unblock steps

Plain data in `src/permission/guides.ts`, exported as `permissionGuides` for
translation. All pages were checked on 2026-12-25.

| Guide                  | Source                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `chrome`               | support.google.com/chrome/answer/114662 and /3220216, support.google.com/meet/answer/10620276 (desktop)                  |
| `chrome-android`       | support.google.com/chrome/answer/114662 and /3220216 (Android)                                                           |
| `chrome-ios`           | support.google.com/chrome/answer/2693767 (iPhone and iPad)                                                               |
| `edge`                 | support.microsoft.com "Location and privacy in Microsoft Edge", "Manage website notifications in Microsoft Edge"         |
| `firefox`              | support.mozilla.org/kb/how-manage-your-camera-and-microphone-permissions, /kb/push-notifications-firefox                 |
| `safari`               | support.apple.com/guide/safari/ibrw7f78f7fe/mac                                                                          |
| `safari-notifications` | support.apple.com/guide/safari/ibrwe2159f50/mac                                                                          |
| `safari-ios`           | support.apple.com/guide/iphone/iphb3100d149/ios                                                                          |
| `macos`                | support.apple.com/guide/mac-help/mchlf6d108da, /mchla1b1e1fe, /mh35873                                                   |
| `windows`              | support.microsoft.com "Windows camera, microphone, and privacy", "Windows location service and privacy"                  |
| `ios`                  | support.apple.com/guide/iphone/iph168c4bbd5/ios, support.apple.com/en-us/102515, support.google.com/chrome/answer/142065 |
| `android`              | support.google.com/android/answer/9431959                                                                                |

- Mozilla's help site refuses automated readers, and Apple's iPhone page was
  cut off before the steps. Both were read as quoted by a search restricted to
  the official site, not on the page itself.
- **Firefox for Android and Samsung Internet use the `generic` guide.** Mozilla
  documents only the browser-wide setting; for Samsung Internet only community
  answers were found. Both ids exist, so a host can supply its own.
- `generic` (any other browser) and `in-app` (a browser inside an app, which
  often can't be fixed: open the page in a real browser) are general advice
  with no single source.
- Chrome on iOS documents only camera and microphone per site. Location goes
  through the `ios` guide, as its help page does.
- The `macos`, `windows` and `ios` guides name the "Privacy & Security" page
  ("Privacy & security" on Windows). The domain guard in
  `test/integration/chat-widget.test.tsx` lets `guides.ts` use that name only.
- **Reloading** is mentioned only after the visitor confirmed and it is still
  blocked, and only for Firefox (its help says it asks again "the next time
  you visit the site") and the generic guide. Chrome's and Edge's pages don't
  ask for it, and WebKit's source lets a press past a remembered refusal.

## DOM and CSS

Root `[data-widgo-pm]` with `data-placement`, `data-ask`, `data-surface`,
`data-theme`, `data-styled`, `data-status`, `data-state`. Parts use the
`data-widgo-pm-*` prefix: `inline`, `words`, `panel` (`data-view`: `ask`,
`drawing`, `arrow`, `guide`, `problem`), `view`, `body`, `close`, `title`,
`text`, `list`, `row`, `icon`, `name`, `reason`, `tag`, `picture`, `sketch`,
`arrow`, `steps`, `zoom` (a box around the drawing), `note`, `actions`,
`allow`, `later`. `@widgo/react/permission.css` is standalone like the other
widget sheets.

One `<dialog>` holds the ask, the hint, the guide and the problem, so the
visitor stays in one place. The strip and block open the same dialog for the
hint and the guide.

## Sizes

New entries, each budget set to the measured size rounded up to the next
0.25 KB: `permission` 8 983 B, budget 9 KB (target about 7 KB), and
`permission.css` 3 349 B, budget 3.5 KB (target about 4 KB). The entry is over its
target because the guides, the browser detection and the drawings ship with it.
Every existing entry measured the same before and after.

## Testing

Unit: every status and error, partial grants, the order of requests, late
results after stop, change events and focus, track clean-up, browser detection
against real user-agent strings, guide choice. Integration: every placement,
ask, hint and view, focus, announcements, controlled open, storage, strict
mode, SSR. Playwright in Chromium and mobile WebKit against stubbed browser
APIs, plus Playwright's permission controls and Chromium's fake devices where
they apply. The browsers' real prompts and settings pages can't be driven, and
are listed as unverified.
