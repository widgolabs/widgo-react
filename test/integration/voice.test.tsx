import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChat } from "../../src/core/chat";
import { Composer } from "../../src/react/composer";
import { Root } from "../../src/react/root";
import { VoiceButton, type VoiceVariant } from "../../src/voice";
import { controlled } from "../helpers/controlled-adapter";

type Result = { isFinal: boolean; length: number; 0: { transcript: string } };
type Event = { resultIndex: number; results: { length: number; [index: number]: Result } };

class FakeRecognition {
  static all: FakeRecognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  started = false;
  stopped = 0;
  onresult: ((event: Event) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;

  constructor() {
    FakeRecognition.all.push(this);
  }

  start(): void {
    this.started = true;
  }

  stop(): void {
    this.started = false;
    this.stopped += 1;
    this.onend?.();
  }

  emit(resultIndex: number, ...items: { transcript: string; final: boolean }[]): void {
    const results: Event["results"] = { length: resultIndex + items.length };
    items.forEach((item, i) => {
      results[resultIndex + i] = {
        0: { transcript: item.transcript },
        isFinal: item.final,
        length: 1,
      };
    });
    this.onresult?.({ resultIndex, results });
  }
}

const support = (on: boolean) => {
  if (on) {
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      writable: true,
      value: FakeRecognition,
    });
  } else {
    Reflect.deleteProperty(window, "SpeechRecognition");
  }
};

class FakeTrack {
  stopped = 0;
  stop(): void {
    this.stopped += 1;
  }
}

class FakeAnalyser {
  fftSize = 0;
  frequencyBinCount = 32;
  getByteFrequencyData(data: Uint8Array): void {
    data.fill(128);
  }
}

class FakeAudioContext {
  static all: FakeAudioContext[] = [];
  closed = false;
  constructor() {
    FakeAudioContext.all.push(this);
  }
  createAnalyser(): FakeAnalyser {
    return new FakeAnalyser();
  }
  createMediaStreamSource(): { connect(analyser: FakeAnalyser): void } {
    return { connect: () => undefined };
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }
}

let track: FakeTrack;

function mic(impl?: () => Promise<unknown>): void {
  track = new FakeTrack();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(impl ?? (async () => ({ getTracks: () => [track] }))),
    },
  });
  Object.defineProperty(window, "AudioContext", {
    configurable: true,
    writable: true,
    value: FakeAudioContext,
  });
}

function noMic(): void {
  Reflect.deleteProperty(navigator, "mediaDevices");
  Reflect.deleteProperty(window, "AudioContext");
}

beforeEach(() => {
  FakeRecognition.all = [];
  FakeAudioContext.all = [];
  support(true);
});

afterEach(() => {
  cleanup();
  support(false);
  noMic();
  vi.restoreAllMocks();
});

function setup() {
  const chat = createChat({ adapter: controlled().adapter, schedule: (f) => f() });
  render(
    <Root chat={chat}>
      <Composer tools={<VoiceButton />} />
    </Root>,
  );
  const input = screen.getByRole("textbox", { name: "Type a message…" }) as HTMLTextAreaElement;
  return { chat, input, user: userEvent.setup() };
}

const status = () => document.querySelector('[role="status"]') as HTMLElement;
const button = () => screen.getByRole("button", { name: /Dictate|Stop dictating/ });

