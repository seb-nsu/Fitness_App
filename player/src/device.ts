// Browser features that only behave for real on the iPhone: sound, speech, wake lock, sharing.

// ---------- sound (Web Audio) ----------

type AudioSessionType = "auto" | "playback" | "transient" | "transient-solo" | "ambient" | "play-and-record";
type NavigatorWithAudioSession = Navigator & { audioSession?: { type: AudioSessionType } };

let ctx: AudioContext | null = null;

/** iOS: "playback" plays even with the silent switch on, "ambient" respects it (Safari ≥ 17). */
export function setIgnoreSilentSwitch(ignore: boolean): "supported" | "unsupported" {
  const session = (navigator as NavigatorWithAudioSession).audioSession;
  if (!session) return "unsupported";
  try {
    session.type = ignore ? "playback" : "ambient";
    return "supported";
  } catch {
    return "unsupported";
  }
}

/** Must run inside a tap handler: iOS only allows audio after a user gesture. */
export function unlockAudio(): void {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state !== "running") void ctx.resume();
  // A silent sound inside the gesture fully unlocks output on older iOS versions.
  const buffer = ctx.createBuffer(1, 1, 22_050);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start(0);
}

/** After returning from the background, iOS suspends the context; resume it. */
export function resumeAudio(): void {
  if (ctx && ctx.state !== "running") void ctx.resume().catch(() => {});
}

export function audioState(): string {
  return ctx?.state ?? "gesperrt";
}

export function beep(kind: "tick" | "go" | "end"): void {
  if (!ctx || ctx.state !== "running") return;
  const freq = kind === "tick" ? 880 : kind === "go" ? 1320 : 660;
  const duration = kind === "tick" ? 0.15 : 0.6;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

// ---------- speech ----------

let germanVoice: SpeechSynthesisVoice | null = null;

function pickVoice(): void {
  if (!("speechSynthesis" in window)) return;
  const voices = speechSynthesis.getVoices();
  germanVoice = voices.find((v) => v.lang === "de-DE" && v.localService) ?? voices.find((v) => v.lang.startsWith("de")) ?? null;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  pickVoice();
  speechSynthesis.addEventListener("voiceschanged", pickVoice);
}

export function speak(text: string): void {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "de-DE";
  if (germanVoice) u.voice = germanVoice;
  u.rate = 1.05;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

export function speechAvailable(): boolean {
  return "speechSynthesis" in window;
}

// ---------- wake lock ----------

let sentinel: WakeLockSentinel | null = null;
let wanted = false;
type WakeListener = (state: WakeLockStatus) => void;
export type WakeLockStatus = "aus" | "aktiv" | "nicht unterstützt" | "abgelehnt";
const listeners = new Set<WakeListener>();
let status: WakeLockStatus = "wakeLock" in navigator ? "aus" : "nicht unterstützt";

function setStatus(s: WakeLockStatus) {
  status = s;
  listeners.forEach((l) => l(s));
}

export function onWakeLockStatus(l: WakeListener): () => void {
  listeners.add(l);
  l(status);
  return () => listeners.delete(l);
}

async function acquire(): Promise<void> {
  if (!("wakeLock" in navigator) || document.visibilityState !== "visible" || sentinel) return;
  try {
    sentinel = await navigator.wakeLock.request("screen");
    setStatus("aktiv");
    sentinel.addEventListener("release", () => {
      sentinel = null;
      setStatus("aus");
    });
  } catch {
    setStatus("abgelehnt");
  }
}

export function keepScreenOn(on: boolean): void {
  wanted = on;
  if (on) void acquire();
  else if (sentinel) void sentinel.release();
}

// iOS (and every browser) drops the lock when the page is hidden: request it again on return.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      resumeAudio();
      if (wanted) void acquire();
    }
  });
}

// ---------- share / download ----------

export type ShareOutcome = "shared" | "downloaded" | "cancelled" | "failed";

/** Shares a file via the iOS share sheet; falls back to a download. Call from a tap handler. */
export async function shareFile(name: string, content: string): Promise<ShareOutcome> {
  const file = new File([content], name, { type: "application/json" });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // NotAllowedError etc.: fall through to download
    }
  }
  try {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
