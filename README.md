# @widgo/react

Tiny, backend-agnostic React widgets: a chat, a feedback widget, a cookie consent
banner, a changelog, an onboarding checklist, permission prompts, a "while you were
away" catch-up, a compare shelf, edit conflicts, what a deletion takes with it, a
cart check and an outbox for bad connections. One import per widget, shared tokens
and conventions, zero runtime dependencies.

```sh
npm i @widgo/react
```

## Quick start

```tsx
import { ChatWidget } from "@widgo/react";
import { fetchSSE } from "@widgo/react/adapters";
import "@widgo/react/styles.css";
import "@widgo/react/motion.css"; // reply entrances; optional

export function App() {
  return <ChatWidget adapter={fetchSSE("/api/chat")} title="Support" />;
}
```

`fetchSSE` POSTs `{ messages, metadata }` as JSON to your endpoint and reads
the `text/event-stream` response. `fetchText` does the same for a plain-text
stream.

## Slots

The library ships no domain features. Slots are positions you fill.

| Prop          | Where it renders                                           |
| ------------- | ---------------------------------------------------------- |
| `avatar`      | In the header. A node, spec, or `({ status }) => node`.    |
| `top`         | Between the header and the messages.                       |
| `bottom`      | Between the messages and the composer.                     |
| `empty`       | In place of the messages while the chat has none.          |
| `suggestions` | `string[]`. Buttons shown while empty; a click sends them. |

```tsx
<ChatWidget
  adapter={adapter}
  avatar={({ status }) => <img src="/bot.svg" alt="" data-busy={status !== "idle"} />}
  top={<p>Replies can be wrong.</p>}
  bottom={<a href="/help">Help</a>}
  empty={<p>Ask me anything.</p>}
  suggestions={["Pricing", "Talk to a human"]}
/>;
```

Other props: `title`, `labels` (`open`, `close`, `expand`, `collapse`, `send`,
`stop`, `placeholder`, `retry`), `components`, `position` (`"end"` or
`"start"`), `theme` (`"light"` or `"dark"`), `mobile` (`"sheet"`, the
default below 640px, or `"fullscreen"`), `unstyled`, `className`. Pass
`chat` instead of `adapter` to own the store yourself. `chat` and `adapter`
are read once, at mount; to switch to another, remount the widget with a new
`key`.

## Adapters

An adapter turns a request into a stream:

```ts
interface ChatAdapter {
  send(
    req: {
      messages: { role: "user" | "assistant"; content: string }[];
      metadata?: Record<string, unknown>;
    },
    opts: { signal: AbortSignal },
  ): AsyncIterable<ChatChunk | string>;
}

type ChatChunk =
  | { type: "text"; delta: string } // append to the reply
  | { type: "status"; label: string } // "Searching..." while thinking
  | { type: "data"; key: string; value: unknown } // stored on message.data
  | { type: "error"; message: string }; // fail the message
```

A bare string is a text delta. Write your own:

```ts
const echo: ChatAdapter = {
  async *send(req, { signal }) {
    const last = req.messages.at(-1)?.content ?? "";
    yield { type: "status", label: "Thinking" };
    if (signal.aborted) return;
    yield `You said: ${last}`;
  },
};
```

Never put API keys in the browser. Point the adapter at your own endpoint and
call the model provider from there.

### Tones

An adapter can tag a reply so the host styles it. A `data` chunk is stored on
`message.data` as-is; when its value is a short lowercase token (`a-z`, `0-9`,
`-`, at most 32 characters, starting with a letter) it also reaches the DOM as
`data-widgo-tone="<tone>"` on that reply's `[data-widgo-message]` element.
Anything else is stored but never styled, and the library ships no tone styles:

```ts
const support: ChatAdapter = {
  async *send(req, { signal }) {
    if (isEmergency(req.messages.at(-1)?.content)) {
      yield { type: "data", key: "tone", value: "safety" };
      yield "Please call your local emergency number now.";
      return;
    }
    yield "How can I help?";
  },
};
```

Host CSS targets the tone on the message element:

```css
[data-widgo-tone="safety"] {
  border: 1px solid #b00020;
  background: #fdecea;
  max-width: 100%;
}
```

### Wire format

`fetchSSE(url, init?)` and `fetchText(url, init?)` take a `RequestInit`, for
headers or `credentials: "include"` (auth cookies are fine; API keys are not).
They POST `Content-Type: application/json` with
`{ messages: { role, content }[], metadata? }`. `metadata` comes from
`createChat({ adapter, metadata })`. A non-2xx response becomes an error on
the message, with a Retry button. The adapters always set `method`, `body`,
`signal` and the `content-type` header themselves, overriding those fields of
your `init`.

For `fetchSSE`, each event's `data:` is a JSON chunk
(`{"type":"text","delta":"Hi"}`, or `status`, `data`, `error`), a JSON string,
or raw text, which counts as a text delta. `data: [DONE]` ends the stream.
Every event must end with a blank line: a final event without one is dropped,
as `EventSource` does.
`fetchText` treats the whole body as text deltas.

Both adapters send the request as JSON, so a `File` in `files` would reach
your endpoint as `{}`: they cannot upload. Send the file yourself (a separate
request, or your own `FormData` adapter) and pass the resulting `Attachment`
to `send`, or write a custom adapter. The composer filters by file type and
count; size is not capped, so validate it on your server.

A minimal endpoint, as a fetch handler:

```ts
export async function POST(request: Request): Promise<Response> {
  const { messages } = (await request.json()) as { messages: { content: string }[] };
  const encoder = new TextEncoder();
  const send = (c: ReadableStreamDefaultController, chunk: unknown) =>
    c.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
  const body = new ReadableStream({
    start(controller) {
      send(controller, { type: "text", delta: `You said: ${messages.at(-1)?.content}` });
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}
```

## Markdown

Replies render as plain text. Opt in to Markdown, which costs about 1 KB:

```tsx
import { Markdown } from "@widgo/react/markdown";

<ChatWidget adapter={adapter} components={{ Markdown }} />;
```

It supports paragraphs, `**bold**`, `*italic*`, `` `code` ``, fenced code
blocks, lists and links. It never parses HTML, only `https`, `http`, `mailto`
and `tel` links are kept, and unfinished markup is closed while a reply
streams. Nested inline markup (bold inside a link, say) is not supported and
shows as literal text.

A link's label can differ from where it goes: `[your bank](https://evil.example)`
renders as "your bank". A model can be steered by prompt injection into
writing such links, so treat links in replies with the same caution as links
in email.

## Tools

Three optional tools live in their own entries, so importing one never pulls
in the others. Put them in the composer's `tools` slot:

```tsx
import { EmojiButton } from "@widgo/react/emoji";
import { VoiceButton } from "@widgo/react/voice";
import { GifButton } from "@widgo/react/gif";
import "@widgo/react/tools.css";

<ChatWidget
  adapter={adapter}
  tools={
    <>
      <EmojiButton />
      <VoiceButton variant="wave" />
      <GifButton
        search={(query, { signal }) =>
          fetch(`/api/gifs?q=${encodeURIComponent(query)}`, { signal }).then((r) => r.json())
        }
      />
    </>
  }
/>;
```

The photo button joins that row when the composer has tools, so every tool
shares one 32px rhythm.

The emoji picker ships about 400 emoji and keeps the last 16 picks in memory.
The voice button uses the browser's speech-to-text and renders nothing where
it is unsupported. Its `variant` picks the dictation look: `simple` (the
default) is a quiet toggle; `aura` wraps the whole field in a slow
multicolour aura and swaps send for a stop button; `wave` replaces the field
with a 24-bar live waveform from `getUserMedia` and an `AnalyserNode`, with a
cancel (✕) and a confirm (✓) beside it. If the microphone is refused, the bars
settle into a calm idle wave. `GifButton` never calls a GIF API itself: the host's
`search` (and optional `trending`) run with the host's own key, and only
`https:` or same-origin localhost images are shown. A picked GIF is sent as a
ready-made attachment through `sendAttachment`, so `chat.send` accepts an
`Attachment` beside a `File`.

A custom tool can reach the composer with `useComposer()`: `insert` writes at
the caret, `addFiles` goes through the composer's own filter, and
`sendAttachment` sends media without an upload.

## Feedback

A rating, an optional follow-up and a thank-you, in its own entry so the chat
never loads it:

```tsx
import { Feedback } from "@widgo/react/feedback";
import "@widgo/react/feedback.css";

<Feedback
  placement="popover"
  scale="faces"
  followUp="comment"
  onSubmit={async (result) => {
    const res = await fetch("/api/feedback", { method: "POST", body: JSON.stringify(result) });
    if (!res.ok) throw new Error("Feedback failed"); // shows the error line
  }}
/>;
```

`onSubmit` gets `{ scale, rating, comment?, tags? }`. Return a promise to show
a sending state; if it rejects, the form comes back with an error line and
keeps what was typed. There is no backend, storage or analytics in the
widget: the result is yours to send.

Every visual choice is a prop with a small fixed set of values, and any mix
works:

