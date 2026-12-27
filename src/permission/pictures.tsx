import { useId } from "react";
import type { PermissionKind } from "../core/permission";
import { Icon } from "../react/icons";
import type { PermissionDrawing } from "./guides";

export const KIND_ICON: Record<PermissionKind, string> = {
  camera:
    "M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM16 11l6-3.5v9L16 13",
  microphone: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5 11a7 7 0 0 0 14 0M12 18v3",
  location:
    "M12 21s-7-5.7-7-11.2a7 7 0 0 1 14 0C19 15.3 12 21 12 21ZM14.5 9.8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  notifications: "M6 17v-6a6 6 0 0 1 12 0v6l1.5 1h-15ZM10 21h4",
};

const CHECK = "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8.5 12.2l2.4 2.4 4.6-5";
const CURSOR = "M0 0v17l4.4-4 2.9 6.6 3-1.3-2.9-6.5h6Z";
const GLYPH: Partial<Record<PermissionDrawing, string>> = {
  sliders:
    "M3 8h6M15 8h6M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM3 16h3M12 16h9M12 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  lock: "M8 11V8a4 4 0 0 1 8 0v3M7 11h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z",
  page: "M5 4h14v10H5ZM5 18h14M5 21.5h9",
  more: "M12 4.5v.01M12 12v.01M12 19.5v.01",
};

const BG = "var(--widgo-bg, #fff)";
const INK = "var(--widgo-fg, #000)";
const LINE = "var(--widgo-border, #ddd)";
const SOFT = "var(--widgo-surface, #eee)";

const Cursor = ({ transform }: { transform?: string }) => (
  <path
    d={CURSOR}
    transform={transform}
    fill={INK}
    stroke={BG}
    strokeWidth="1.5"
    strokeLinejoin="round"
  />
);

/** Two tilted cards: the first two permissions, or a tick and the only one. */
export const AskPicture = ({ kinds }: { kinds: readonly PermissionKind[] }): React.JSX.Element => (
  <div data-widgo-pm-picture="" aria-hidden="true">
    {[...(kinds.length > 1 ? [] : [CHECK]), ...kinds.map((k) => KIND_ICON[k])]
      .slice(0, 2)
      .map((d) => (
        <span key={d}>
          <Icon d={d} size={30} strokeWidth={1.75} />
        </span>
      ))}
  </div>
);

/**
 * A sketch of a browser asking: skeleton bars and one word, tilted and greyed. It must never pass
 * for the real prompt, so nothing in it is a control and assistive tech skips it.
 */
export const PromptSketch = ({ allow }: { allow: string }): React.JSX.Element => (
  <div data-widgo-pm-sketch="" aria-hidden="true">
    <div data-widgo-pm-sketch-bar="">
      <i />
    </div>
    <div data-widgo-pm-sketch-prompt="">
      <i />
      <i />
      <i />
      <div>
        <b />
        <b>
          {allow}
          {/* biome-ignore lint/a11y/noSvgWithoutTitle: the whole sketch is aria-hidden */}
          <svg viewBox="-1 -1 16 22" width="18" height="25">
            <Cursor />
          </svg>
        </b>
      </div>
    </div>
  </div>
);

export const Arrow = (): React.JSX.Element => (
  <svg
    data-widgo-pm-arrow=""
    viewBox="0 0 32 150"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M16 148V4M4 16 16 4l12 12" />
  </svg>
);

const bar = (x: number, y: number, width: number, height = 10, fill = LINE) => (
  <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx={height / 2} fill={fill} />
);

/** Part of a browser or settings window, with a magnifier over the control to press. */
export function ZoomDrawing({
  drawing,
  kind,
}: {
  drawing: PermissionDrawing;
  kind: PermissionKind;
}): React.JSX.Element {
  const clip = useId();
  const settings = drawing === "settings";
  // The menu sits at the end of the bar; every other icon at its start.
  const end = drawing === "more";
  return (
    <div data-widgo-pm-zoom="" aria-hidden="true">
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: aria-hidden; the steps say the same in words */}
      <svg viewBox="0 0 300 300">
        {/* Longer than its frame, which crops it. Mirrored for a control at the bar's end. */}
        <g transform={end ? "matrix(-1 0 0 1 300 0)" : undefined}>
          <rect x="48" y="66" width="560" height="560" rx="16" fill={BG} stroke={LINE} />
          {settings ? (
            <>
              <path d="M136 66v560" stroke={LINE} />
              {[96, 122, 148, 174, 200].map((y) => bar(66, y, y === 148 ? 54 : 44))}
              {[108, 158, 208, 258].map((y) => (
                <g key={y}>
                  {bar(158, y, 70)}
                  {bar(250, y, 26, 14)}
                </g>
              ))}
            </>
          ) : (
            <>
              <path d="M48 112h560" stroke={LINE} />
              {bar(end ? 100 : 66, 78, 480, 22, SOFT)}
              {bar(end ? 116 : 92, 84, 110)}
              {bar(72, 142, 150, 14)}
              {bar(72, 172, 230)}
              {bar(72, 192, 200)}
              {bar(72, 228, 230)}
              {bar(72, 248, 170)}
            </>
          )}
        </g>
        {/* The magnifier, drawn around its own centre. */}
        <g transform={`translate(${settings ? "180 168" : end ? "204 128" : "112 128"})`}>
          <clipPath id={clip}>
            <circle r="74" />
          </clipPath>
          <circle r="74" fill={BG} />
          <g clipPath={`url(#${clip})`}>
            {settings ? (
              <>
                <rect x="-56" y="-18" width="36" height="36" rx="10" fill={SOFT} />
                {bar(-12, -5, 26)}
                {bar(20, -12, 42, 24, INK)}
                <circle cx="50" r="9" fill={BG} />
                <path d="M-80-38H80M-80 38H80" stroke={LINE} />
              </>
            ) : (
              <>
                {end ? bar(-260, -36, 228, 72, SOFT) : bar(-52, -36, 260, 72, SOFT)}
                {!end && bar(36, -8, 120, 16)}
              </>
            )}
          </g>
          {!settings && (
            <g
              transform="translate(-24 -24) scale(2)"
              fill="none"
              stroke={INK}
              strokeWidth={end ? 3.5 : 1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={GLYPH[drawing] ?? KIND_ICON[kind]} />
              {drawing === "crossed" && (
                <>
                  <path d="M3 2l19 19" stroke={SOFT} strokeWidth="5" />
                  <path d="M3 3l18 18" />
                </>
              )}
            </g>
          )}
          <circle r="74" fill="none" stroke={LINE} strokeWidth="7" />
          <Cursor transform={`translate(${settings ? 42 : 14} 12) scale(1.6)`} />
        </g>
      </svg>
    </div>
  );
}
