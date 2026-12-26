// Every code sample in README.md, compiled by `pnpm typecheck`. Not run by Vitest.
// When the README changes, change the matching function here; a drifting API fails the build.
import { useEffect, useState } from "react";
import { fetchSSE } from "../../src/adapters";
import { useWhileAway, WhileAway, type WhileAwayItem } from "../../src/away";
import {
  type Cart,
  CartCheck,
  type CartLine,
  type CartResult,
  compareCart,
  formatMoney,
} from "../../src/cart";
import { Changelog, type ChangelogEntry, useChangelog } from "../../src/changelog";
import { Checklist, type ChecklistStep } from "../../src/checklist";
import { Conflict, type ConflictField, mergeRecords } from "../../src/conflict";
import {
  type Consent,
  ConsentGate,
  CookieConsent,
  createConsent,
  useConsent,
} from "../../src/consent";
import { Feedback, type FeedbackResult } from "../../src/feedback";
import { Impact, type ImpactChoice, type ImpactGroup, type ImpactMore } from "../../src/impact";
import {
  Chat,
  type ChatAdapter,
  type ChatChunk,
  ChatWidget,
  createChat,
  type Message,
} from "../../src/index";
import { Markdown } from "../../src/markdown";
import {
  conflicted,
  createOutbox,
  Outbox,
  type OutboxItem,
  refused,
  useOutbox,
} from "../../src/outbox";
import { Permission, permissionGuides, usePermission } from "../../src/permission";
import { KeepButton, Shelf, type ShelfEntry, ShelfItem, useShelf } from "../../src/shelf";

// Quick start
export function QuickStart(): React.JSX.Element {
  return <ChatWidget adapter={fetchSSE("/api/chat")} title="Support" />;
}

// Slots
export function Slots(): React.JSX.Element {
  return (
    <ChatWidget
      adapter={fetchSSE("/api/chat")}
      avatar={({ status }) => <img src="/bot.svg" alt="" data-busy={status !== "idle"} />}
      top={<p>Replies can be wrong.</p>}
      bottom={<a href="/help">Help</a>}
      empty={<p>Ask me anything.</p>}
      suggestions={["Pricing", "Talk to a human"]}
    />
  );
}

// Adapter contract
export const echo: ChatAdapter = {
  async *send(req, { signal }) {
    const last = req.messages.at(-1)?.content ?? "";
    yield { type: "status", label: "Thinking" } satisfies ChatChunk;
    if (signal.aborted) return;
    yield `You said: ${last}`;
  },
};

// Markdown
export function WithMarkdown(): React.JSX.Element {
  return <ChatWidget adapter={fetchSSE("/api/chat")} components={{ Markdown }} />;
}

// Composing with Chat.* primitives
export function Composed(): React.JSX.Element {
  const [chat] = useState(() => createChat({ adapter: fetchSSE("/api/chat") }));
  return (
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
    </Chat.Root>
  );
}

// Composing with Markdown on the root
export function ComposedMarkdown({ chat }: { chat: Chat }): React.JSX.Element {
  return (
    <Chat.Root chat={chat} markdown={Markdown}>
      <Chat.Messages />
    </Chat.Root>
  );
}

// Theming
export function Themed(): React.JSX.Element {
  return (
    <ChatWidget
      adapter={fetchSSE("/api/chat")}
      className="my-chat"
      position="start"
      theme="dark"
      unstyled
    />
  );
}

// Recipe: persistence
const KEY = "widgo-chat";

function load(): Message[] {
  try {
    const saved = sessionStorage.getItem(KEY);
    return saved ? (JSON.parse(saved) as Message[]) : [];
  } catch {
    return []; // Storage is blocked, or the saved value is corrupt.
  }
}