| Prop        | Values                                                  | Default        |
| ----------- | ------------------------------------------------------- | -------------- |
| `placement` | `inline`, `popover`, `modal`, `drawer`, `banner`, `tab` | `inline`       |
| `scale`     | `thumbs`, `faces`, `stars`, `numbers`, `nps`, `none`    | `thumbs`       |
| `points`    | `faces`: 3 or 5; `numbers`: 5 or 7                      | 5              |
| `followUp`  | `comment`, `tags`, `both`, `none`                       | `comment`      |
| `reveal`    | `always`, `after-rating`                                | `after-rating` |
| `position`  | `end`, `start` (popover, tab and drawer side)           | `end`          |
| `surface`   | `solid`, `glow`, `frosted`                              | `solid`        |
| `animation` | `pop`, `burst`, `bounce`, `none`                        | `pop`          |
| `theme`     | `light`, `dark`                                         | the OS         |

`animation` is how a pressed point answers: the icon or key pops, bursts
with six dots, or bounces, and stars fill one after another up to the pick.
Arrow keys never play it, and reduced motion turns it off. The motion ships
in `feedback.css`; `motion.css` isn't needed.

`tags` lists the choices of a `tags` or `both` follow-up. `labels` overrides
any string (title, question, end labels, placeholder, send, thanks, close,
point names); the defaults are neutral English. `thanks` replaces the
thank-you body, and `children` render above the send button, for a consent
checkbox or a screenshot picker. `modal` and `drawer` have no launcher: open
them with `open` and `onOpenChange`:

```tsx
function RateThisPage() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Rate this page
      </button>
      <Feedback
        placement="modal"
        scale="nps"
        followUp="tags"
        tags={["Content", "Speed", "Design"]}
        open={open}
        onOpenChange={setOpen}
        onSubmit={save}
      />
    </>
  );
}
```

