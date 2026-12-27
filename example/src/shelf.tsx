import {
  KeepButton,
  Shelf,
  type ShelfEntry,
  ShelfItem,
  type ShelfLabels,
} from "@widgo/react/shelf";
import "@widgo/react/shelf.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Development switches: ?variant=, ?compare= (cards, table, or false for a host's own page),
// ?position=, ?surface=, ?theme=, ?dir=rtl, ?keep=N (starts with the first N laptops kept), ?max=,
// ?long (long titles, and labels as long as German makes them), ?share (adds Copy link and opens
// shared ones) and ?reset (starts with none).
const params = new URLSearchParams(location.search);
if (params.get("dir") === "rtl") document.documentElement.dir = "rtl";
const KEY = "halden-shelf";

const one = <T extends string>(key: string, values: readonly T[]): T | undefined => {
  const value = params.get(key) as T | null;
  return value && values.includes(value) ? value : undefined;
};

const theme = one("theme", ["light", "dark"] as const);
// The keep buttons are part of the page, so they follow its scheme and not the shelf's prop.
if (theme) document.documentElement.style.colorScheme = theme;

// What the host received, read by the e2e suite.
const log = { changes: [] as string[], compared: [] as string[] };
Object.assign(window, { shelfLog: log });
const ids = (items: readonly ShelfEntry[]) => items.map((i) => i.id).join();

const laptop = (
  id: string,
  title: string,
  line: string,
  own: Record<"price" | "screen" | "weight" | "battery", string> & { warranty?: string },
) => {
  // Most of the range has these in common, so a comparison has rows that match.
  const fields = { wireless: "Wi-Fi 7", warranty: "2 years", ...own };
  return { line, item: { id, title, image: `/shelf/${id}.webp`, href: `#${id}`, fields } };
};

const laptops = [
  laptop("aria", "Aria 13", "Light enough to forget it's there", {
    price: "$1,199",
    screen: "13.4 in",
    weight: "1.1 kg",
    battery: "17 hours",
  }),
  laptop("birch", "Birch 14", "The one for every day", {
    price: "$949",
    screen: "14 in",
    weight: "1.4 kg",
    battery: "14 hours",
  }),
  laptop("cobalt", "Cobalt 16 Studio", "For video, 3D and long renders", {
    price: "$2,499",
    screen: "16 in",
    weight: "2.2 kg",
    battery: "11 hours",
  }),
  laptop("dune", "Dune 13", "Quiet, fanless and all metal", {
    price: "$1,049",
    screen: "13 in",
    weight: "1.2 kg",
    battery: "18 hours",
  }),
  laptop("elm", "Elm 15", "A big screen for a small price", {
    price: "$799",
    screen: "15.6 in",
    weight: "1.7 kg",
    battery: "10 hours",
    warranty: "1 year",
  }),
  laptop("fjord", "Fjord 14 Pro", "Bright outdoors, fast indoors", {
    price: "$1,699",
    screen: "14.2 in",
    weight: "1.5 kg",
    battery: "16 hours",
  }),
];
const long = params.has("long");
if (long) {
  for (const { item } of laptops) item.title += " mit Hintergrundbeleuchtung und Ziffernblock";
}
const german: Partial<ShelfLabels> = {
  count: "{count} Geräte gemerkt",
  compare: "Gegenüberstellen",
  compareTitle: "Gerätevergleich",
  hint: "Zum Vergleichen 2 bis {max} Geräte auswählen",
  drop: "Hier ablegen und für später merken",
  dropCount: "{count} von {max} Geräten gemerkt",
  clear: "Alle entfernen",
  add: "Weiteres Gerät hinzufügen",
  copyLink: "Link zum Vergleich kopieren",
  shared: "Mit dir geteilte Auswahl",
  keepShared: "Diese Auswahl übernehmen",
  onlyDifferences: "Nur Unterschiede anzeigen",
  full: "Auf der Merkliste ist kein Platz mehr.",
};
const items = laptops.map((l) => l.item);

if (params.has("reset")) localStorage.removeItem(KEY);
const keep = Number(params.get("keep"));
if (keep) localStorage.setItem(KEY, JSON.stringify(items.slice(0, keep)));

function App() {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="#top">
            Halden
          </a>
          <nav aria-label="Shop">
            <a href="#laptops" aria-current="page">
              Laptops
            </a>
            <a href="#monitors">Monitors</a>
            <a href="#keyboards">Keyboards</a>
            <a href="#support">Support</a>
          </nav>
          <a className="bag" href="#bag">
            Bag
          </a>
        </div>
      </header>
      <main className="wrap">
        <div className="intro">
          <h1>Laptops</h1>
          <p>
            Six machines, no filler. Drag the ones you like to your shelf, or press Keep, and see
            them side by side.
          </p>
        </div>
        <ul className="grid">
          {laptops.map(({ item, line }) => (
            <li key={item.id}>
              <ShelfItem item={item} storageKey={KEY} data-testid={item.id}>
                <a className="photo" href={item.href} tabIndex={-1}>
                  <img src={item.image} alt={item.title} width={640} height={640} />
                </a>
                <div className="row">
                  <div>
                    <h2>
                      <a href={item.href}>{item.title}</a>
                    </h2>
                    <p>{line}</p>
                    <p className="price">{item.fields.price}</p>
                  </div>
                  <KeepButton item={item} storageKey={KEY} />
                </div>
              </ShelfItem>
            </li>
          ))}
        </ul>
        <footer>
          Free delivery and thirty days to change your mind. Prices include tax where it applies.
        </footer>
      </main>
      <Shelf
        storageKey={KEY}
        variant={one("variant", ["tray", "stack", "bar", "edge", "zone"] as const)}
        compare={
          params.get("compare") === "false" ? false : one("compare", ["cards", "table"] as const)
        }
        position={one("position", ["end", "start"] as const)}
        surface={one("surface", ["solid", "glow", "frosted"] as const)}
        theme={theme}
        max={Number(params.get("max")) || undefined}
        labels={long ? german : undefined}
        fields={[
          { key: "price", label: "Price" },
          { key: "screen", label: "Screen" },
          { key: "weight", label: "Weight" },
          { key: "battery", label: "Battery" },
          { key: "wireless", label: "Wireless" },
          { key: "warranty", label: "Warranty" },
        ]}
        share={
          params.has("share") || params.has("shelf")
            ? { resolve: (wanted) => items.filter((i) => wanted.includes(i.id)) }
            : undefined
        }
        onChange={(kept) => log.changes.push(ids(kept))}
        onCompare={(kept) => log.compared.push(ids(kept))}
      />
    </>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
