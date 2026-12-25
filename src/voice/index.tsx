import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useChatContext, useComposer } from "../react/context";

export type VoiceVariant = "simple" | "aura" | "wave";

export type VoiceButtonProps = {
  /** Recognition language; defaults to the document's language, then the browser's. */
  lang?: string;
  className?: string;
  /** Overrides the idle accessible name; defaults to `labels.voice`. */
  label?: string;
  /** Dictation look. `simple` is the quiet toggle; `aura` an aura; `wave` a live waveform. */
  variant?: VoiceVariant;
};

type Alternative = { transcript: string };
type Result = { isFinal: boolean; length: number; 0: Alternative };
type ResultList = { length: number; [index: number]: Result };
type ResultEvent = { resultIndex: number; results: ResultList };
type ErrorEvent = { error: string };

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((event: ResultEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onend: (() => void) | null;
};

type RecognitionCtor = new () => Recognition;

/** The waveform has 24 rounded bars, one per band of the analyser. */
const BARS = 24;

const recognitionCtor = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
};

/** Dictation through the browser's speech-to-text; renders nothing without support. */
export function VoiceButton({
  lang,
  className,
  label,
  variant = "simple",
}: VoiceButtonProps): React.JSX.Element | null {
  const { labels } = useChatContext();
  const composer = useComposer();
  const Recognition = recognitionCtor();
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const [wave, setWave] = useState<"live" | "idle" | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const base = useRef("");
  const final = useRef("");
  // The draft as dictation left it. Any other draft was sent or edited since.
  const written = useRef("");
  /** Whose late events still count: a stopped recognizer's do, a cancelled or replaced one's don't. */
  const session = useRef<Recognition | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const frame = useRef(0);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    return () => {
      session.current = null;
      recognition.current?.stop();
      recognition.current = null;
      if (frame.current) cancelAnimationFrame(frame.current);
      for (const track of stream.current?.getTracks() ?? []) track.stop();
      stream.current = null;
      void audio.current?.close();
      audio.current = null;
    };
  }, []);

  if (!Recognition) return null;

  // Every track and the context go as soon as dictation stops, however it stops.
  const stopMic = (): void => {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
    for (const track of stream.current?.getTracks() ?? []) track.stop();
    stream.current = null;
    if (audio.current) void audio.current.close();
    audio.current = null;
  };

  // Real mic levels: one analyser frame per animation frame, painted straight onto the bars.
  const startMic = async (rec: Recognition): Promise<void> => {
    try {
      const media = navigator.mediaDevices;
      if (!media?.getUserMedia) throw new Error("no microphone");
      const next = await media.getUserMedia({ audio: true });
      // Dictation can stop, or start again, while the browser is still asking.
      if (recognition.current !== rec) {
        for (const track of next.getTracks()) track.stop();
        return;
      }
      stream.current = next;
      const scope = window as unknown as {
        AudioContext?: new () => AudioContext;
        webkitAudioContext?: new () => AudioContext;
      };
      const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
      if (!Ctor) throw new Error("no audio context");
      const context = new Ctor();
      audio.current = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = 64;
      context.createMediaStreamSource(next).connect(analyser);
      void context.resume();
      const data = new Uint8Array(analyser.frequencyBinCount);
      const step = Math.max(1, Math.floor(data.length / BARS));
      const tick = (): void => {
        analyser.getByteFrequencyData(data);
        for (let i = 0; i < BARS; i++) {
          let sum = 0;
          for (let j = 0; j < step; j++) sum += data[i * step + j] ?? 0;
          const bar = bars.current[i];
          if (bar) bar.style.transform = `scaleY(${0.15 + Math.min(1, sum / step / 180)})`;
        }
        frame.current = requestAnimationFrame(tick);
      };
      setWave("live");
      tick();
    } catch {
      if (recognition.current !== rec) return;
      stopMic();
      setWave("idle");
    }
  };

  const write = (text: string): void => {
    composer.setDraft(text);
    written.current = composer.getDraft();
  };

  const settle = (keep: boolean): void => {
    if (composer.getDraft() !== written.current) return;
    write(base.current + (keep ? final.current : ""));
  };

  const start = (): void => {
    const rec = new Recognition();
    recognition.current = rec;
    session.current = rec;
    base.current = written.current = composer.getDraft();
    final.current = "";
    let seen = 0;
    let skip = 0;
    rec.lang = lang ?? (document.documentElement.lang || navigator.language);
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      if (session.current !== rec) return;
      const stopped = recognition.current !== rec;
      const draft = composer.getDraft();
      if (draft !== written.current) {
        // Words that arrive after a stop belong only in a draft nobody has sent or edited since.
        if (stopped) return;
        // Carry on from the new draft, without the phrases the old one already showed.
        base.current = draft;
        final.current = "";
        skip = seen;
      }
      seen = event.results.length;
      let interim = "";
      for (let i = Math.max(skip, event.resultIndex); i < event.results.length; i++) {
        const result = event.results[i];
        if (!result) continue;
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) final.current += text;
        else if (!stopped) interim += text;
      }
      write(base.current + final.current + interim);
    };
    rec.onerror = (event) => {
      if (session.current !== rec) return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setMessage(labels.voiceBlocked);
      } else if (event.error === "no-speech") {
        setMessage(labels.voiceNoSpeech);
      }
    };
    rec.onend = () => {
      if (session.current !== rec) return;
      session.current = null;
      // After a stop the draft is already settled, and may have been sent.
      if (recognition.current !== rec) return;
      recognition.current = null;
      stopMic();
      setWave(null);
      setListening(false);
      settle(true);
    };
    try {
      rec.start();
      setListening(true);
      setMessage("");
      if (variant === "wave") {
        setWave("idle");
        void startMic(rec);
      }
    } catch {
      recognition.current = null;
      session.current = null;
    }
  };

  const stop = (keep = true): void => {
    if (!keep) session.current = null;
    const rec = recognition.current;
    recognition.current = null;
    settle(keep);
    rec?.stop();
    stopMic();
    setWave(null);
    setListening(false);
    setMessage("");
  };

  return (
    <>
      <button
        type="button"
        className={className}
        data-widgo-voice=""
        data-variant={variant}
        data-listening={listening ? "" : undefined}
        aria-pressed={listening}
        aria-label={label ?? (listening ? labels.voiceStop : labels.voice)}
        onClick={(_e: MouseEvent<HTMLButtonElement>) => (recognition.current ? stop() : start())}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
      <span data-widgo-sr="" role="status" aria-live="polite">
        {message || (listening ? labels.listening : "")}
      </span>
      {variant === "aura" && listening ? (
        <button
          type="button"
          data-widgo-voice-stop=""
          aria-label={labels.voiceStop}
          onClick={() => stop()}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
            <rect x="6" y="6" width="12" height="12" rx="2.5" />
          </svg>
        </button>
      ) : null}
      {variant === "wave" && listening ? (
        <div data-widgo-voice-layer="">
          <div data-widgo-wave="" data-widgo-wave-state={wave ?? "idle"}>
            {Array.from({ length: BARS }, (_, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed set of bars, one per band
                key={i}
                ref={(el) => {
                  bars.current[i] = el;
                }}
              />
            ))}
          </div>
          <button
            type="button"
            data-widgo-voice-cancel=""
            aria-label={labels.voiceCancel}
            onClick={() => stop(false)}
          >
            ×
          </button>
          <button
            type="button"
            data-widgo-voice-confirm=""
            aria-label={labels.voiceConfirm}
            onClick={() => stop()}
          >
            ✓
          </button>
        </div>
      ) : null}
    </>
  );
}