`inline` keeps its thank-you card. The floating placements show the
thank-you, then a fresh form the next time they open. `feedback.css` stands
alone: it declares the chat's tokens with the same defaults, so the two
widgets look like one family and you can load either sheet without the
other. Colours come from the same tokens (see [Theming](#theming)), so one
rule recolours both:

```css
[data-widgo-root],
[data-widgo-fb] {
  --widgo-accent: #0b5;
  --widgo-accent-fg: #000;
}
```

**Chat and feedback on one page.** Both default to the `end` corner, so a
popover feedback would sit on the chat launcher. Move one:

```tsx
<ChatWidget adapter={adapter} />
<Feedback placement="tab" onSubmit={save} />
{/* or */}
<Feedback placement="popover" position="start" onSubmit={save} />
```

## Consent

A cookie banner, its preferences and a reopen button, over a small consent
store. Its own entry, so chat and feedback users never load it:

```tsx
import { CookieConsent, ConsentGate, createConsent } from "@widgo/react/consent";
import "@widgo/react/consent.css";

export const consent = createConsent({
  categories: [
    { id: "necessary", label: "Necessary", description: "Sign-in and security.", required: true },
    { id: "analytics", label: "Analytics", description: "Anonymous usage stats." },
    { id: "marketing", label: "Marketing", description: "Ads on other sites." },
  ],
  version: "2026-12", // change it to ask everyone again
});

<CookieConsent consent={consent} placement="card" trigger="icon" />;

if (consent.has("analytics")) loadAnalytics();
```

The store answers "may I load this now?" with `has(id)` and tells you when
the answer changes with `subscribe`. Required categories are always on;
optional ones stay off until the visitor grants them. The choice is kept in
`localStorage` by default; pass `storage: "cookie"` so your server can read
it too, or `{ get, set }` for your own storage. A decision older than
`maxAgeDays` (365) or made under another `version` asks again.

Reject all is always as easy as Accept all: same size, same style, same row.
Optional switches start off, the banner has no close button, and Esc does
not count as a choice. A visitor who already chose never sees the banner,
not even for a frame after hydration.

| Prop        | Values                                         | Default  |
| ----------- | ---------------------------------------------- | -------- |
| `placement` | `bar`, `card`, `modal`                         | `card`   |
| `side`      | `bottom`, `top` (bar and card)                 | `bottom` |
| `position`  | `end`, `start` (card and the trigger)          | `end`    |
| `layout`    | `list`, `cards`, `accordion` (the preferences) | `list`   |
| `trigger`   | `none`, `icon`, `link`                         | `none`   |
| `customize` | show the Customise button                      | `true`   |
| `surface`   | `solid`, `glow`, `frosted`                     | `solid`  |
| `theme`     | `light`, `dark`                                | the OS   |

`labels` overrides any string, `children` render under the message (a link
to your cookie policy), and `onChange` gets `{ version, at, categories }`
after every saved choice, to log if you want to. There is no script
blocking: gate your own scripts with `has()`, or embeds with
`<ConsentGate>`:

```tsx
<ConsentGate
  consent={consent}
  category="marketing"
  fallback={<p>Accept marketing cookies to see this video.</p>}
>
  <iframe title="Launch video" src="https://www.youtube-nocookie.com/embed/xyz" />
</ConsentGate>;
```

`useConsent(consent)` returns the state and `useConsent(consent, "analytics")`
a boolean, both kept current and safe to server-render.

**A footer link.** With `trigger="none"`, reopen the preferences from your
own UI. They open prefilled with the current choices:

```tsx
<footer>
  <button type="button" onClick={() => consent.open()}>
    Cookie settings
  </button>
</footer>;
```

**Google Consent Mode.** Set the defaults before the Google tag loads, then
pass every choice on:

```tsx
gtag("consent", "default", { analytics_storage: "denied", ad_storage: "denied" });

const toGoogle = (on: (id: string) => boolean) => ({
  analytics_storage: on("analytics") ? "granted" : "denied",
  ad_storage: on("marketing") ? "granted" : "denied",
  ad_user_data: on("marketing") ? "granted" : "denied",
  ad_personalization: on("marketing") ? "granted" : "denied",
});
if (consent.get().decided) gtag("consent", "update", toGoogle(consent.has));

<CookieConsent
  consent={consent}
  onChange={(record) =>
    gtag(
      "consent",
      "update",
      toGoogle((id) => record.categories[id] === true),
    )
  }
/>;
```

`consent.reset()` forgets the choice and shows the banner again.
`consent.css` stands alone with the same tokens as the chat, so one rule
recolours every widget (see [Theming](#theming)):

```css
[data-widgo-root],
[data-widgo-fb],
[data-widgo-cc] {
  --widgo-accent: #0b5;
  --widgo-accent-fg: #000;
}
```

## Changelog

A "What's new" launcher with an unread badge that opens your list of
updates. Its own entry, so chat, feedback and consent users never load it.
You pass the entries; there is no hosted feed:

```tsx
import { Changelog, type ChangelogEntry } from "@widgo/react/changelog";
import "@widgo/react/changelog.css";

const entries: ChangelogEntry[] = [
  {
    id: "2026-12-20-dark-mode",
    date: "2026-12-20",
    title: "Dark mode",
    body: <p>Every screen now follows your system theme.</p>,
    tag: "New",
    image: { src: "/updates/dark.png", alt: "The dashboard in dark mode" },
    href: "/changelog/dark-mode",
  },
];

<Changelog entries={entries} moreHref="/changelog" />;
```

The badge only counts what this visitor hasn't seen. Opening the panel
marks everything in it as seen, and the badge stays clear after a reload.
A first-time visitor sees only the last 30 days as new (`unreadDays`), not
your whole history. What was seen is kept in `localStorage` under
`storageKey` (`"widgo-changelog"`); `storageKey={null}` keeps it for the page
only. `onSeen` gets the ids each open marked seen.

Nothing opens by itself unless you set `announce`. `toast` shows the newest
unread entry as a small card beside the launcher, and `spotlight` as a modal
with its image. Either shows once per entry, ever, and never without
storage.

| Prop         | Values                                              | Default    |
| ------------ | --------------------------------------------------- | ---------- |
| `placement`  | `popover`, `drawer`, `modal`                        | `popover`  |
| `layout`     | `timeline`, `cards`, `compact`                      | `timeline` |
| `launcher`   | `icon` (with the count), `tab` (with a dot), `none` | `icon`     |
| `announce`   | `none`, `toast`, `spotlight`                        | `none`     |
| `position`   | `end`, `start`                                      | `end`      |
| `unreadDays` | the first-visit window                              | `30`       |
| `moreHref`   | a "Full changelog" link in the footer               | —          |
| `surface`    | `solid`, `glow`, `frosted`                          | `solid`    |
| `theme`      | `light`, `dark`                                     | the OS     |

`labels` overrides any string, `locale` formats the dates, and `open`,
`defaultOpen` and `onOpenChange` control the panel. Links and images with
unsafe URLs are dropped.

**A "What's new" item in your own menu.** `useChangelog` gives you the
unread count and an open state; pass the same `storageKey` (or leave both on
the default) so the two agree:

```tsx
import { Changelog, useChangelog } from "@widgo/react/changelog";

function HelpMenu() {
  const changelog = useChangelog(entries);
  return (
    <>
      <button type="button" onClick={() => changelog.setOpen(true)}>
        What's new {changelog.unread > 0 && <span>{changelog.unread}</span>}
      </button>
      <Changelog
        entries={entries}
        launcher="none"
        placement="drawer"
        open={changelog.open}
        onOpenChange={changelog.setOpen}
      />
    </>
  );
}
```

**Markdown bodies.** `body` is any React node, so there is no parser in the
changelog. If your entries are Markdown, render them with the chat's
`Markdown` export (or your own renderer):

```tsx
import { Markdown } from "@widgo/react/markdown";

const fromMarkdown = posts.map((post) => ({
  id: post.slug,
  date: post.date,
  title: post.title,
  body: <Markdown text={post.markdown} />,
}));
```

Like the feedback widget, it defaults to the chat's corner. Next to a chat,
use `position="start"`, `launcher="tab"` or your own button.
`changelog.css` stands alone with the same tokens as the chat; add
`[data-widgo-cl]` to your theming rule to recolour it too.

## Checklist

An onboarding checklist ("Get started: 2 of 5 done") over steps your app
already knows how to complete. Its own entry, so chat, feedback, consent and
changelog users never load it. You pass the steps and whether each is done;
the widget never stores or guesses progress:

```tsx
import { Checklist, type ChecklistStep } from "@widgo/react/checklist";
import "@widgo/react/checklist.css";

const steps: ChecklistStep[] = [
  { id: "logo", title: "Add your logo", description: "Shown on every invoice.", done: true },
  {
    id: "client",
    title: "Add your first client",
    action: { label: "Add client", href: "/clients/new" },
    done: false,
  },
  { id: "team", title: "Invite your team", optional: true, done: false },
];

<Checklist steps={steps} placement="floating" />;
```

The count and the bar always match the `done` flags you pass, and
`optional` steps never count. When every counted step is done the heading
says "You're all set" and `onComplete` fires, once per visitor (it is
remembered under `storageKey`). Nothing hides by itself; the floating
placements never open by themselves either.

"Dismiss" hides the checklist for good: it is remembered in `localStorage`
under `storageKey` (`"widgo-checklist"`), so it stays hidden on later
visits, and `onDismiss` fires. `storageKey={null}` forgets it when the
component unmounts; `dismissible={false}` removes the control. Nothing
renders on the server, so a dismissed checklist never flashes in.

| Prop        | Values                                           | Default  |
| ----------- | ------------------------------------------------ | -------- |
| `placement` | `inline`, `floating` (a pill), `drawer`, `modal` | `inline` |
| `layout`    | `list`, `accordion`, `split`                     | `list`   |
| `progress`  | `bar`, `ring`, `count`                           | `bar`    |
| `done`      | `check`, `strike`                                | `check`  |
| `position`  | `end`, `start`                                   | `end`    |
| `surface`   | `solid`, `glow`, `frosted`                       | `solid`  |
| `theme`     | `light`, `dark`                                  | the OS   |

`title`, `description` and `labels` change the copy, and `open`,
`defaultOpen` and `onOpenChange` control the floating, drawer and modal
panels. `split` shows the titles beside the selected step in a panel at
least 480px wide and falls back to the accordion in narrower ones.

**Wire `done` to your app state** and the checklist follows along. Actions
are buttons (`onClick`) or links (`href`); route them however your app
navigates:

```tsx
import { Checklist } from "@widgo/react/checklist";
import { useRouter } from "next/navigation";

function Onboarding({ account }: { account: Account }) {
  const router = useRouter();
  return (
    <Checklist
      title="Set up your workspace"
      layout="accordion"
      steps={[
        { id: "logo", title: "Add your logo", done: Boolean(account.logoUrl) },
        {
          id: "client",
          title: "Add your first client",
          action: { label: "Add client", onClick: () => router.push("/clients/new") },
          done: account.clientCount > 0,
        },
        {
          id: "bank",
          title: "Connect a bank account",
          action: { label: "Connect", href: "/settings/bank" },
          done: account.bankConnected,
        },
      ]}
      onComplete={() => track("onboarding_done")}
      onStepAction={(step) => track("onboarding_step", { step: step.id })}
    />
  );
}
```

Like the other widgets, the floating pill defaults to the chat's corner;
next to a chat use `position="start"` or `inline`. `checklist.css` stands
alone with the same tokens as the chat; add `[data-widgo-ck]` to your
theming rule to recolour it too.

## Permission

Asks for the camera, microphone, location or notifications in your page's own
words before the browser does, and shows people the way back after they blocked
it. Its own entry, so the other widgets' users never load it. Open it from a
press and use what `onGrant` hands you:

```tsx
import { Permission } from "@widgo/react/permission";
import "@widgo/react/permission.css";
import { useState } from "react";

function JoinCall({ join }: { join: (stream?: MediaStream) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Join with camera
      </button>
      <Permission
        permissions={[
          { name: "camera", reason: "So your team can see you." },
          { name: "microphone", reason: "So your team can hear you." },
        ]}
        open={open}
        onOpenChange={setOpen}
        onGrant={({ takeStream }) => join(takeStream())}
      />
    </>
  );
}
```

**Nothing prompts until somebody presses Allow.** When access is already there,
opening it shows nothing and goes straight to `onGrant`, so one button serves new
and returning visitors.

**Take the stream inside `onGrant`.** `takeStream()` returns the stream the
browser just gave, so nobody is asked twice; `position` is the location. A stream
you don't take before the callback returns is stopped, so no camera light stays
on.

When access is blocked, the widget shows numbered steps for the visitor's own
browser and watches for the change: once access is back it carries on by itself,
and "I've turned it on" tries again where the browser doesn't say. Steps appear
only for a block they can fix. A missing or busy device, an insecure page, an
unsupported browser or a frame that isn't allowed to ask gets a plain
explanation instead.

| Prop        | Values                                              | Default   |
| ----------- | --------------------------------------------------- | --------- |
| `placement` | `dialog`, `strip` (one row in the page), `block`    | `dialog`  |
| `ask`       | `reasons`, `picture`, `plain` (the dialog's look)   | `reasons` |
| `hint`      | `drawing`, `arrow`, `none` (while the browser asks) | `drawing` |
| `surface`   | `solid`, `glow`, `frosted`                          | `solid`   |
| `theme`     | `light`, `dark`                                     | the OS    |

`strip` and `block` sit in the page and need no `open`: their button asks, and
opens the same guide after a block. `arrow` points at the browser's prompt in
Chrome, Edge and Firefox on a computer, and falls back to `drawing` elsewhere.

"Not now" closes it and calls `onDismiss`. Nothing is remembered unless you pass
a `storageKey`. `onStatusChange` reports every state, per permission. `title`,
`description` and `labels` change the copy, and `request` replaces the browser
call when you need your own constraints; reject with the browser's error:

```tsx
<Permission
  permissions={[{ name: "camera", reason: "To scan the code on your ticket." }]}
  placement="strip"
  request={async () => ({
    stream: await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }),
  })}
  onGrant={({ takeStream }) => scan(takeStream())}
/>;
```

The steps come from the browsers' own help pages. Firefox for Android, Samsung
Internet and browsers we don't know get general advice, and pages opened inside
another app are told to open a real browser. Replace or translate any of them
with `guides`; `permissionGuides` holds the built-in ones:

```tsx
import { Permission, permissionGuides } from "@widgo/react/permission";

<Permission
  permissions={[{ name: "microphone" }]}
  placement="block"
  guides={{
    chrome: {
      ...permissionGuides.chrome,
      steps: [
        "Klicken Sie links in der Adressleiste auf das Symbol „Websiteinformationen“.",
        "Schalten Sie {permission} ein.",
      ],
    },
  }}
  labels={{ microphone: "Mikrofon", title: "{permission} einschalten", allow: "Erlauben" }}
/>;
```

`usePermission` is the same behaviour without the UI. Call `request` from a
press:

```tsx
import { usePermission } from "@widgo/react/permission";

function NotifyButton() {
  const { status, request } = usePermission({ permissions: ["notifications"] });
  if (status !== "ready" && status !== "dismissed") return null;
  return (
    <button type="button" onClick={() => void request()}>
      Tell me when it's ready
    </button>
  );
}
```

Inside an iframe the embedding page has to allow it, for example with
`allow="camera; microphone"`. `permission.css` stands alone with the same tokens
as the chat; add `[data-widgo-pm]` to your theming rule to recolour it too.

## While away

A short catch-up for returning visitors: what happened in their account since
they were last here. Its own entry, so users of the other widgets never load
it. You pass recent activity; the widget works out which of it is news to this
visitor, and renders nothing when there is none:

```tsx
import { WhileAway, type WhileAwayItem } from "@widgo/react/away";
import "@widgo/react/away.css";

const activity: WhileAwayItem[] = [
  {
    id: "c-81",
    date: "2026-12-25T07:40:00Z",
    group: "comments",
    title: "Mara replied on Autumn lookbook",
    href: "/files/lookbook#c-81",
  },
  {
    id: "o-1042",
    date: "2026-12-25T02:10:00Z",
    group: "orders",
    title: "Order 1042 needs a new address",
    importance: 1,
  },
];

<WhileAway
  items={activity}
  groups={{
    comments: { label: "Comments", count: { one: "comment", other: "comments" } },
    orders: { label: "Orders", count: { one: "order", other: "orders" } },
  }}
/>;
```

It shows once someone has been gone for `minAway` (4 hours by default), and
lists the items dated between their last activity and their return. Never on a
first visit or after a quick reload. Pass `items={undefined}` while your data
loads: nothing counts as seen until the visitor dismisses it, so the card is
still there after a reload or a slow response. A tab left open overnight
counts as away too, and several tabs share one record.

| Prop        | Values                                                    | Default   |
| ----------- | --------------------------------------------------------- | --------- |
| `summary`   | `counts`, `written` (your own `text`)                     | `counts`  |
| `list`      | `grouped`, `events` (with pictures and actions), `single` | `grouped` |
| `placement` | `inline`, `corner` (floats, never takes focus)            | `inline`  |
| `position`  | `end`, `start`                                            | `end`     |
| `max`       | rows before "N more"                                      | `5`       |
| `minAway`   | milliseconds                                              | 4 hours   |
| `surface`   | `solid`, `glow`, `frosted`                                | `solid`   |
| `theme`     | `light`, `dark`                                           | the OS    |

Items with a higher `importance` come first, then the newest; `single` leads
with the first and keeps the rest behind "N more". `labels` changes the copy, and `locale` the language of
numbers, plurals and times.

**Where the last visit is kept.** A few timestamps in `localStorage`, under
`storageKey` (`"widgo-away"`); `storageKey={null}` keeps them for this mount
only. To follow people across devices, keep it on your server instead, and
nothing is stored in the browser:

```tsx
import { WhileAway, type WhileAwayItem } from "@widgo/react/away";

function CatchUp({ lastSeen, items }: { lastSeen?: string | null; items?: WhileAwayItem[] }) {
  return (
    <WhileAway
      items={items}
      lastSeen={lastSeen} // undefined while loading, null for a first visit
      onLastSeen={(at) =>
        fetch("/api/last-seen", { method: "PUT", body: at.toISOString(), keepalive: true })
      }
      placement="corner"
      list="events"
    />
  );
}
```

**Mount it app-wide, or tell it where people are.** "Here" means wherever the
widget is mounted. If the card only lives on a dashboard, call the hook in
your app's shell so that time on other pages doesn't count as away. The hook
also hands you the items to draw your own:

```tsx
import { useWhileAway, type WhileAwayItem } from "@widgo/react/away";

function Shell({ children }: { children: React.ReactNode }) {
  useWhileAway(undefined);
  return <>{children}</>;
}

function MyCatchUp({ items }: { items?: WhileAwayItem[] }) {
  const { items: news, from, dismiss } = useWhileAway(items);
  if (!from) return null;
  return (
    <aside>
      {news.length} things happened since {from.toLocaleString()}
      <button type="button" onClick={dismiss}>
        Got it
      </button>
    </aside>
  );
}
```

Like the other widgets, `corner` defaults to the chat's corner; next to a chat
use `position="start"` or `inline`. `away.css` stands alone with the same
tokens as the chat; add `[data-widgo-aw]` to your theming rule to recolour it
too.

## Shelf

A shelf at the edge of the page where visitors keep things while they browse,
then see them side by side: laptops, flats, flights, articles. Its own entry,
so users of the other widgets never load it. Wrap each card in `ShelfItem`, put
a `KeepButton` in it, and render one `Shelf`:

```tsx
import { KeepButton, Shelf, type ShelfEntry, ShelfItem } from "@widgo/react/shelf";
import "@widgo/react/shelf.css";

const laptops: ShelfEntry[] = [
  {
    id: "air-13",
    title: "Air 13",
    image: "/laptops/air-13.webp",
    href: "/laptops/air-13",
    fields: { price: "€1,199", weight: "1.24 kg", ports: 2 },
  },
  {
    id: "pro-14",
    title: "Pro 14",
    image: "/laptops/pro-14.webp",
    href: "/laptops/pro-14",
    fields: { price: "€1,999", weight: "1.6 kg", ports: 2 },
  },
];

export function Laptops() {
  return (
    <>
      {laptops.map((laptop) => (
        <ShelfItem key={laptop.id} item={laptop}>
          <a href={laptop.href}>{laptop.title}</a>
          <KeepButton item={laptop} />
        </ShelfItem>
      ))}
      <Shelf
        fields={[
          { key: "price", label: "Price" },
          { key: "weight", label: "Weight" },
          { key: "ports", label: "Ports" },
        ]}
      />
    </>
  );
}
```

Visitors drag a card to the shelf, throw it there, or press Keep. On touch a
drag starts after a short hold, so a swipe still scrolls, and links inside a
card keep working. Everything a drag does, `KeepButton` does with a click or a
key. The shelf stays out of sight until something is dragged or kept.

| Prop          | Values                                                    | Default         |
| ------------- | --------------------------------------------------------- | --------------- |
| `variant`     | `tray`, `stack`, `bar`, `edge`, `zone`                    | `tray`          |
| `compare`     | `cards`, `table`, `false`                                 | `cards`         |
| `fields`      | `{ key, label }[]`: the rows of the compare view          | `[]`            |
| `differences` | `boolean`: make the rows that differ stand out            | `true`          |
| `max`         | `number`                                                  | `4`             |
| `position`    | `end`, `start`: the corner of `stack`, the side of `edge` | `end`           |
| `storageKey`  | `string`, or `null` for memory only                       | `"widgo-shelf"` |
| `surface`     | `solid`, `glow`, `frosted`                                | `solid`         |
| `theme`       | `light`, `dark`                                           | the OS          |

- `tray` is a small ledge at the bottom centre with the kept cards standing on
  it, and `bar` is the same across the whole bottom edge. The cards make room
  where an item is held, and it is inserted there.
- `stack` is a pile in a corner, and `zone` only a count until something is
  dragged, when a wide area appears that looks like an image upload. Pressing
  either opens a list.
- `edge` is a tab at the side with a column that slides out.

`labels` changes the copy (the drop area's words are `drop`, `dropCount` and
`full`), `open`, `defaultOpen` and `onOpenChange` control the
compare view, and `onChange` gets the kept items after each change.

**Kept items** are remembered in `localStorage` under `storageKey` and follow
along in other tabs. The shelf, its items and its buttons find each other by
that key, without a provider, so give them all the same one if you change it.
`storageKey={null}` keeps them in memory until the page is reloaded. The hook
reads and changes the same shelf from anywhere:

```tsx
import { useShelf } from "@widgo/react/shelf";

function ShelfCount() {
  const shelf = useShelf();
  return (
    <button type="button" onClick={shelf.clear}>
      Forget all {shelf.items.length}
    </button>
  );
}
```

**Share a comparison** with `share`: the compare view gets a "Copy link" button.
The link carries ids only, and `resolve` turns them back into items. A visitor
who opens it sees those items beside their own shelf, which changes only if they
press "Keep these":

```tsx
<Shelf share={{ resolve: (ids) => laptops.filter((l) => ids.includes(l.id)) }} />;
```

**Your own compare page:** `compare={false}` leaves out the view, and
`onCompare` gets the items when Compare is pressed with two or more:

```tsx
<Shelf
  compare={false}
  onCompare={(items) => router.push(`/compare?ids=${items.map((i) => i.id).join()}`)}
/>;
```

`tray`, `bar` and `zone` sit at the bottom of the page and `stack` in the
chat's corner; next to a chat use `variant="edge"` or `position="start"`. Add
`data-widgo-no-drag` to anything inside a card that shouldn't start a drag.
`shelf.css` stands alone with the same tokens as the chat; add
`[data-widgo-sh]` and `[data-widgo-sh-keep]` to your theming rule to recolour
the shelf and the Keep buttons too.

## Conflict

Somebody else saved the record while this person was editing it. Conflict puts
the two versions together, field by field, and asks only about the fields both
people changed to something different, so nobody's work is lost. Its own entry,
so users of the other widgets never load it. Give it the newer version when your
backend refuses a save because the record has moved on:

```tsx
import { Conflict, type ConflictField } from "@widgo/react/conflict";
import "@widgo/react/conflict.css";

type Contact = { name: string; phone: string | null; notes: string; renews: Date };

const contactFields: ConflictField<Contact>[] = [
  { key: "name", label: "Name" },
  { key: "phone", label: "Phone" },
  { key: "notes", label: "Notes", editable: true },
  { key: "renews", label: "Renewal", format: (date) => date.toLocaleDateString() },
];

export function ContactPage({ loaded }: { loaded: Contact }) {
  const [form, setForm] = useState({ name: loaded.name, notes: loaded.notes });
  const [newer, setNewer] = useState<Contact>();

  async function save(contact: Contact | null) {
    const answer = await api.save(contact);
    // Refused, because somebody saved it in between: this is their version.
    if (answer.conflict) return { theirs: answer.record };
    setNewer(undefined);
  }
  return (
    <>
      <ContactForm
        value={form}
        onChange={setForm}
        onSave={async () => setNewer((await save({ ...loaded, ...form }))?.theirs)}
      />
      <Conflict
        base={loaded}
        mine={{ ...loaded, ...form }}
        theirs={newer}
        fields={contactFields}
        autoResolve
        onResolve={save}
        onCancel={() => setNewer(undefined)}
      />
    </>
  );
}
```

- `base` is the record as it was when editing began, `mine` the **whole** record
  as this person wants it, and `theirs` the one that is saved now. A key that is
  missing from `mine` counts as removed, so spread a form with only some of the
  fields over the record, as above. Without `base` there is no telling who
  changed what, and every difference becomes a question.
- `theirs` starts it: `undefined` means no conflict, and `null` that the record
  was deleted, which offers "Keep mine" (saves `mine`) or "Accept the deletion"
  (`onResolve(null)`). Drop `theirs` once it is saved or cancelled.
- `onResolve` gets the finished record and may return a promise. Return
  `{ theirs }` if it was changed once more: the versions are combined again,
  choices that still apply are kept, and what is new is pointed out. Throw or
  reject if saving failed: the choices stay, with "Try again".
- **When nothing clashes**, nothing is shown. With `autoResolve`, recommended,
  `onResolve` is called at once with the combined record. Without it, that record
  waits in `useConflict`.

| Prop          | Values                                                        | Default      |
| ------------- | ------------------------------------------------------------- | ------------ |
| `variant`     | `sides`, `swap`, `steps`                                      | `sides`      |
| `placement`   | `dialog`, `inline`                                            | `dialog`     |
| `prefer`      | `mine`, `theirs`: selects that side of every clash beforehand | nothing      |
| `author`      | `string`: who saved `theirs`                                  | —            |
| `at`          | `Date`, number or string: when                                | —            |
| `autoResolve` | `boolean`                                                     | `false`      |
| `locale`      | for dates and plurals                                         | the reader's |
| `theme`       | `light`, `dark`                                               | the OS       |

- `sides` is a table: a row per clash, yours and theirs next to each other, with
  "Use all mine" and "Use all theirs" above them. In a narrow space the two
  stack.
- `swap` shows the record as it will be saved. Only the clashes are buttons, with
  a small menu to pick a version.
- `steps` asks one question at a time, with both values large, and ends with a
  look at all the choices.

A field with `editable` also offers "Write something else". The answer is a
string, so use it for text. `format` turns a value into text or a node and never
sees `null` or `undefined`, which read "Empty". Where both versions are text, the
words that differ are marked.

**Fields you don't list** are combined by the same rules. If one clashes, nobody
can be asked, so the record keeps the saved value and the clash is handed to you
in `details.unlisted`, with both values. `details` is the second argument of
`onResolve`, and also has the `choices` made and what was `combined`.

`labels` changes every word. `onCancel` gets the choices made so far when the
panel is closed without saving. It opens by itself; `open` and `onOpenChange`
take that over. If a save fails after the panel was closed, it opens again.

`useConflict` takes the same options and returns the state, for an interface of
your own. `mergeRecords` is the merge alone, a pure function that also runs on a
server:

```ts
import { mergeRecords } from "@widgo/react/conflict";

const { merged, clashes } = mergeRecords({ base, mine, theirs });
if (clashes.length === 0) await store(merged);
```

`conflict.css` stands alone with the same tokens as the chat; add
`[data-widgo-cf]` to your theming rule to recolour it too.

## Impact

"Are you sure? This cannot be undone" tells nobody what they are about to lose.
Impact shows what goes with the thing somebody deletes: how many issues, whose
access, what stays. It lets them deal with that first, by moving the files for
example, and only then deletes. Its own entry, so users of the other widgets
never load it:

```tsx
import { Impact } from "@widgo/react/impact";
import "@widgo/react/impact.css";

type Project = { id: string; name: string };

export function DeleteProject({ project, close }: { project: Project | null; close: () => void }) {
  return (
    <Impact
      target={project}
      load={(project, { signal }) => api.impact(project.id, { signal })}
      loadMore={(group, cursor, { signal }) => api.names(group.id, cursor, { signal })}
      restore="You can restore it for 30 days."
      onConfirm={async ({ choices }) => {
        if (!project) return;
        const answer = await api.remove(project.id, choices);
        // Refused, because this isn't what goes with it any more.
        if (answer.changed) return { groups: answer.groups };
      }}
      onOpenChange={close}
    />
  );
}
```

- `target` opens it: `{ id, name }`, or a list of them to delete several at once.
  Nothing is shown without one.
- `load` says what goes with it, once each time it opens. Pass `groups` instead if
  you know already. While it loads the button waits, and an answer that comes too
  late, for another target, is dropped.
- `onConfirm` deletes it, and may return a promise. Throw or reject if that
  failed: everything stays as it was chosen.

**Your server has to check again.** The list may be minutes old when somebody
presses the button, and a browser can send anything. Look at what goes with it once
more on the server, check that the choices are allowed, and refuse if it isn't what
this person was shown. Return `{ groups }` in that case: what is new is pointed out
and asked about again, and what hasn't changed keeps its answer.

### Groups

```ts
import type { ImpactGroup } from "@widgo/react/impact";

const groups: ImpactGroup[] = [
  {
    id: "issues",
    label: { one: "{count} issue", other: "{count} issues" },
    count: 1284,
    effect: "deleted",
    more: "page-1",
  },
  {
    id: "files",
    label: { one: "{count} file", other: "{count} files" },
    count: 48,
    effect: "deleted",
    options: [
      { id: "delete", label: "Delete them" },
      { id: "move", label: "Move to…", targets: [{ id: "p2", label: "Borealis" }] },
    ],
  },
  {
    id: "people",
    label: { one: "{count} person", other: "{count} people" },
    effect: "loses-access",
    items: [{ id: "u1", label: "Marit", detail: "Owner", href: "/people/marit" }],
  },
  { id: "invoices", label: "Invoices", effect: "kept" },
];
```

- `effect` is `deleted`, `changed`, `loses-access` or `kept`. Each has its own
  heading, or its own sentence in `checks`. `note` adds what exactly changes.
- `label` is one text or one per plural form of the locale. Leave out `count` where
  there is nothing to count. A group with a count of 0 isn't shown.
- `items` are the names, with `children` for what hangs under them. With `more`, a
  cursor of your own, `loadMore` is asked for the next ones and returns
  `{ items, more? }`. The count shows at once, the names when the group is opened,
  100 at a time.
- `options` are the ways out, in a native select. Nothing is chosen beforehand, the
  button waits for an answer, and `onConfirm` gets it: `choices.files` is
  `{ option: "move", target: "p2" }`.
- `blocking: { reason, href?, link? }` is for what has to be sorted out elsewhere.
  The button stays unavailable, says why, and leads to the link.

### Options

| Prop            | Values                                           | Default                         |
| --------------- | ------------------------------------------------ | ------------------------------- |
| `variant`       | `summary`, `checks`, `tree`                      | `summary`                       |
| `placement`     | `dialog`, `inline`                               | `dialog`                        |
| `confirm`       | `button`, `type`, `hold`                         | `button`                        |
| `restore`       | how it can be brought back, in your words        | —                               |
| `permanent`     | `boolean`: says that it can't be undone          | `false`                         |
| `phrase`        | what to type for `type`                          | the name, or how many there are |
| `caseSensitive` | `boolean`: for `type`                            | `false`                         |
| `allowUnknown`  | `boolean`: can be deleted although `load` failed | `false`                         |
| `open`          | `boolean`                                        | while there is a `target`       |
| `locale`        | for numbers, lists and plurals                   | the reader's                    |
| `theme`         | `light`, `dark`                                  | the OS                          |

- `summary` has a count per group under a heading per effect. Each count opens to
  its names.
- `checks` turns each consequence into a sentence to tick. The button waits until
  all are ticked; a choice counts as a tick.
- `tree` shows what is deleted as an outline of what hangs under what.
- `inline` is for a settings page's danger zone. It takes no focus, and has a
  Cancel only with `onOpenChange`.

Without `restore` and `permanent`, nothing is said about bringing it back, because
only you know. `type` asks for the name; case and surrounding space don't matter,
and pasting works. `hold` asks for a second of holding the button. A short press, a
key or a screen reader's click asks for a second press instead. If `load` fails, the
button stays unavailable and there is "Try again"; with `allowUnknown` people can go
on, and `onConfirm` gets `known: false`.

`labels` changes every word. `useImpact` takes `target`, `load`, `groups`,
`loadMore`, `onConfirm` and `allowUnknown`, with `ticks` and `phrase` for what
`checks` and `type` ask for, and returns the state, for an interface of your own.

`impact.css` stands alone with the same tokens as the chat; add `[data-widgo-im]`
to your theming rule to recolour it too.

## Cart check

A cart was saved a while ago and the shop has moved on. CartCheck shows what got
dearer, cheaper, short or sold out before the person pays, and asks only about
the changes that matter: each can be accepted, swapped or removed. It isn't a
cart and takes no payment. Its own entry, so users of the other widgets never
load it. Give it the cart as it was saved and as your shop has it now:

```tsx
import { type Cart, CartCheck, type CartResult } from "@widgo/react/cart";
import "@widgo/react/cart.css";

export function Checkout({ saved, current }: { saved: Cart; current?: Cart }) {
  const router = useRouter();

  async function order(result: CartResult) {
    const answer = await shop.order(result);
    // The server priced it again and got something else: this is the order now.
    if (answer.changed) return { now: answer.cart };
    router.push(`/pay/${answer.id}`);
  }
  return (
    <CartCheck
      before={saved}
      now={current} // undefined while it loads
      replacements={(line, { signal }) => shop.similar(line.id, signal)}
      onNotify={(lines) => shop.watch(lines.map((line) => line.id))}
      onConfirm={order}
      onEmpty={() => router.push("/")}
    />
  );
}
```

A cart is plain data. Prices are whole numbers in the currency's minor units, so
1240 is €12.40, ¥1,240 or KWD 1.240, and `price` is for one:

```ts
const saved: Cart = {
  currency: "EUR",
  lines: [
    { id: "lamp", name: "Desk lamp", variant: "Black", quantity: 1, price: 8900 },
    { id: "mug", name: "Stoneware mug", image: "/mug.webp", quantity: 4, price: 1400 },
  ],
  fees: [{ id: "delivery", name: "Delivery", amount: 490 }], // below zero for a discount
};
```

> **Your server must price the order again.** What `onConfirm` gets comes from a
> browser, where anyone can change it. Look every price and quantity up yourself,
> and if they differ from `result`, return `{ now }`.

- `now` starts it. Its `quantity` is what can be had, and a line that is missing
  or at 0 is sold out. With `replaces: "lamp"` a line is what the shop put in for
  the lamp, and `rule: { min, max, step }` says why a quantity had to change.
- **When nothing changed**, nothing is shown and nothing is called, so go on to
  payment yourself. `useCartCheck` says so with the status `idle`, and
  `compareCart` with no `changes`.
- **What asks:** a higher price, fewer than wanted, a quantity rule, sold out, and
  what the shop put in or added. A lower price is told, and so is a rise of at
  most `tolerance` on a line. "Accept all" covers prices and quantities only.
- `onConfirm` gets the order as it was agreed to: `lines`, `fees`, `total`, and
  what was `removed`, `swapped` or left for `later`. It may return a promise.
  Return `{ now }` if the order changed once more: answers that still apply are
  kept, and what is new is pointed out. Throw or reject if it failed: every
  answer stays, with "Try again".
- `replacements` returns lines, or a promise of them. Nobody gets one without
  picking it. `onNotify` adds "Tell me when it's back" to what is sold out, and is
  called once the order went through.
- **An empty order** can't be confirmed. It says that nothing is left, with a
  button that calls `onEmpty`.

| Prop        | Values                                                 | Default      |
| ----------- | ------------------------------------------------------ | ------------ |
| `variant`   | `list`, `receipt`, `steps`                             | `list`       |
| `placement` | `dialog`, `inline`                                     | `dialog`     |
| `tolerance` | `number`: a rise on a line that is told, and not asked | `0`          |
| `getTotal`  | `(result, { signal }) => number`, or a promise of it   | the sum      |
| `locale`    | for money and plurals                                  | the reader's |
| `theme`     | `light`, `dark`                                        | the OS       |

- `list` is a row per change, with its picture, old and new price and choices.
- `receipt` is the whole order without pictures, with the changed lines marked in
  place and the old and the new total under it.
- `steps` asks one question at a time, with replacements as cards, and ends with a
  look at all the answers.

**Tax and discounts.** Without a total of yours, the widget shows the sum of what
is kept. If your shop adds more to it, put `total` in both carts and pass
`getTotal`, which is asked again after every choice that changes the order. Until
it answers, the last total is dimmed and the order can't be confirmed. With a
`total` but no `getTotal`, a changed order says "Shown at payment", never a sum of
ours.

`labels` changes every word. `onCancel` gets the order as chosen so far when the
panel is closed without confirming. It opens by itself; `open` and
`onOpenChange` take that over. If a confirm fails after the panel was closed, it
opens again.

`useCartCheck` takes the same options and returns the state, for an interface of
your own. `compareCart` is the comparison alone, a pure function that also runs on
a server, and `formatMoney` writes an amount the way the widget does:

```ts
import { compareCart, formatMoney } from "@widgo/react/cart";

const { changes, difference } = compareCart(saved, current);
if (difference) log(`${changes.length} changes, ${formatMoney(difference, "EUR", "en")}`);
```

`cart.css` stands alone with the same tokens as the chat; add `[data-widgo-ct]` to
your theming rule to recolour it too.

## Outbox

Somebody works on a train. Outbox keeps each change until your server has it,
sends it when the connection is back, always shows what is still waiting, and
lets them settle what the server wouldn't take. Its own entry, so users of the
other widgets never load it.

```tsx
import { conflicted, createOutbox, Outbox, refused } from "@widgo/react/outbox";
import "@widgo/react/outbox.css";

type Task = { id: string; title: string; notes: string };
type Edit = { base: Task; task: Task };

// Once for the whole page, outside any component.
const outbox = createOutbox<Edit>({
  storageKey: "acme-outbox",
  async send(item, { signal }) {
    const res = await fetch(`/api/tasks/${item.payload.task.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "Idempotency-Key": item.id },
      body: JSON.stringify(item.payload),
      signal,
    });
    if (res.status === 409) throw conflicted();
    if (res.status === 422) throw refused(await res.text());
    if (!res.ok) throw new Error(`Status ${res.status}`);
  },
});