describe("VoiceButton", () => {
  it("renders nothing when the browser has no speech recognition", () => {
    support(false);
    setup();
    expect(screen.queryByRole("button", { name: /Dictate/ })).toBeNull();
  });

  it("is a pressed toggle named from the labels", () => {
    setup();
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().hasAttribute("data-listening")).toBe(false);
    expect(status().textContent).toBe("");
  });

  it("starts recognition with continuous interim results and announces listening", async () => {
    const { user } = setup();
    await user.click(button());
    const rec = FakeRecognition.all[0];
    expect(rec?.started).toBe(true);
    expect(rec?.continuous).toBe(true);
    expect(rec?.interimResults).toBe(true);
    expect(rec?.lang).toBe("en-US");
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(button().getAttribute("aria-label")).toBe("Stop dictating");
    expect(button().hasAttribute("data-listening")).toBe(true);
    expect(status().textContent).toBe("Listening…");
  });

  it("uses the lang prop and falls back to the document language", async () => {
    const chat = createChat({ adapter: controlled().adapter });
    const view = render(
      <Root chat={chat}>
        <Composer tools={<VoiceButton lang="fr-FR" />} />
      </Root>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Dictate" }));
    expect(FakeRecognition.all[0]?.lang).toBe("fr-FR");
    view.unmount();
    document.documentElement.lang = "de";
    render(
      <Root chat={chat}>
        <Composer tools={<VoiceButton />} />
      </Root>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Dictate" }));
    expect(FakeRecognition.all[1]?.lang).toBe("de");
    document.documentElement.lang = "";
  });

  it("shows interim text after the draft and keeps final text", async () => {
    const { input, user } = setup();
    input.value = "hi ";
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "there", final: false }));
    expect(input.value).toBe("hi there");
    act(() => rec.emit(0, { transcript: "there ", final: true }));
    expect(input.value).toBe("hi there ");
    act(() => rec.emit(1, { transcript: "friend", final: false }));
    expect(input.value).toBe("hi there friend");
    act(() => rec.emit(1, { transcript: "friend", final: true }));
    expect(input.value).toBe("hi there friend");
  });

  it("stops on a second press and drops a trailing interim result", async () => {
    const { input, user } = setup();
    input.value = "go ";
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "now ", final: true }));
    act(() => rec.emit(1, { transcript: "please", final: false }));
    expect(input.value).toBe("go now please");
    await user.click(button());
    expect(rec.stopped).toBe(1);
    expect(input.value).toBe("go now ");
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(status().textContent).toBe("");
  });

  it("stops when the recognizer ends on its own", async () => {
    const { user } = setup();
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => {
      rec.started = false;
      rec.onend?.();
    });
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().getAttribute("aria-label")).toBe("Dictate");
  });

  it("reports a blocked microphone", async () => {
    const { user } = setup();
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => {
      rec.onerror?.({ error: "not-allowed" });
      rec.onend?.();
    });
    expect(status().textContent).toBe("Microphone access is blocked.");
    expect(button().getAttribute("aria-pressed")).toBe("false");
  });

  it("reports hearing nothing", async () => {
    const { user } = setup();
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.onerror?.({ error: "no-speech" }));
    expect(status().textContent).toBe("No speech detected.");
  });

  it("ignores other errors and a missing result slot", async () => {
    const { user } = setup();
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.onerror?.({ error: "network" }));
    expect(status().textContent).toBe("Listening…");
    act(() =>
      rec.onresult?.({
        resultIndex: 0,
        results: { length: 2, 1: { 0: { transcript: "x" }, isFinal: false, length: 1 } },
      }),
    );
    expect(button().getAttribute("aria-pressed")).toBe("true");
  });

  it("clears the message when dictation starts again", async () => {
    const { user } = setup();
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.onerror?.({ error: "no-speech" }));
    act(() => rec.onend?.());
    expect(status().textContent).toBe("No speech detected.");
    await user.click(button());
    expect(status().textContent).toBe("Listening…");
  });

  it("keeps a custom idle name", () => {
    const chat = createChat({ adapter: controlled().adapter });
    render(
      <Root chat={chat}>
        <Composer tools={<VoiceButton label="Speak" />} />
      </Root>,
    );
    expect(screen.getByRole("button", { name: "Speak" })).toBeTruthy();
  });

  it("stops recognition when it unmounts", async () => {
    const chat = createChat({ adapter: controlled().adapter });
    const view = render(
      <Root chat={chat}>
        <Composer tools={<VoiceButton />} />
      </Root>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Dictate" }));
    const rec = FakeRecognition.all[0] as FakeRecognition;
    view.unmount();
    expect(rec.stopped).toBe(1);
  });

  it("falls back to webkitSpeechRecognition", () => {
    support(false);
    Object.defineProperty(window, "webkitSpeechRecognition", {
      configurable: true,
      writable: true,
      value: FakeRecognition,
    });
    setup();
    expect(screen.getByRole("button", { name: "Dictate" })).toBeTruthy();
    Reflect.deleteProperty(window, "webkitSpeechRecognition");
  });

  it("survives a recognizer that refuses to start", async () => {
    class Broken extends FakeRecognition {
      start(): void {
        throw new Error("busy");
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      writable: true,
      value: Broken,
    });
    const { user } = setup();
    await user.click(button());
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Dictate" })).toBeTruthy();
  });
});

function setupVariant(variant: VoiceVariant) {
  const chat = createChat({ adapter: controlled().adapter, schedule: (f) => f() });
  const view = render(
    <Root chat={chat}>
      <Composer tools={<VoiceButton variant={variant} />} />
    </Root>,
  );
  const input = screen.getByRole("textbox", { name: "Type a message…" }) as HTMLTextAreaElement;
  return { chat, input, view, user: userEvent.setup() };
}

const wave = () => document.querySelector("[data-widgo-wave]") as HTMLElement | null;

