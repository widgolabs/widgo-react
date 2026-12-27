import type { WhileAwayGroup, WhileAwayItem, WhileAwayLabels } from "@widgo/react/away";
import type { ReactNode } from "react";

const icon = (path: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
);
const icons = {
  orders: icon(
    <>
      <path d="M21 8 12 3 3 8v8l9 5 9-5Z" />
      <path d="m3 8 9 5 9-5M12 13v8" />
    </>,
  ),
  comments: icon(<path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 20l1.9-5A7.5 7.5 0 1 1 20 11.5Z" />),
  jobs: icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>,
  ),
};

type Words = {
  labels?: Partial<WhileAwayLabels>;
  groups: Record<keyof typeof icons, Omit<WhileAwayGroup, "icon">>;
  text: ReactNode;
  greeting: string;
  /** Title and action label by item id. */
  items: Record<string, [title: string, action: string]>;
};

export const words: Record<"en" | "de" | "ar", Words> = {
  en: {
    greeting: "Good morning, Priya",
    groups: {
      orders: { label: "Orders", count: { one: "order", other: "orders" } },
      comments: { label: "Comments", count: { one: "comment", other: "comments" } },
      jobs: { label: "Finished jobs", count: { one: "job done", other: "jobs done" } },
    },
    text: (
      <>
        <p>
          Four orders came in and one of them can't ship yet: 1042 has no house number. Mara is
          waiting for linen swatches before she signs off the autumn lookbook.
        </p>
        <p>Your product photos are resized and ready to download.</p>
      </>
    ),
    items: {
      address: ["Order 1042 has no house number", "Fix address"],
      swatches: ["Mara asked for the linen swatches", "Reply"],
      o1047: ["Order 1047 was paid", "View"],
      cover: ["Jon approved the cover photo", "Open"],
      photos: ["Product photos are resized", "Download"],
      o1045: ["Order 1045 was paid", "View"],
      o1044: ["Order 1044 was returned", "Refund"],
      stock: ["Stock count is exported", "Download"],
      before: ["Seen before leaving", "Open"],
    },
  },
  de: {
    greeting: "Guten Morgen, Priya",
    labels: {
      title: "Während Ihrer Abwesenheit",
      duration: "{duration} abwesend",
      more: {
        one: "{n} weitere Benachrichtigung anzeigen",
        other: "{n} weitere Einträge anzeigen",
      },
      less: "Weniger anzeigen",
      dismiss: "Zusammenfassung schließen",
    },
    groups: {
      orders: { label: "Bestellungen", count: { one: "Bestellung", other: "Bestellungen" } },
      comments: {
        label: "Kundenkommentare",
        count: { one: "Kundenkommentar", other: "Kundenkommentare" },
      },
      jobs: {
        label: "Abgeschlossene Hintergrundaufträge",
        count: { one: "Hintergrundauftrag", other: "Hintergrundaufträge" },
      },
    },
    text: (
      <p>
        Vier Bestellungen sind eingegangen, eine davon lässt sich noch nicht versenden: Bei 1042
        fehlt die Hausnummer in der Lieferanschrift.
      </p>
    ),
    items: {
      address: [
        "Bestellung 1042: Hausnummer der Lieferanschrift fehlt",
        "Lieferanschrift ergänzen",
      ],
      swatches: ["Mara bittet um die Leinenstoffmusterkollektion", "Kommentar beantworten"],
      o1047: ["Bestellung 1047 wurde bezahlt", "Bestellung ansehen"],
      cover: ["Jon hat das Titelbild freigegeben", "Lookbook öffnen"],
      photos: ["Produktbilder wurden verkleinert", "Bilder herunterladen"],
      o1045: ["Bestellung 1045 wurde bezahlt", "Bestellung ansehen"],
      o1044: ["Bestellung 1044 wurde zurückgesendet", "Rückerstattung veranlassen"],
      stock: ["Warenbestandsliste wurde exportiert", "Liste herunterladen"],
      before: ["Vorher gesehen", "Öffnen"],
    },
  },
  ar: {
    greeting: "صباح الخير يا بريا",
    labels: {
      title: "أثناء غيابك",
      duration: "مدة الغياب: {duration}",
      more: "عرض {n} أخرى",
      less: "عرض أقل",
      dismiss: "إغلاق",
    },
    groups: {
      orders: { label: "الطلبات", count: "الطلبات" },
      comments: { label: "التعليقات", count: "التعليقات" },
      jobs: { label: "المهام المكتملة", count: "المهام المكتملة" },
    },
    text: <p>وصلت أربعة طلبات، وأحدها لا يمكن شحنه بعد: الطلب 1042 بلا رقم منزل.</p>,
    items: {
      address: ["الطلب 1042 بلا رقم منزل", "تصحيح العنوان"],
      swatches: ["طلبت مارا عينات الكتان", "رد"],
      o1047: ["تم دفع الطلب 1047", "عرض"],
      cover: ["وافق جون على صورة الغلاف", "فتح"],
      photos: ["صور المنتجات جاهزة", "تنزيل"],
      o1045: ["تم دفع الطلب 1045", "عرض"],
      o1044: ["أعيد الطلب 1044", "رد المبلغ"],
      stock: ["تم تصدير جرد المخزون", "تنزيل"],
      before: ["شوهد من قبل", "فتح"],
    },
  },
};

export const groupsOf = ({ groups }: Words): Record<string, WhileAwayGroup> => ({
  orders: { ...groups.orders, icon: icons.orders },
  comments: { ...groups.comments, icon: icons.comments },
  jobs: { ...groups.jobs, icon: icons.jobs },
});

/** The account's activity, dated back from the server's clock. */
export function itemsOf({ items }: Words, now: number, act: (id: string) => void): WhileAwayItem[] {
  const item = (
    id: string,
    group: keyof typeof icons,
    hours: number,
    rest: Partial<WhileAwayItem> = {},
  ): WhileAwayItem => {
    const [title, label] = items[id] as [string, string];
    return {
      id,
      group,
      title,
      date: new Date(now - hours * 36e5).toISOString(),
      href: `#${id}`,
      action: { label, onClick: () => act(id) },
      ...rest,
    };
  };
  return [
    item("swatches", "comments", 0.7, {
      image: { src: "/away/mara.svg" },
      meta: "Autumn lookbook",
    }),
    item("o1047", "orders", 2, { image: { src: "/away/lamp.svg" }, meta: "€84.00" }),
    item("cover", "comments", 3, { image: { src: "/away/jon.svg" }, meta: "Autumn lookbook" }),
    item("photos", "jobs", 5, { meta: "248 images" }),
    item("address", "orders", 6, {
      image: { src: "/away/vase.svg" },
      meta: "Ines Duarte",
      importance: 1,
    }),
    item("o1045", "orders", 8, { meta: "€126.50" }),
    item("o1044", "orders", 9, { image: { src: "/away/lamp.svg" }, meta: "Tom Okafor" }),
    item("stock", "jobs", 10, { meta: "1,204 rows" }),
    item("before", "jobs", 40),
  ];
}