export const saveTask = (base: Task, task: Task) =>
  outbox.add({ label: `Edited “${task.title}”`, key: task.id, payload: { base, task } });

export function App() {
  return <Outbox outbox={outbox} />;
}
```

**It sends at least once, never exactly once.** An answer can get lost after your
server has done the work, and then the change is sent again. Every change has an
id that stays the same on each attempt. Your server has to use it: remember the
id together with the change it applied, and answer a repeat with success without
doing it again. Don't remember one it refused, or Retry can't work.

What `send` does decides what happens:

- It resolves: the change is sent, and gone from the list.
- It throws `refused(reason)`: trying again won't help. The change waits under
  "needs you" with your reason, Retry and Discard. Use it for a lost session
  too, with a reason that says to sign in.
- It throws `conflicted(reason?)`: somebody else changed the same thing. The
  change waits for `onReview`, see below.
- It throws anything else: no way through. It is tried again after 1 s, 2 s and so
  on up to a minute, a little at random, and at once when the connection is back,
  the page is looked at again, or somebody presses "Try now".

| Option           | What it does                                                              | Default        |
| ---------------- | ------------------------------------------------------------------------- | -------------- |
| `send`           | `(item, { signal }) => Promise`                                           | required       |
| `storageKey`     | keeps the changes in storage, and shares them between tabs                | nothing stored |
| `storage`        | another storage, such as `sessionStorage`                                 | `localStorage` |
| `limit`          | how many different keys are sent at once                                  | `3`            |
| `timeout`        | milliseconds until `signal` aborts and the change is tried again          | `60000`        |
| `warnOnLeave`    | the browser asks before the page is left with something that isn't stored | `false`        |
| `onStorageError` | storage is full or blocked; the changes are still in memory               | —              |
| `onDiscard`      | somebody gave a change up; take it back where you show it                 | —              |

- `add({ label, payload, key?, detail?, replace? })` returns the id. Changes with
  the same `key` are sent strictly in order, and one that needs somebody holds
  back only its own key. `replace: true` takes the place of the last change with
  that key unless it is being sent already, so ten edits to a title are one
  request. Use it when the newer change contains the older one.
- `retry(id?)`, `discard(id)` and `amend(id, payload)`, which puts settled content
  in the place of a change that needs somebody.
- `clear()` drops everything, in storage and in other tabs too. **Call it when
  somebody signs out**, or the next person at that computer sends their changes.

| Prop       | Values                                                   | Default            |
| ---------- | -------------------------------------------------------- | ------------------ |
| `variant`  | `pill`, `bar`, `inline`                                  | `pill`             |
| `position` | `end`, `start` for the pill; `bottom`, `top` for the bar | `end` and `bottom` |
| `onReview` | `(item) => void`: opens your way to settle a conflict    | —                  |
| `max`      | how many changes are listed; the rest is a number        | `50`               |
| `locale`   | for plurals and numbers                                  | the reader's       |
| `theme`    | `light`, `dark`                                          | the OS             |

- `pill` floats in a corner, "3 changes waiting", and opens the list above it, or as
  a bottom sheet on a phone.
- `bar` is as wide as the page and grows in place. It lies over the page, so give the
  page room if something there must stay in view:
  `body:has([data-widgo-ob-trigger]) { padding-bottom: 44px; }`.
- `inline` goes in your own header or toolbar: "Saved", "Saving", "3 waiting", "1
  needs you". It is always there; the other two only show up when something is
  waiting, and say "All sent" before they leave.

**Storage.** A stored payload has to be JSON, and shouldn't be changed after `add`.
**Never put a token or a password in it**: every script on your origin can read
`localStorage`. Add credentials in `send`. If storage is full or blocked, the
list says to keep the page open, and nothing in memory is lost.
`localStorage.clear()` anywhere in your app empties the outbox as well.

**Several tabs** with one `storageKey` show the same list, and only one of them
sends, by a Web Lock. Where there are none, on plain `http` or in an old browser,
an entry in storage that runs out after 10 seconds stands in for it. That makes two
at once unlikely, not impossible, and the id covers the rest.

**Conflicts** go well with [Conflict](#conflict). Outbox doesn't load it: `onReview`
gets the change, and what was settled goes back in its place.

```tsx
import { Conflict } from "@widgo/react/conflict";
import { Outbox, type OutboxItem } from "@widgo/react/outbox";

