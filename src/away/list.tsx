import { type ReactNode, useId } from "react";
import { timeOf } from "../core/away";
import { ago } from "./format";
import type { WhileAwayGroup, WhileAwayItem, WhileAwayList } from "./types";

const LINK = /^(?:https?|mailto|tel):$/;
const IMAGE = /^(?:https?|blob):$/;

/** The URL if its scheme is allowed (relative ones resolve to https), else undefined. */
function safeUrl(url: string | undefined, allowed = LINK): string | undefined {
  if (!url) return;
  try {
    // The parser strips tabs, newlines and case, so "java\tscript:" can't slip through.
    return allowed.test(new URL(url, "https://widgo.invalid").protocol) ? url : undefined;
  } catch {
    return;
  }
}

/** Items by group, each group where its first item is, so counts and headings agree. */
export function byGroup(items: readonly WhileAwayItem[]): [string, WhileAwayItem[]][] {
  const groups = new Map<string, WhileAwayItem[]>();
  for (const item of items) {
    const group = groups.get(item.group);
    if (group) group.push(item);
    else groups.set(item.group, [item]);
  }
  return [...groups];
}

const Name = ({ item, id }: { item: WhileAwayItem; id?: string }): React.JSX.Element => {
  const href = safeUrl(item.href);
  return (
    <span id={id} data-widgo-aw-name="">
      {href ? <a href={href}>{item.title}</a> : item.title}
    </span>
  );
};

const Detail = ({ item, locale }: { item: WhileAwayItem; locale?: string }): React.JSX.Element => {
  const time = timeOf(item.date);
  return (
    <span data-widgo-aw-detail="">
      {/* "248 images" would turn into "images 248" inside right-to-left text. */}
      {item.meta && <bdi data-widgo-aw-meta="">{item.meta}</bdi>}
      <time data-widgo-aw-time="" dateTime={new Date(time).toISOString()}>
        {ago(time, Date.now(), locale)}
      </time>
    </span>
  );
};

/** The item's own picture, or its group's icon. */
function picture(item: WhileAwayItem, group?: WhileAwayGroup): ReactNode {
  const src = safeUrl(item.image?.src, IMAGE);
  return src ? (
    <img src={src} alt={item.image?.alt ?? ""} loading="lazy" decoding="async" />
  ) : (
    (item.icon ?? group?.icon)
  );
}

const Action = ({ item, titleId }: { item: WhileAwayItem; titleId: string }): ReactNode => {
  const { action } = item;
  if (!action) return null;
  const href = safeUrl(action.href);
  const props = {
    "data-widgo-aw-action": "",
    // Several rows can say "Reply": the title tells them apart.
    "aria-describedby": titleId,
    onClick: () => action.onClick?.(),
    children: action.label,
  };
  return href ? <a href={href} {...props} /> : <button type="button" {...props} />;
};

type ItemsProps = {
  /** The visible items, in order. */
  items: readonly WhileAwayItem[];
  list: WhileAwayList;
  groups?: Record<string, WhileAwayGroup>;
  locale?: string;
};

/** The rows: under group headings, or as events, of which `single` leads with a larger one. */
export function Items({ items, list, groups, locale }: ItemsProps): React.JSX.Element {
  // Ids from the position: a host's own may hold spaces, which would split a reference in two.
  const base = useId();
  if (list === "grouped") {
    return (
      <>
        {byGroup(items).map(([key, own], g) => (
          <div key={key} data-widgo-aw-group="">
            <h3 id={base + g} data-widgo-aw-group-title="">
              {groups?.[key]?.icon && <span aria-hidden="true">{groups[key].icon}</span>}
              {groups?.[key]?.label ?? key}
            </h3>
            <ul aria-labelledby={base + g}>
              {own.map((item) => (
                <li key={item.id} data-widgo-aw-row="">
                  <Name item={item} />
                  <Detail item={item} locale={locale} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </>
    );
  }
  const pictures = items.map((item) => picture(item, groups?.[item.group]));
  return (
    <ul>
      {items.map((item, i) => {
        const id = base + i;
        const lead = list === "single" && i === 0;
        return (
          <li key={item.id} data-widgo-aw-row="" data-lead={lead ? "" : undefined}>
            {/* An empty tile keeps the titles aligned with the rows that have a picture. */}
            {pictures.some(Boolean) && (
              <span data-widgo-aw-media="" aria-hidden={item.image?.alt ? undefined : "true"}>
                {pictures[i]}
              </span>
            )}
            <div data-widgo-aw-main="">
              <div data-widgo-aw-what="">
                {lead && (
                  <span data-widgo-aw-eyebrow="">{groups?.[item.group]?.label ?? item.group}</span>
                )}
                <Name item={item} id={id} />
                <Detail item={item} locale={locale} />
              </div>
              <Action item={item} titleId={id} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
