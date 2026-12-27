import {
  type Cart,
  CartCheck,
  type CartLabels,
  type CartLine,
  type CartResult,
  formatMoney,
} from "@widgo/react/cart";
import "@widgo/react/cart.css";
import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?variant=, ?placement=, ?theme=, ?dir=rtl, ?long (labels as long as German
// makes them, and a name without a space in it), ?many=N (N more lines that got dearer), ?all (every
// kind of change), ?tax (the shop's own total), ?currency= (EUR, JPY, KWD), ?tolerance= and ?state=.
// Without a state the page is a plain checkout: press Continue to payment. The states: open, settled,
// swap (the replacements unfolded), loading, none and unloaded (replacements that take forever, don't
// exist, or don't load), chosen (one of them picked), next and review (`steps`), pending and untold
// (the shop's total takes forever, or doesn't load), saving, failed, again (the cart changes once
// more), empty (everything sold out), same (nothing changed, so nothing is asked).
const params = new URLSearchParams(location.search);
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";

const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};
const theme = one("theme", ["light", "dark"] as const);
if (theme) document.documentElement.style.colorScheme = theme;
const state = one("state", [
  "open",
  "settled",
  "swap",
  "loading",
  "none",
  "unloaded",
  "chosen",
  "next",
  "review",
  "pending",
  "untold",
  "saving",
  "failed",
  "again",
  "empty",
  "same",
] as const);
const long = params.has("long");
const inline = params.get("placement") === "inline";
const currency = one("currency", ["EUR", "JPY", "KWD"] as const) ?? "EUR";
const locale = long ? "de" : "en";

// What the host received, read by the e2e suite.
const log = {
  confirmed: [] as CartResult[],
  cancelled: [] as CartResult[],
  notified: [] as string[],
  open: [] as boolean[],
};
Object.assign(window, { cartLog: log });

const line = (
  id: string,
  name: string,
  quantity: number,
  price: number,
  more: Partial<CartLine> = {},
): CartLine => ({
  id,
  name,
  quantity,
  price,
  image: `/cart/${id}.svg`,
  href: `#${id}`,
  ...more,
});
const lamp = line("lamp", "Desk lamp", 1, 8900, { variant: "Black", image: "/away/lamp.svg" });
const mug = line(
  "mug",
  long ? "Steingutbecher-mit-handgeformtem-Henkel-aus-Skandinavien" : "Stoneware mug",
  4,
  1400,
);
const vase = line("vase", "Ribbed vase", 1, 3800, { image: "/away/vase.svg" });
const candle = line("candle", "Beeswax candle", 2, 1200);
const napkins = line("napkins", "Linen napkins", 1, 3200, { variant: "Set of 4" });
const bowl = line("bowl", "Serving bowl", 5, 2600);
const tray = line("tray", "Oak tray", 1, 4500, { image: undefined });
const extra = (rise: number) =>
  Array.from({ length: Number(params.get("many")) || 0 }, (_, i) =>
    line(`extra${i}`, `Plate no. ${i + 1}`, 1, 900 + i + rise, { image: undefined }),
  );
const all = params.has("all");
const delivery = { id: "delivery", name: "Delivery", amount: 490 };

const taxes = params.has("tax") || state === "pending" || state === "untold";
/** The sum, with a fifth on top where this shop adds tax. */
const price = (lines: readonly CartLine[], fees: Cart["fees"] = []) => {
  const net =
    lines.reduce((sum, l) => sum + l.price * l.quantity, 0) +
    fees.reduce((sum, f) => sum + f.amount, 0);
  return taxes ? net + Math.round(net / 5) : net;
};
const withTotal = (cart: Cart): Cart =>
  taxes ? { ...cart, total: price(cart.lines, cart.fees) } : cart;

const saved = withTotal({
  currency,
  lines: [lamp, mug, vase, candle, napkins, ...(all ? [bowl, tray] : []), ...extra(0)],
  fees: [delivery],
});
/** The lamp is dearer, two mugs are left, the vase is sold out, and the candles cost less. */
const priced = withTotal({
  currency,
  lines: [
    { ...lamp, price: 9400 },
    { ...mug, quantity: 2 },
    { ...candle, price: 950 },
    napkins,
    ...(all
      ? [
          { ...bowl, rule: { step: 2 } },
          line("board", "Ash serving board", 1, 4200, { image: undefined, replaces: "tray" }),
          line("card", "Care guide", 1, 0, { image: undefined }),
        ]
      : []),
    ...extra(100),
  ],
  fees: [{ ...delivery, amount: 690 }],
});
const again = withTotal({
  ...priced,
  lines: priced.lines.map((l) => (l.id === "candle" ? { ...l, price: 1300 } : l)),
});
const vases = [
  line("jug", "Stoneware jug", 1, 4200),
  line("bottle", "Bottle vase", 1, 3400, { variant: "Matt black" }),
  line("bowl", "Footed bowl", 1, 3800),
  line("tall", "Tall vase", 1, 5600, { image: undefined }),
];