export function TaskOutbox() {
  const [review, setReview] = useState<{ item: OutboxItem<Edit>; theirs: Task | null }>();
  return (
    <>
      <Outbox
        outbox={outbox}
        onReview={async (item) => setReview({ item, theirs: await loadTask(item.payload.task.id) })}
      />
      {review && (
        <Conflict
          base={review.item.payload.base}
          mine={review.item.payload.task}
          theirs={review.theirs}
          fields={[
            { key: "title", label: "Title" },
            { key: "notes", label: "Notes", editable: true },
          ]}
          autoResolve
          onResolve={(task) => {
            const { id, payload } = review.item;
            // Null is an accepted deletion.
            if (task) outbox.amend(id, { base: review.theirs ?? payload.base, task });
            else outbox.discard(id);
            setReview(undefined);
          }}
          onCancel={() => setReview(undefined)}
        />
      )}
    </>
  );
}
```

`useOutbox(outbox)` returns the state for an interface of your own, and a second
argument picks from it, so a component renders only when that changes:

```tsx
const waiting = useOutbox(outbox, (state) => state.waiting);
```

The store has no React in it: `getState()` and `subscribe()` work anywhere.
`labels` changes every word. `outbox.css` stands alone with the same tokens as the
chat; add `[data-widgo-ob]` to your theming rule to recolour it too.

## Compose your own

`ChatWidget` is built from `Chat.*` parts. Use them for a different layout:

```tsx
import { Chat, createChat } from "@widgo/react";

