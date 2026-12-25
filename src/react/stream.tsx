import {
  type ComponentType,
  memo,
  type ReactElement,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReplyAnimation } from "./context";
import { matches } from "./shared/dialog";
import { Text } from "./text";

const CHUNK = 8;
const RUNS = 6;
const TICK_MS = 16;
const PARSE_MS = 120;

type Renderer = ComponentType<{ text: string }>;

/**
 * True while the reader asks for less movement, read once for an initial SSR-safe value. Follows
 * later changes only while `watch` is set, so a long chat doesn't hold a listener per reply.
 */
function useReducedMotion(watch: boolean): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduce, setReduce] = useState(() => matches(query));
  useEffect(() => {
    if (!watch || typeof matchMedia !== "function") return;
    const list = matchMedia(query);
    const sync = () => setReduce(list.matches);
    sync();
    list.addEventListener?.("change", sync);
    return () => list.removeEventListener?.("change", sync);
  }, [watch]);
  return reduce;
}

/**
 * The visible part of a typewriter reply. About 60 characters a second; a rising backlog
 * advances faster so it never trails the stream for long. The full text stays in the store and
 * the announcer reads it, so only the paint lags.
 */
function Typewriter({
  text,
  live,
  Markdown,
}: {
  text: string;
  live: boolean;
  Markdown?: Renderer;
}) {
  const [shown, setShown] = useState(() => (live ? 0 : text.length));
  const arrived = useRef(text);
  const streaming = useRef(live);
  arrived.current = text;
  streaming.current = live;
  // The timer runs only while text is waiting, so an idle chat does no work.
  const typing = shown < text.length;
  useEffect(() => {
    if (!typing) return;
    const timer = setInterval(() => {
      setShown((seen) => {
        const full = arrived.current.length;
        if (seen >= full) return seen;
        const left = full - seen;
        const boost = streaming.current
          ? left > 48
            ? Math.ceil(left / 24)
            : 1
          : Math.ceil(left / 6);
        return Math.min(full, seen + Math.max(1, boost));
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [typing]);
  const visible = text.slice(0, Math.min(shown, text.length));
  if (!visible) return null;
  return Markdown ? (
    <Paced text={visible} live={live} Markdown={Markdown} />
  ) : (
    <Text text={visible} />
  );
}

/**
 * A streaming Markdown parse, paced: re-parsing the whole reply on every delta is quadratic in
 * its length, so it runs at most every `PARSE_MS`, then once more at the settled text.
 */
function Paced({
  text,
  live,
  Markdown,
}: {
  text: string;
  live: boolean;
  Markdown: Renderer;
}): ReactElement {
  const [shown, setShown] = useState(text);
  const latest = useRef(text);
  latest.current = text;
  // The parse only changes when the paced text does, so an unchanged reply is not re-rendered.
  const Parsed = useMemo(() => memo(Markdown), [Markdown]);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setShown(latest.current), PARSE_MS);
    return () => clearInterval(timer);
  }, [live]);
  return <Parsed text={live ? shown : text} />;
}

/**
 * Plain streamed text as bounded runs. Each run is keyed by its absolute offset so it mounts
 * once and fades in once; older runs fold into the settled string, keeping the node count flat.
 */
function Chunks({ text }: { text: string }): ReactElement {
  const head = Math.max(0, text.length - CHUNK * RUNS);
  const settled = text.slice(0, head);
  const tail = text.slice(head);
  const runs: ReactElement[] = [];
  for (let i = 0; i < tail.length; i += CHUNK) {
    runs.push(
      <span key={head + i} data-widgo-chunk="">
        {tail.slice(i, i + CHUNK)}
      </span>,
    );
  }
  return (
    <>
      {settled ? <Text text={settled} /> : null}
      {runs}
    </>
  );
}

/**
 * A Markdown reply keeps one wrapper: the host owns the markup, so splitting it into runs would
 * break inline syntax. Alternating the animation's name per beat restarts it without a remount,
 * and the beats are throttled so a fast stream settles instead of flickering.
 */
function Settle({
  text,
  Markdown,
  wait,
}: {
  text: string;
  Markdown: Renderer;
  wait: number;
}): ReactElement {
  const [beat, setBeat] = useState(0);
  const last = useRef(Date.now());
  useEffect(() => {
    if (!text) return;
    const now = Date.now();
    if (now - last.current < wait) return;
    last.current = now;
    setBeat((n) => n + 1);
  }, [text, wait]);
  return (
    <div data-widgo-reply-text="" data-beat={beat % 2}>
      <Paced text={text} live Markdown={Markdown} />
    </div>
  );
}

export type ReplyTextProps = {
  text: string;
  markdown?: Renderer;
  animation: ReplyAnimation;
  /** True while the reply is still streaming. */
  live: boolean;
};

/** Assistant text with the host's chosen reply animation. A settled reply is one plain render. */
export function ReplyText({
  text,
  markdown: Markdown,
  animation,
  live,
}: ReplyTextProps): ReactElement {
  const reduce = useReducedMotion(animation === "typewriter" || (live && animation !== "none"));
  if (!reduce && animation === "typewriter") {
    return <Typewriter text={text} live={live} Markdown={Markdown} />;
  }
  // A host Markdown renderer owns its nodes; it gets one settling wrapper, not run spans.
  if (!reduce && live && (animation === "fade" || animation === "blur")) {
    if (Markdown)
      return <Settle text={text} Markdown={Markdown} wait={animation === "blur" ? 300 : 200} />;
    return <Chunks text={text} />;
  }
  if (!Markdown) return <Text text={text} />;
  return live ? <Paced text={text} live Markdown={Markdown} /> : <Markdown text={text} />;
}
