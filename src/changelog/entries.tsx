import type { ReactNode } from "react";
import { timeOf } from "../core/changelog";
import type { ChangelogEntry, ChangelogLabels, ChangelogLayout } from "./types";

const LINK = /^(?:https?|mailto|tel):$/;
const IMAGE = /^(?:https?|blob):$/;

/** The URL if its scheme is allowed (relative ones resolve to https), else undefined. */
export function safeUrl(url: string | undefined, image = false): string | undefined {
  if (!url) return;
  try {
    // The parser strips tabs, newlines and case, so "java\tscript:" can't slip through.
    return (image ? IMAGE : LINK).test(new URL(url, "https://widgo.invalid").protocol)
      ? url
      : undefined;
  } catch {
    return;
  }
}

/** Newest first; dates that don't parse go last. A copy: the host's array is left alone. */
export function sortEntries(entries: readonly ChangelogEntry[]): ChangelogEntry[] {
  const key = (e: ChangelogEntry) => timeOf(e.date) || Number.NEGATIVE_INFINITY;
  return [...entries].sort((a, b) => key(b) - key(a));
}

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** The visible text and the `dateTime` of an entry's date. */
export function formatDate(date: string | Date, locale?: string): [string, string | undefined] {
  const time = timeOf(date);
  if (Number.isNaN(time)) return [String(date), undefined];
  // A bare ISO day is midnight UTC: format it in UTC, or it shows as the day before in the Americas.
  const text = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: typeof date === "string" && DAY_ONLY.test(date) ? "UTC" : undefined,
  }).format(time);
  return [text, typeof date === "string" ? date : date.toISOString()];
}

export const DateText = ({
  date,
  locale,
}: {
  date: string | Date;
  locale?: string;
}): React.JSX.Element => {
  const [text, dateTime] = formatDate(date, locale);
  return (
    // The server's locale and time zone can differ from the visitor's.
    <time data-widgo-cl-date="" dateTime={dateTime} suppressHydrationWarning>
      {text}
    </time>
  );
};

export const Tag = ({ tag }: { tag?: string }): ReactNode =>
  tag ? <span data-widgo-cl-tag="">{tag}</span> : null;

export const Image = ({ image }: { image?: ChangelogEntry["image"] }): ReactNode => {
  const src = safeUrl(image?.src, true);
  return src ? (
    <img data-widgo-cl-image="" src={src} alt={image?.alt} loading="lazy" decoding="async" />
  ) : null;
};

type EntryListProps = {
  entries: readonly ChangelogEntry[];
  layout: ChangelogLayout;
  unread: ReadonlySet<string>;
  labels: ChangelogLabels;
  locale?: string;
};

/** The entries in one of three layouts; unread ones get a dot and `data-unread`. */
export function EntryList({
  entries,
  layout,
  unread,
  labels,
  locale,
}: EntryListProps): React.JSX.Element {
  const compact = layout === "compact";
  return (
    <ul data-widgo-cl-list="">
      {entries.map((entry) => {
        const isNew = unread.has(entry.id);
        const href = safeUrl(entry.href);
        const date = <DateText date={entry.date} locale={locale} />;
        const image = <Image image={entry.image} />;
        const title = (
          <h3 data-widgo-cl-title="">
            {isNew && (
              <>
                <span data-widgo-cl-dot="" aria-hidden="true" />
                <span data-widgo-sr="">{labels.new} </span>
              </>
            )}
            {compact && href ? <a href={href}>{entry.title}</a> : entry.title}
          </h3>
        );
        const body = entry.body != null && <div data-widgo-cl-body="">{entry.body}</div>;
        return (
          <li key={entry.id} data-widgo-cl-entry="" data-unread={isNew ? "" : undefined}>
            {layout === "cards" && image}
            {compact && image}
            <div data-widgo-cl-meta="">
              {date}
              <Tag tag={entry.tag} />
            </div>
            {title}
            {body}
            {layout === "timeline" && image}
            {!compact && href && (
              <a data-widgo-cl-more="" href={href}>
                {labels.more}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