describe("VoiceButton variants", () => {
  it("marks its variant for CSS and stays simple by default", () => {
    setup();
    expect(button().getAttribute("data-variant")).toBe("simple");
  });

  it("replaces send with a stop button while aura is listening", async () => {
    const { user, input } = setupVariant("aura");
    const toggle = () => document.querySelector("[data-widgo-voice]") as HTMLButtonElement;
    expect(document.querySelector("[data-widgo-voice-stop]")).toBeNull();
    await user.click(toggle());
    expect(toggle().getAttribute("data-variant")).toBe("aura");
    const stop = document.querySelector("[data-widgo-voice-stop]") as HTMLButtonElement;
    expect(stop.getAttribute("aria-label")).toBe("Stop dictating");
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "hello", final: true }));
    expect(input.value).toBe("hello");
    await user.click(stop);
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector("[data-widgo-voice-stop]")).toBeNull();
    expect(input.value).toBe("hello");
  });

  it("does not touch the microphone for the simple or aura styles", async () => {
    mic();
    const { user } = setupVariant("aura");
    await user.click(button());
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it("draws 24 bars from the analyser while wave listens", async () => {
    mic();
    let frame: FrameRequestCallback | null = null;
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frame = cb;
      return 7;
    });
    const cancel = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
    const { user } = setupVariant("wave");
    await user.click(button());
    await act(async () => undefined);

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(wave()?.getAttribute("data-widgo-wave-state")).toBe("live");
    const bars = document.querySelectorAll("[data-widgo-wave] > span");
    expect(bars).toHaveLength(24);
    expect(frame).toBeTruthy();
    act(() => frame?.(0));
    expect((bars[0] as HTMLElement).style.transform).toMatch(/scaleY/);

    await user.click(screen.getByRole("button", { name: "Cancel dictation" }));
    expect(cancel).toHaveBeenCalled();
    expect(FakeAudioContext.all[0]?.closed).toBe(true);
    expect(track.stopped).toBe(1);
    expect(wave()).toBeNull();
    raf.mockRestore();
    cancel.mockRestore();
  });

  it("discards the transcript on cancel and keeps it on confirm", async () => {
    mic();
    const { user, input } = setupVariant("wave");
    input.value = "keep ";
    await user.click(button());
    await act(async () => undefined);
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "this", final: true }));
    await user.click(screen.getByRole("button", { name: "Cancel dictation" }));
    expect(input.value).toBe("keep ");
    expect(button().getAttribute("aria-pressed")).toBe("false");

    await user.click(button());
    const next = FakeRecognition.all[1] as FakeRecognition;
    act(() => next.emit(0, { transcript: "this", final: true }));
    await user.click(screen.getByRole("button", { name: "Keep dictation" }));
    expect(input.value).toBe("keep this");
    expect(button().getAttribute("aria-pressed")).toBe("false");
  });

  it("falls back to a calm idle wave when the microphone is refused", async () => {
    mic(() => Promise.reject(new Error("denied")));
    const { user } = setupVariant("wave");
    await user.click(button());
    await act(async () => undefined);
    expect(wave()?.getAttribute("data-widgo-wave-state")).toBe("idle");
    expect(button().getAttribute("aria-pressed")).toBe("true");
  });

  it("falls back when the browser has no Web Audio", async () => {
    mic();
    Reflect.deleteProperty(window, "AudioContext");
    const { user } = setupVariant("wave");
    await user.click(button());
    await act(async () => undefined);
    expect(wave()?.getAttribute("data-widgo-wave-state")).toBe("idle");
    expect(track.stopped).toBe(1);
  });

  it("closes the microphone when the recognizer ends on its own", async () => {
    mic();
    const { user } = setupVariant("wave");
    await user.click(button());
    await act(async () => undefined);
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.onend?.());
    expect(FakeAudioContext.all[0]?.closed).toBe(true);
    expect(track.stopped).toBe(1);
    expect(wave()).toBeNull();
  });

  it("releases the microphone on unmount", async () => {
    mic();
    const { user, view } = setupVariant("wave");
    await user.click(button());
    await act(async () => undefined);
    view.unmount();
    expect(FakeAudioContext.all[0]?.closed).toBe(true);
    expect(track.stopped).toBe(1);
  });

  it("survives a StrictMode remount with a live waveform", async () => {
    mic();
    const chat = createChat({ adapter: controlled().adapter });
    render(
      <StrictMode>
        <Root chat={chat}>
          <Composer tools={<VoiceButton variant="wave" />} />
        </Root>
      </StrictMode>,
    );
    const toggle = document.querySelector("[data-widgo-voice]") as HTMLButtonElement;
    await userEvent.setup().click(toggle);
    await act(async () => undefined);
    expect(wave()?.getAttribute("data-widgo-wave-state")).toBe("live");
    expect(track.stopped).toBe(0);
  });

  it("releases a microphone that is granted after dictation was cancelled", async () => {
    let grant: (stream: unknown) => void = () => undefined;
    mic(() => new Promise((resolve) => (grant = resolve)));
    const { user } = setupVariant("wave");
    await user.click(button());
    await user.click(screen.getByRole("button", { name: "Cancel dictation" }));
    await act(async () => grant({ getTracks: () => [track] }));
    expect(track.stopped).toBe(1);
    expect(FakeAudioContext.all).toHaveLength(0);
    expect(wave()).toBeNull();
  });

  it("ignores a refusal that arrives after dictation was cancelled", async () => {
    const late: ((reason: Error) => void)[] = [];
    mic(() => new Promise((_, reject) => late.push(reject)));
    const { user } = setupVariant("wave");
    await user.click(button());
    await user.click(screen.getByRole("button", { name: "Cancel dictation" }));
    mic();
    await user.click(button());
    await act(async () => undefined);
    await act(async () => late[0]?.(new Error("denied")));
    expect(wave()?.getAttribute("data-widgo-wave-state")).toBe("live");
    expect(track.stopped).toBe(0);
  });

  it("keeps a quick restart going when the previous recognizer ends late", async () => {
    mic();
    // Real browsers fire `end` some time after `stop()`.
    vi.spyOn(FakeRecognition.prototype, "stop").mockImplementation(() => undefined);
    const { user, input } = setupVariant("wave");
    await user.click(button());
    await act(async () => undefined);
    const old = FakeRecognition.all[0] as FakeRecognition;
    await user.click(screen.getByRole("button", { name: "Cancel dictation" }));
    mic();
    await user.click(button());
    await act(async () => undefined);
    act(() => old.emit(0, { transcript: "stale", final: true }));
    act(() => old.onerror?.({ error: "no-speech" }));
    act(() => old.onend?.());
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(track.stopped).toBe(0);
    expect(input.value).toBe("");
    const rec = FakeRecognition.all[1] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "fresh", final: true }));
    expect(input.value).toBe("fresh");
  });

  it("does not bring a sent message back when the recognizer ends late", async () => {
    vi.spyOn(FakeRecognition.prototype, "stop").mockImplementation(() => undefined);
    const { user, input } = setupVariant("simple");
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "hello", final: true }));
    await user.click(button());
    await user.type(input, "{Enter}");
    expect(input.value).toBe("");
    act(() => rec.onend?.());
    expect(input.value).toBe("");
  });

  it("keeps the last words of a stopped recognizer, unless the draft changed", async () => {
    vi.spyOn(FakeRecognition.prototype, "stop").mockImplementation(() => undefined);
    const { user, input } = setupVariant("simple");
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "hello", final: true }));
    await user.click(button());
    act(() => rec.emit(1, { transcript: " wor", final: false }));
    expect(input.value).toBe("hello");
    act(() => rec.emit(1, { transcript: " world", final: true }));
    expect(input.value).toBe("hello world");
    await user.type(input, "{Enter}");
    act(() => rec.emit(2, { transcript: " again", final: true }));
    expect(input.value).toBe("");
  });

  it("does not bring back a message sent while still dictating", async () => {
    const { user, input } = setupVariant("simple");
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "hello", final: true }));
    act(() => rec.emit(1, { transcript: " wor", final: false }));
    await user.type(input, "{Enter}");
    expect(input.value).toBe("");
    // The phrase that was partly sent finishes; it is not repeated.
    act(() => rec.emit(1, { transcript: " world", final: true }));
    expect(input.value).toBe("");
    act(() => rec.emit(2, { transcript: "next", final: true }));
    expect(input.value).toBe("next");
    await user.click(button());
    expect(input.value).toBe("next");
  });

  it("keeps what was typed while dictating", async () => {
    const { user, input } = setupVariant("simple");
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "hello", final: true }));
    await user.type(input, "!");
    act(() => rec.emit(1, { transcript: " there", final: true }));
    expect(input.value).toBe("hello! there");
    await user.type(input, "?");
    await user.click(button());
    expect(input.value).toBe("hello! there?");
  });

  it("leaves the field alone when dictation ends by itself after a send", async () => {
    const { user, input } = setupVariant("simple");
    await user.click(button());
    const rec = FakeRecognition.all[0] as FakeRecognition;
    act(() => rec.emit(0, { transcript: "hello", final: true }));
    await user.type(input, "{Enter}");
    act(() => rec.onend?.());
    expect(input.value).toBe("");
  });
});