const chat = createChat({ adapter });

<Chat.Root chat={chat}>
  <Chat.Launcher>Chat</Chat.Launcher>
  <Chat.Panel>
    <Chat.Header>
      <Chat.Title>Help</Chat.Title>
      <Chat.Close>Close</Chat.Close>
    </Chat.Header>
    <Chat.Messages empty={<p>Ask me anything.</p>} />
    <Chat.Composer />
  </Chat.Panel>
</Chat.Root>;
```

To render replies as Markdown, pass it to the root:
`<Chat.Root chat={chat} markdown={Markdown}>`.

Parts: `Root`, `Launcher`, `Panel`, `Header`, `Title`, `TitleBadge`, `Back`,
`Close`, `Expand`, `Menu`, `MenuTrigger`, `MenuItem`, `Messages`, `Message`,
`MessageAvatar`, `Composer`, `Popups`, `Notice`, `NoticeDismiss`, `Actions`,
`Action`, `Suggestions`, `Home` and `Conversations`. The store has `open`,
`close`, `toggle`, `expand`, `send`, `push`, `stop`, `retry`, `reset`,
`getState` and `subscribe`, and `useChat(chat, selector)` reads it from React.

## Unread badge and message popups

When an assistant message finishes while the panel is closed, the launcher
shows an unread badge and a popup previews the message above it. This
covers a reply that finishes after the visitor closed the panel, and a
proactive greeting you push yourself:

```tsx
const chat = createChat({ adapter });