const german: Partial<CartLabels> = {
  title: "Der Warenkorb hat sich zwischenzeitlich geändert",
  intro:
    "Preise oder Verfügbarkeiten sind inzwischen anders. Es wurde noch nichts verbindlich bestellt.",
  up: "{amount} teurer als beim Speichern",
  upEach: "Je {amount} teurer als beim Speichern",
  down: "{amount} günstiger als beim Speichern",
  downEach: "Je {amount} günstiger als beim Speichern",
  fewer: "{quantity} von {wanted} verfügbar",
  gone: "Derzeit ausverkauft",
  ruleStep: "Nur in Schritten von {count} erhältlich",
  replaced: "Anstelle von {name}",
  added: "Vom Geschäft hinzugefügt",
  fresh: "Neu geändert",
  accept: "Preisänderung annehmen",
  take: "{quantity} Stück übernehmen",
  swap: "Ersatzartikel aussuchen",
  remove: "Aus dem Warenkorb entfernen",
  notify: "Bei Wiederverfügbarkeit benachrichtigen",
  undo: "Rückgängig machen",
  acceptAll: "Alle geänderten Preise und Mengen annehmen",
  accepted: "Angenommen",
  removed: "Aus dem Warenkorb entfernt",
  swapped: "Ersetzt durch {name}",
  unset: "Noch nicht entschieden",
  offersFound: { one: "{count} Ersatzartikel", other: "{count} Ersatzartikel" },
  offersLoading: "Ersatzartikel werden gesucht",
  offersEmpty: "Derzeit gibt es keine Ersatzartikel",
  offersFailed: "Die Ersatzartikel konnten nicht geladen werden.",
  more: "{amount} teurer",
  less: "{amount} günstiger",
  even: "Gleicher Preis",
  before: "Vorher",
  total: "Gesamtbetrag",
  totalUp: "{amount} mehr als vorher",
  totalDown: "{amount} weniger als vorher",
  totalEven: "Unverändert gegenüber vorher",
  totalPending: "Der Gesamtbetrag wird aktualisiert",
  totalFailed: "Der Gesamtbetrag konnte nicht geladen werden.",
  empty: "In dieser Bestellung ist nichts mehr enthalten",
  left: { one: "Noch {count} Entscheidung offen", other: "Noch {count} Entscheidungen offen" },
  ready: "Alles entschieden",
  changed: "Es hat sich noch etwas geändert. Bitte noch einmal ansehen: {names}.",
  failed: "Das hat nicht geklappt. Alle Entscheidungen sind noch da.",
  cancel: "Zurück zum Warenkorb",
  confirm: "Zahlungspflichtig bestellen",
  saving: "Wird bestätigt",
  retry: "Noch einmal versuchen",
  leave: "Zurück zum Geschäft",
  step: "Entscheidung {current} von {total}",
  back: "Vorherige Entscheidung",
  next: "Nächste Entscheidung",
  review: "Noch einmal überprüfen",
  change: "Entscheidung ändern",
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const forever = new Promise<never>(() => {});

/** Presses its way into a state that takes more than props to get to. */
async function play() {
  const one = (selector: string) =>
    document.querySelector<HTMLElement>(`[data-state="open"] ${selector}`);
  const press = async (selector: string) => {
    for (let i = 0; i < 200; i++) {
      const el = one(selector);
      if (el && !document.getAnimations().length) return el.click();
      await wait(20);
    }
  };
  const answers = async () => {
    await press("[data-widgo-ct-title]");
    // Accepts each, and removes what is sold out.
    for (let i = 0; i < 400 && !one("[data-widgo-ct-review]"); i++) {
      const row = one("[data-widgo-ct-row][data-open]");
      if (!row) {
        if (params.get("variant") === "steps") await press("[data-widgo-ct-confirm]");
        else return;
      } else if (row.matches("[data-out]")) {
        const names = [...row.querySelectorAll<HTMLElement>("[data-widgo-ct-choice]")];
        names.find((b) => /^(?:Remove|Aus dem)/.test(b.textContent ?? ""))?.click();
      } else row.querySelector<HTMLElement>("[data-widgo-ct-choice]")?.click();
      await wait(20);
    }
  };
  switch (state) {
    case "swap":
    case "loading":
    case "none":
    case "unloaded":
    case "chosen":
      if (params.get("variant") === "steps") {
        // The vase is the third question.
        await press("[data-widgo-ct-confirm]");
        await press("[data-widgo-ct-confirm]");
      } else await press("[data-out] [aria-expanded]");
      if (state === "chosen") await press("[data-widgo-ct-card]:first-child input");
      return;
    case "next":
      return press("[data-widgo-ct-confirm]");
    case "pending":
    case "untold":
      // Without the lamp it is another order, so the shop is asked what it costs.
      return press("[data-open] [data-widgo-ct-choice]:nth-of-type(3)");
    case "settled":
    case "review":
      return answers();
    case "saving":
    case "failed":
    case "again":
      await answers();
      return press("[data-widgo-ct-confirm]:not([aria-disabled])");
    default:
      return;
  }
}

function App() {
  const [cart, setCart] = useState(saved);
  // The cart as the shop has it, once it was asked.
  const [now, setNow] = useState<Cart | undefined>(
    !state
      ? undefined
      : state === "same"
        ? saved
        : state === "empty"
          ? { currency, lines: [] }
          : priced,
  );
  const [tries, setTries] = useState(0);
  const [status, setStatus] = useState("");
  const asked = useRef("");
  const money = (n: number) => formatMoney(n, currency, locale);

  const check = (
    <CartCheck
      before={cart}
      now={now}
      tolerance={Number(params.get("tolerance")) || 0}
      variant={one("variant", ["list", "receipt", "steps"] as const)}
      placement={inline ? "inline" : "dialog"}
      locale={locale}
      theme={theme}
      labels={long ? german : undefined}
      replacements={() => {
        if (state === "loading") return forever;
        if (state === "none") return [];
        if (state === "unloaded") return Promise.reject(new Error("offline"));
        return state ? vases : wait(500).then(() => vases);
      }}
      getTotal={
        taxes
          ? async (order) => {
              if (state === "pending") return forever;
              // Each order fails the first time it is asked about.
              const about = JSON.stringify(order.lines);
              if (state === "untold" && asked.current !== about) {
                asked.current = about;
                throw new Error("offline");
              }
              await wait(300);
              return price(order.lines, order.fees);
            }
          : undefined
      }
      onNotify={(lines) => log.notified.push(...lines.map((l) => l.id))}
      onEmpty={() => setStatus("Nothing was ordered.")}
      onConfirm={async (order) => {
        log.confirmed.push(order);
        setTries(tries + 1);
        await wait(state === "saving" ? 1e9 : 400);
        if (state === "failed" && tries === 0) throw new Error("offline");
        if (state === "again" && tries === 0) return { now: again };
        setCart({ currency, lines: order.lines, fees: order.fees });
        setNow(undefined);
        setStatus("On to payment.");
      }}
      onOpenChange={(open) => {
        log.open.push(open);
        if (!open) setNow(undefined);
      }}
      onCancel={(order) => {
        log.cancelled.push(order);
        setStatus("");
      }}
    />
  );

  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="#top">
            Holm & Fjord
          </a>
          <span>Secure checkout</span>
        </div>
      </header>
      <main className="wrap">
        <h1>Checkout</h1>
        <div className="cols">
          <div className="main">
            {inline && check}
            <section className="card">
              <h2>Delivery address</h2>
              <p>Elin Berg, Havnegata 12, 7010 Trondheim</p>
            </section>
            <section className="card">
              <h2>Delivery</h2>
              <p>Standard, 2 to 4 working days</p>
            </section>
            <section className="card">
              <h2>Payment</h2>
              <p>Card, chosen on the next page</p>
            </section>
          </div>
          <aside className="card">
            <h2>Your order</h2>
            <p>Saved on 18 December</p>
            <ul className="order">
              {cart.lines.slice(0, 7).map((l) => (
                <li key={l.id}>
                  {l.image ? <img src={l.image} alt="" /> : <span />}
                  <span>
                    {l.name}
                    <small>{[`${l.quantity} ×`, l.variant].filter(Boolean).join(" ")}</small>
                  </span>
                  <span>{money(l.price * l.quantity)}</span>
                </li>
              ))}
              {cart.fees?.map((f) => (
                <li key={f.id} className="fee">
                  <span>{f.name}</span>
                  <span>{money(f.amount)}</span>
                </li>
              ))}
              <li className="sum">
                <span>Total</span>
                <span>{money(price(cart.lines, cart.fees))}</span>
              </li>
            </ul>
            <button className="pay" type="button" onClick={() => setNow(priced)}>
              Continue to payment
            </button>
            <p className="status" role="status">
              {status}
            </p>
          </aside>
        </div>
      </main>
      {!inline && check}
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void play();
