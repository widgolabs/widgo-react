import { useId, useState } from "react";
import type { Consent } from "../core/consent";
import { Icon, XIcon } from "../react/icons";
import type { ConsentLabels, ConsentLayout } from "./types";

type Part = "reject" | "accept" | "customize" | "ok" | "save";

/** A widget button; the part name is its `data-widgo-cc-*` attribute and its label key. */
export const action = (
  part: Part,
  labels: ConsentLabels,
  onClick: () => void,
): React.JSX.Element => (
  <button key={part} type="button" {...{ [`data-widgo-cc-${part}`]: "" }} onClick={onClick}>
    {labels[part]}
  </button>
);

export type PreferencesProps = {
  consent: Consent;
  layout: ConsentLayout;
  labels: ConsentLabels;
  /** The heading's id: it names the dialog around the preferences. */
  titleId: string;
  /** Leaves without saving. */
  onClose(): void;
};

/** Every category with its switch, and the choices that close the preferences. */
export function Preferences({
  consent,
  layout,
  labels,
  titleId,
  onClose,
}: PreferencesProps): React.JSX.Element {
  const base = useId();
  // A draft, prefilled with the current choices; nothing is stored until a button says so.
  const [draft, setDraft] = useState(() => consent.get().categories);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const accordion = layout === "accordion";
  const optional = consent.categories.some((c) => !c.required);

  return (
    <div data-widgo-cc-prefs-body="">
      <div data-widgo-cc-header="">
        <h2 id={titleId} data-widgo-cc-title="">
          {labels.preferences}
        </h2>
        <button type="button" aria-label={labels.close} data-widgo-cc-close="" onClick={onClose}>
          <XIcon size={18} />
        </button>
      </div>
      <ul data-widgo-cc-categories="" data-layout={layout}>
        {consent.categories.map(({ id, label, description, required }, i) => {
          const labelId = `${base}${i}l`;
          const descId = description ? `${base}${i}d` : undefined;
          const open = !!expanded[id];
          return (
            <li key={id} data-widgo-cc-category="">
              <div data-widgo-cc-row="">
                {accordion && descId ? (
                  <button
                    type="button"
                    id={labelId}
                    aria-expanded={open}
                    aria-controls={descId}
                    data-widgo-cc-expand=""
                    onClick={() => setExpanded((e) => ({ ...e, [id]: !open }))}
                  >
                    {label}
                    <Icon d="m6 9 6 6 6-6" size={16} />
                  </button>
                ) : (
                  <span id={labelId} data-widgo-cc-label="">
                    {label}
                  </span>
                )}
                {required ? (
                  <span data-widgo-cc-required="">{labels.required}</span>
                ) : (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft[id] === true}
                    aria-labelledby={labelId}
                    aria-describedby={accordion ? undefined : descId}
                    data-widgo-cc-switch=""
                    onClick={() => setDraft((d) => ({ ...d, [id]: !d[id] }))}
                  />
                )}
              </div>
              {descId && (
                <p id={descId} data-widgo-cc-description="" hidden={accordion && !open}>
                  {description}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div data-widgo-cc-actions="">
        {optional
          ? [
              action("reject", labels, consent.rejectAll),
              action("accept", labels, consent.acceptAll),
              action("save", labels, () => consent.save(draft)),
            ]
          : action("ok", labels, () => consent.save(draft))}
      </div>
    </div>
  );
}