export function PersistedChat(): React.JSX.Element | null {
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

// Recipe: dismissible notice in the top slot
function Notice(): React.JSX.Element | null {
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

export function WithNotice(): React.JSX.Element {
  return <ChatWidget adapter={fetchSSE("/api/chat")} top={<Notice />} />;
}

// Wire format: client options
export const withInit: ChatAdapter = fetchSSE("/api/chat", { credentials: "include" });
export const withMetadata = (): ReturnType<typeof createChat> =>
  createChat({ adapter: withInit, metadata: { page: "pricing" } });

// Wire format: server endpoint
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

// README: Unread badge and message popups.
const greeted = createChat({ adapter: fetchSSE("/api/chat") });

export function Support(): React.JSX.Element {
  useEffect(() => {
    const timer = setTimeout(
      () => greeted.push({ role: "assistant", content: "Hi! Need help finding a ward?" }),
      20_000,
    );
    return () => clearTimeout(timer);
  }, []);
  return <ChatWidget chat={greeted} labels={{ unread: "{n} new: {open}" }} />;
}

// Feedback
declare const save: (result: FeedbackResult) => Promise<void>;

export function FeedbackQuickStart(): React.JSX.Element {
  return (
    <Feedback
      placement="popover"
      scale="faces"
      followUp="comment"
      onSubmit={async (result) => {
        const res = await fetch("/api/feedback", { method: "POST", body: JSON.stringify(result) });
        if (!res.ok) throw new Error("Feedback failed"); // shows the error line
      }}
    />
  );
}

export function RateThisPage(): React.JSX.Element {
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

export function ChatAndFeedback({ adapter }: { adapter: ChatAdapter }): React.JSX.Element {
  return (
    <>
      <ChatWidget adapter={adapter} />
      <Feedback placement="tab" onSubmit={save} />
      <Feedback placement="popover" position="start" onSubmit={save} />
    </>
  );
}

// Consent
declare const loadAnalytics: () => void;
declare const gtag: (command: "consent", action: "default" | "update", params: object) => void;

const consent: Consent = createConsent({
  categories: [
    { id: "necessary", label: "Necessary", description: "Sign-in and security.", required: true },
    { id: "analytics", label: "Analytics", description: "Anonymous usage stats." },
    { id: "marketing", label: "Marketing", description: "Ads on other sites." },
  ],
  version: "2026-12",
});

export function ConsentQuickStart(): React.JSX.Element {
  if (consent.has("analytics")) loadAnalytics();
  const state = useConsent(consent);
  const analytics: boolean = useConsent(consent, "analytics");
  return (
    <>
      <CookieConsent consent={consent} placement="card" trigger="icon" />
      <ConsentGate
        consent={consent}
        category="marketing"
        fallback={<p>Accept marketing cookies to see this video.</p>}
      >
        <iframe title="Launch video" src="https://www.youtube-nocookie.com/embed/xyz" />
      </ConsentGate>
      <footer>
        <button type="button" onClick={() => consent.open()}>
          Cookie settings
        </button>
        {String(state.decided && analytics)}
      </footer>
    </>
  );
}

export function GoogleConsentMode(): React.JSX.Element {
  gtag("consent", "default", { analytics_storage: "denied", ad_storage: "denied" });
  const toGoogle = (on: (id: string) => boolean) => ({
    analytics_storage: on("analytics") ? "granted" : "denied",
    ad_storage: on("marketing") ? "granted" : "denied",
    ad_user_data: on("marketing") ? "granted" : "denied",
    ad_personalization: on("marketing") ? "granted" : "denied",
  });
  if (consent.get().decided) gtag("consent", "update", toGoogle(consent.has));
  return (
    <CookieConsent
      consent={consent}
      onChange={(record) =>
        gtag(
          "consent",
          "update",
          toGoogle((id) => record.categories[id] === true),
        )
      }
    />
  );
}

// Changelog
const updates: ChangelogEntry[] = [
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

export function ChangelogQuickStart(): React.JSX.Element {
  return <Changelog entries={updates} moreHref="/changelog" />;
}

export function HelpMenu(): React.JSX.Element {
  const changelog = useChangelog(updates);
  return (
    <>
      <button type="button" onClick={() => changelog.setOpen(true)}>
        What's new {changelog.unread > 0 && <span>{changelog.unread}</span>}
      </button>
      <Changelog
        entries={updates}
        launcher="none"
        placement="drawer"
        open={changelog.open}
        onOpenChange={changelog.setOpen}
      />
    </>
  );
}

declare const posts: { slug: string; date: string; title: string; markdown: string }[];
export const fromMarkdown: ChangelogEntry[] = posts.map((post) => ({
  id: post.slug,
  date: post.date,
  title: post.title,
  body: <Markdown text={post.markdown} />,
}));

// Checklist
const onboarding: ChecklistStep[] = [
  { id: "logo", title: "Add your logo", description: "Shown on every invoice.", done: true },
  {
    id: "client",
    title: "Add your first client",
    action: { label: "Add client", href: "/clients/new" },
    done: false,
  },
  { id: "team", title: "Invite your team", optional: true, done: false },
];

export function ChecklistQuickStart(): React.JSX.Element {
  return <Checklist steps={onboarding} placement="floating" />;
}

// The README imports these from the host app and its router.
type Account = { logoUrl?: string; clientCount: number; bankConnected: boolean };
declare function useRouter(): { push(href: string): void };
declare function track(event: string, data?: Record<string, string>): void;

export function Onboarding({ account }: { account: Account }): React.JSX.Element {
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

// Permission
export function JoinCall({ join }: { join: (stream?: MediaStream) => void }): React.JSX.Element {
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

declare function scan(stream?: MediaStream): void;
export function ScanTicket(): React.JSX.Element {
  return (
    <Permission
      permissions={[{ name: "camera", reason: "To scan the code on your ticket." }]}
      placement="strip"
      request={async () => ({
        stream: await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }),
      })}
      onGrant={({ takeStream }) => scan(takeStream())}
    />
  );
}

export function GermanGuide(): React.JSX.Element {
  return (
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
    />
  );
}

export function NotifyButton(): React.JSX.Element | null {
  const { status, request } = usePermission({ permissions: ["notifications"] });
  if (status !== "ready" && status !== "dismissed") return null;
  return (
    <button type="button" onClick={() => void request()}>
      Tell me when it's ready
    </button>
  );
}

// While away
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

export function WhileAwayQuickStart(): React.JSX.Element {
  return (
    <WhileAway
      items={activity}
      groups={{
        comments: { label: "Comments", count: { one: "comment", other: "comments" } },
        orders: { label: "Orders", count: { one: "order", other: "orders" } },
      }}
    />
  );
}

export function CatchUp({
  lastSeen,
  items,
}: {
  lastSeen?: string | null;
  items?: WhileAwayItem[];
}): React.JSX.Element {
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

export function Shell({ children }: { children: React.ReactNode }): React.JSX.Element {
  useWhileAway(undefined);
  return <>{children}</>;
}

export function MyCatchUp({ items }: { items?: WhileAwayItem[] }): React.JSX.Element | null {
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

// Shelf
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

export function Laptops(): React.JSX.Element {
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

export function ShelfCount(): React.JSX.Element {
  const shelf = useShelf();
  return (
    <button type="button" onClick={shelf.clear}>
      Forget all {shelf.items.length}
    </button>
  );
}

export function SharedShelf(): React.JSX.Element {
  return <Shelf share={{ resolve: (ids) => laptops.filter((l) => ids.includes(l.id)) }} />;
}

export function OwnComparePage(): React.JSX.Element {
  const router = useRouter();
  return (
    <Shelf
      compare={false}
      onCompare={(items) => router.push(`/compare?ids=${items.map((i) => i.id).join()}`)}
    />
  );
}

// Conflict
type Contact = { name: string; phone: string | null; notes: string; renews: Date };
type ContactFields = Pick<Contact, "name" | "notes">;
declare const api: {
  save(contact: Contact | null): Promise<{ conflict: true; record: Contact } | { conflict: false }>;
};
declare function ContactForm(props: {
  value: ContactFields;
  onChange: (value: ContactFields) => void;
  onSave: () => void;
}): React.JSX.Element;

const contactFields: ConflictField<Contact>[] = [
  { key: "name", label: "Name" },
  { key: "phone", label: "Phone" },
  { key: "notes", label: "Notes", editable: true },
  { key: "renews", label: "Renewal", format: (date) => date.toLocaleDateString() },
];

export function ContactPage({ loaded }: { loaded: Contact }): React.JSX.Element {
  const [form, setForm] = useState({ name: loaded.name, notes: loaded.notes });
  const [newer, setNewer] = useState<Contact>();

  async function save(contact: Contact | null) {
    const answer = await api.save(contact);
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

export async function mergeOnServer(
  { base, mine, theirs }: Record<"base" | "mine" | "theirs", Contact>,
  store: (record: Contact) => Promise<void>,
): Promise<void> {
  const { merged, clashes } = mergeRecords({ base, mine, theirs });
  if (clashes.length === 0) await store(merged);
}

// Impact
declare const projects: {
  impact(id: string, options: { signal: AbortSignal }): Promise<ImpactGroup[]>;
  names(
    group: string,
    cursor: string | number,
    options: { signal: AbortSignal },
  ): Promise<ImpactMore>;
  remove(
    id: string,
    choices: Record<string, ImpactChoice>,
  ): Promise<{ changed: true; groups: ImpactGroup[] } | { changed: false }>;
};

export function DeleteProject({
  project,
  close,
}: {
  project: { id: string; name: string } | null;
  close: () => void;
}): React.JSX.Element {
  return (
    <Impact
      target={project}
      load={(project, { signal }) => projects.impact(project.id, { signal })}
      loadMore={(group, cursor, { signal }) => projects.names(group.id, cursor, { signal })}
      restore="You can restore it for 30 days."
      onConfirm={async ({ choices }) => {
        if (!project) return;
        const answer = await projects.remove(project.id, choices);
        if (answer.changed) return { groups: answer.groups };
      }}
      onOpenChange={close}
    />
  );
}

export const impactGroups: ImpactGroup[] = [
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

// Cart check
declare const shop: {
  order(
    result: CartResult,
  ): Promise<{ changed: true; cart: Cart } | { changed: false; id: string }>;
  similar(id: string, signal: AbortSignal): Promise<CartLine[]>;
  watch(ids: string[]): void;
};

export function Checkout({ saved, current }: { saved: Cart; current?: Cart }): React.JSX.Element {
  const router = useRouter();

  async function order(result: CartResult) {
    const answer = await shop.order(result);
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

export const savedCart: Cart = {
  currency: "EUR",
  lines: [
    { id: "lamp", name: "Desk lamp", variant: "Black", quantity: 1, price: 8900 },
    { id: "mug", name: "Stoneware mug", image: "/mug.webp", quantity: 4, price: 1400 },
  ],
  fees: [{ id: "delivery", name: "Delivery", amount: 490 }], // below zero for a discount
};

export function logChanges(saved: Cart, current: Cart, log: (line: string) => void): void {
  const { changes, difference } = compareCart(saved, current);
  if (difference) log(`${changes.length} changes, ${formatMoney(difference, "EUR", "en")}`);
}

// Outbox
type Task = { id: string; title: string; notes: string };
type Edit = { base: Task; task: Task };
declare function loadTask(id: string): Promise<Task | null>;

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

export const saveTask = (base: Task, task: Task): string =>
  outbox.add({ label: `Edited “${task.title}”`, key: task.id, payload: { base, task } });

export function OutboxQuickStart(): React.JSX.Element {
  return <Outbox outbox={outbox} />;
}

export function TaskOutbox(): React.JSX.Element {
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

export function WaitingCount(): React.JSX.Element {
  const waiting = useOutbox(outbox, (state) => state.waiting);
  return <span>{waiting}</span>;
}