export function Support() {
  // Greet a visitor who has been on the page for 20 seconds.
  useEffect(() => {
    const timer = setTimeout(
      () => chat.push({ role: "assistant", content: "Hi! Need help finding a ward?" }),
      20_000,
    );
    return () => clearTimeout(timer);
  }, []);
  return <ChatWidget chat={chat} />;
}
```

A greeting pushed before the widget mounts still gets its popup when it
appears.

- `chat.getState().unread` counts those messages. Opening the chat and
  `reset()` set it back to 0. The root carries `data-unread="<count>"` while
  it is above 0, and the launcher's name becomes "Open chat, 2 unread"
  (the `unread` label; put `{open}` in it to place the `open` label
  yourself). A message with no visible text does not count.
- The badge shows the count, or `9+`.
- The preview is plain text (Markdown syntax removed), clamped to 2 lines.
  At most 2 popups show, newest nearest the launcher. Clicking one opens the
  chat; its × (or Esc) dismisses it. Each hides itself after 8 seconds; the
  timer pauses while you hover or focus the popups, and while the tab is
  hidden. Opening the chat clears them.
- Turn popups off with `<ChatWidget popups={false} />`. The badge stays.
- With the parts, render `<Chat.Popups />` inside `Chat.Root`. A custom
  launcher with `asChild` draws its own badge from
  `useChat(chat, (s) => s.unread)`.

## Theming

Set tokens on the root element: give `ChatWidget` a `className` and define
them on that class, or target `[data-widgo-root]`. The defaults are declared
on `:where([data-widgo-root])`, with zero specificity, so your rule wins
whatever order the stylesheets load in. Tokens set on an ancestor do not
reach the widget, because the root's own defaults take precedence over
inherited values.

```css
.support-chat {
  --widgo-accent: #0b5;
  --widgo-accent-fg: #000;
}
```

| Token                  | Default                          |
| ---------------------- | -------------------------------- |
| `--widgo-accent`       | `light-dark(#18181b, #f4f4f5)`   |
| `--widgo-accent-fg`    | `light-dark(#fff, #18181b)`      |
| `--widgo-bg`           | `light-dark(#fff, #18181b)`      |
| `--widgo-fg`           | `light-dark(#18181b, #f4f4f5)`   |
| `--widgo-muted`        | `light-dark(#63636b, #a1a1aa)`   |
| `--widgo-border`       | `light-dark(#e4e4e7, #2f2f35)`   |
| `--widgo-surface`      | `light-dark(#f4f4f5, #26262b)`   |
| `--widgo-launcher`     | accent in light, `#27272a` dark  |
| `--widgo-launcher-fg`  | accent-fg in light, `#fafafa`    |
| `--widgo-shadow`       | a soft layered shadow            |
| `--widgo-radius`       | `20px`                           |
| `--widgo-font`         | `"Inter", system-ui, ...`        |
| `--widgo-width`        | `380px`                          |
| `--widgo-height`       | `min(640px, 100dvh - 32px)`      |
| `--widgo-offset`       | `20px`                           |
| `--widgo-z`            | `2147483000`                     |
| `--widgo-ease`         | `cubic-bezier(0.32, 0.72, 0, 1)` |
| `--widgo-composer-max` | `160px`                          |
| `--widgo-glow`         | `light-dark(#7aa7ff, #4f7cff)`   |
| `--widgo-panel-bg`     | `--widgo-bg`                     |

`--widgo-accent-fg` is the text and icon colour on the accent. Change it
together with `--widgo-accent`, or the contrast may fall short. The accent
fills the launcher, the badge, the send button and your own messages.
`--widgo-surface` is the tinted layer under assistant messages, the
composer field and the header. `--widgo-launcher` and `--widgo-launcher-fg`
colour the launcher (and, inverted, its badge); in dark mode they default
to a dark disc so the launcher stays visible on a light page. Inter is
used when your page provides it. `--widgo-shadow` lifts the panel
and the popups.

The colour scheme follows the OS. To force one, pass `theme="light"` or
`theme="dark"` to `ChatWidget`, or render `Chat.Root` with
`data-theme="light"` or `data-theme="dark"`.

### A custom panel background

`--widgo-panel-bg` is the panel and its floating cards. Set it to any colour
or gradient, or pass `background` to `ChatWidget` (a value for both themes, or
a `{ light, dark }` pair):

```tsx
<ChatWidget chat={chat} background={{ light: "#e7f7ef", dark: "#102a20" }} />;
```

Gradients work too (the widget marks the root with `data-panel-bg="image"`,
and the theme picks the matching value). You are responsible for the text
contrast on a background you choose: the default tokens assume the panel is
`--widgo-bg`.

### An avatar beside replies

```tsx
<ChatWidget chat={chat} avatar={<img src="/mascot.png" alt="" />} avatarPlacement="messages" />;
```

`avatarPlacement` defaults to `"header"`. `"messages"` shows the same node as
a 28px face under the last reply of each run, with the run aligned to a 36px
gutter; `"both"` does both. A render function receives `{ status }`, plus
`{ message }` when it sits beside a reply, so it can react while the chat
thinks or streams.

Besides a node, `avatar` takes a spec and `avatarShape` picks the corner:

```tsx
<ChatWidget chat={chat} avatar={{ src: "/mascot.png", alt: "" }} avatarShape="rounded" />;
<ChatWidget chat={chat} avatar={{ initials: "WD", gradient: ["#7c3aed", "#06b6d4"] }} />;
```

An image `src` is `https:`, `http:`, a relative URL, `blob:`, or a raster
`data:image/(png|jpeg|webp|gif)` data URI with an optional `;base64` and no
other parameters; every other URL, including SVG data URIs,
is dropped and the neutral fallback shows. Initials fill the face with their
solid colour or 135deg gradient and always take a text colour chosen for
contrast. The package draws no avatar at all when the prop is omitted.

### Reply animation

```tsx
import "@widgo/react/motion.css";

<ChatWidget chat={chat} replyAnimation="typewriter" />;
```

`replyAnimation` is `"grow"` (default), `"fade"`, `"blur"`, `"typewriter"`,
`"slide"` or `"none"`, exposed as `data-reply-animation` on the root. Every
style is content-led: the bubble is laid out at its current text size and
grows with the stream; nothing reserves its final box. `grow` scales from the
tail corner over 250ms, `fade` fades each new plain-text run over 200ms,
`blur` starts them at `blur(4px)`, `typewriter` reveals the arrived text at
about 60 characters a second with the streaming caret, and `slide` rises 8px.
A host Markdown renderer keeps its tree and restarts one wrapper per beat
instead of being split. The motion itself lives in `motion.css`; without it
the replies simply appear. Under reduced motion only a plain fade remains,
and the typewriter shows everything at once. Announcements still come from
the widget's own live region.

### Verdict animations

`feedback` takes an `animation` beside `onFeedback`: `"pop"` (default),
`"burst"`, `"bounce"` or `"none"`. The icon animates only when a verdict is
set, and reduced motion keeps the colour and fill. `{ background: true }`
adds the quiet circle behind the icons; it is off by default, so a verdict is
shown by the accent colour and the filled glyph alone, with a focus ring that
stays visible. The keyframes themselves ship in `motion.css`, like the reply
entrances.

Every part has a `data-widgo-<part>` attribute, for example
`[data-widgo-launcher]` and `[data-widgo-message]`. The root also carries
`data-state` (`open` or `closed`), `data-status`, `data-expanded`,
`data-fullscreen`, `data-position` and `data-unread`, and each message
carries `data-role` and `data-status`. The badge is `[data-widgo-badge]`,
the launcher's two icons are `[data-widgo-icon="open"]` and
`[data-widgo-icon="close"]`, the expand button's is
`[data-widgo-icon="expand"]` or `"collapse"`. While a reply is thinking,
`[data-widgo-thinking]` holds `[data-widgo-orb]` and either
`[data-widgo-typing]` or `[data-widgo-ticker]` > `[data-widgo-label]`; an
outgoing label carries `data-leaving` for 300ms. Popups are `[data-widgo-popups]` >
`[data-widgo-popup]` (with `data-state`), holding `[data-widgo-preview]`
and `[data-widgo-dismiss]`. Replies can carry
`[data-widgo-message-avatar]` and `[data-widgo-avatar-group]`; a spec face
uses `[data-widgo-avatar-image]` or `[data-widgo-avatar-initials]`, and both
faces carry `data-avatar-shape`. The root exposes
`data-feedback-animation`, `data-feedback-background` when the circle is
opted in, and `data-reply-animation`. Streamed plain-text runs are
`[data-widgo-chunk]`; a Markdown reply's settling wrapper is
`[data-widgo-reply-text]` with `data-beat`.

`className` goes on the root. For full control, pass `unstyled`: the visual
rules switch off and only layout and behaviour remain.

## Recipes

### Persist the conversation

Nothing is stored by default. To keep the chat for the browser session, seed
the store and save finished messages. Messages can contain personal or health
information, so decide whether you want them on the device at all.

```tsx
"use client";
import { useEffect, useState } from "react";
import { type Chat, ChatWidget, createChat, type Message } from "@widgo/react";
import { fetchSSE } from "@widgo/react/adapters";

const KEY = "widgo-chat";

function load(): Message[] {
  try {
    const saved = sessionStorage.getItem(KEY);
    return saved ? (JSON.parse(saved) as Message[]) : [];
  } catch {
    return []; // Storage is blocked, or the saved value is corrupt.
  }
}

export function PersistedChat() {
  // Created after mount: sessionStorage does not exist during server rendering.
  const [chat, setChat] = useState<Chat | null>(null);
  useEffect(() => {
    const next = createChat({ adapter: fetchSSE("/api/chat"), initialMessages: load() });
    let last = "";
    const unsubscribe = next.subscribe(() => {
      const done = next.getState().messages.filter((m) => m.status === "done");
      // Streaming deltas leave this unchanged, so only finished messages cause a write.
      const key = `${done.length}:${done.at(-1)?.id}`;
      if (key === last) return;
      last = key;
      try {
        sessionStorage.setItem(KEY, JSON.stringify(done));
      } catch {
        // Quota exceeded or storage blocked: keep chatting without saving.
      }
    });
    setChat(next);
    return unsubscribe;
  }, []);
  return chat ? <ChatWidget chat={chat} /> : null;
}
```

The widget appears once the component has mounted on the client, so the
server-rendered HTML never depends on what is in storage.

### A dismissible notice

Any content can go in a slot. This one is a notice in `top`:

```tsx
function Notice() {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <p>
      Replies are generated and can be wrong.{" "}
      <button type="button" onClick={() => setHidden(true)}>
        Dismiss
      </button>
    </p>
  );
}

<ChatWidget adapter={adapter} top={<Notice />} />;
```

## Accessibility

- The launcher is a button with `aria-expanded` and `aria-controls`. The
  panel is a `<dialog>` labelled by its title.
- Focus moves to the composer on open (not on touch devices, so the keyboard
  doesn't cover the panel) and returns to the launcher on close.
- Esc closes the panel when focus is inside it. When expanded, the first Esc
  collapses it. Enter sends, Shift+Enter adds a newline.
- Below 640px the panel opens as a sheet docked to the bottom by default,
  with the host page visible above it; `mobile="fullscreen"` fills the
  screen instead. Either way it is a modal: focus is contained, the page
  behind it is inert, and the page is pinned at its scroll offset so iOS
  cannot push the header out of view. The panel tracks the visual viewport,
  so the composer stays above the on-screen keyboard and the header stays
  at the top.
- A polite live region announces each assistant reply once it is complete, so
  screen readers don't read every streamed word. With Markdown on, the reply
  is announced as rendered text, not raw syntax. A failed reply announces its
  error. Thinking labels are announced at most once every 1.5 seconds.
- The unread count is part of the launcher's name. Each popup is announced
  once through its own polite live region, is reachable with Tab, and Esc
  dismisses the focused one (focus returns to the launcher).
- With `prefers-reduced-motion: reduce`, only opacity animates. Borders and
  focus rings stay visible in forced-colors mode.

## Browser support

Safari 17.5 or newer (for `light-dark()`), and current versions of Chrome,
Edge and Firefox. The widget uses `<dialog>`, `:has()` and `light-dark()`.
React 18.2 or newer is required.

## Size

Gzipped, measured by `pnpm size`:

| Entry                         | Size     | Budget   |
| ----------------------------- | -------- | -------- |
| `@widgo/react`                | 14.52 KB | 14.75 KB |
| `@widgo/react/adapters`       | 998 B    | 1 KB     |
| `@widgo/react/markdown`       | 1.03 KB  | 2.5 KB   |
| `@widgo/react/emoji`          | 4.77 KB  | 6 KB     |
| `@widgo/react/voice`          | 2.02 KB  | 3 KB     |
| `@widgo/react/gif`            | 1.88 KB  | 2 KB     |
| `@widgo/react/feedback`       | 4.63 KB  | 4.75 KB  |
| `@widgo/react/consent`        | 3.64 KB  | 3.75 KB  |
| `@widgo/react/changelog`      | 4.73 KB  | 4.75 KB  |
| `@widgo/react/checklist`      | 4.09 KB  | 4.25 KB  |
| `@widgo/react/permission`     | 8.98 KB  | 9 KB     |
| `@widgo/react/away`           | 4.21 KB  | 4.25 KB  |
| `@widgo/react/shelf`          | 10.25 KB | 10.25 KB |
| `@widgo/react/conflict`       | 7.81 KB  | 7.85 KB  |
| `@widgo/react/impact`         | 7.41 KB  | 7.5 KB   |
| `@widgo/react/cart`           | 10.26 KB | 10.3 KB  |
| `@widgo/react/outbox`         | 6.93 KB  | 7 KB     |
| `@widgo/react/styles.css`     | 7.67 KB  | 7.75 KB  |
| `@widgo/react/motion.css`     | 758 B    | 1.5 KB   |
| `@widgo/react/tools.css`      | 2.1 KB   | 2.5 KB   |
| `@widgo/react/feedback.css`   | 3.52 KB  | 3.75 KB  |
| `@widgo/react/consent.css`    | 2.82 KB  | 3 KB     |
| `@widgo/react/changelog.css`  | 3.84 KB  | 4 KB     |
| `@widgo/react/checklist.css`  | 3.67 KB  | 3.75 KB  |
| `@widgo/react/permission.css` | 3.35 KB  | 3.5 KB   |
| `@widgo/react/away.css`       | 2.89 KB  | 3 KB     |
| `@widgo/react/shelf.css`      | 6 KB     | 6 KB     |
| `@widgo/react/conflict.css`   | 3.83 KB  | 4 KB     |
| `@widgo/react/impact.css`     | 3.09 KB  | 3.5 KB   |
| `@widgo/react/cart.css`       | 3.73 KB  | 3.75 KB  |
| `@widgo/react/outbox.css`     | 2.96 KB  | 3.5 KB   |

No runtime dependencies. `react` and `react-dom` are peers.

## License

MIT
