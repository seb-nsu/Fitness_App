// Timer logic as pure functions. Everything is derived from wall-clock timestamps
// (Date.now()), never from counting ticks, so the timer stays right after the screen
// was locked or the app was in the background.

export type TimerFormat = "amrap" | "emom" | "fortime";

export const LEAD_IN_MS = 10_000;
export const EMOM_INTERVAL_MS = 60_000;
/** If the gap between two checks is larger than this, the app was asleep: skip missed cues. */
export const MAX_CUE_GAP_MS = 2_000;

export type TimerConfig = {
  fmt: TimerFormat;
  /** Time cap in ms. For Time without cap: Infinity. */
  capMs: number;
};

export type TimerState = {
  /** Timestamp of the tap on "Start". The workout itself begins LEAD_IN_MS later. */
  tappedAt: number;
  pausedAt: number | null;
  pausedTotal: number;
  /** Set when the timer was stopped (For Time: "Fertig") or the cap was reached. */
  stoppedAt: number | null;
};

export function startTimer(now: number): TimerState {
  return { tappedAt: now, pausedAt: null, pausedTotal: 0, stoppedAt: null };
}

export function pauseTimer(s: TimerState, now: number): TimerState {
  return s.pausedAt !== null || s.stoppedAt !== null ? s : { ...s, pausedAt: now };
}

export function resumeTimer(s: TimerState, now: number): TimerState {
  if (s.pausedAt === null) return s;
  return { ...s, pausedAt: null, pausedTotal: s.pausedTotal + (now - s.pausedAt) };
}

export function stopTimer(s: TimerState, now: number): TimerState {
  if (s.stoppedAt !== null) return s;
  const resumed = resumeTimer(s, now);
  return { ...resumed, stoppedAt: now };
}

/** Workout time in ms since "Los" (negative during the lead-in), capped at the time cap. */
export function elapsedMs(cfg: TimerConfig, s: TimerState, now: number): number {
  const end = s.stoppedAt ?? s.pausedAt ?? now;
  const raw = end - s.tappedAt - s.pausedTotal - LEAD_IN_MS;
  return Math.min(raw, cfg.capMs);
}

export type TimerView = {
  phase: "lead-in" | "running" | "paused" | "done";
  /** Big number on screen, in ms: lead-in countdown, AMRAP/EMOM remaining, For Time elapsed. */
  displayMs: number;
  elapsedMs: number;
  /** EMOM: current minute, starting at 0. */
  interval: number;
  /** 0..1 progress through the cap (For Time without cap: 0). */
  progress: number;
};

export function timerView(cfg: TimerConfig, s: TimerState, now: number): TimerView {
  const t = elapsedMs(cfg, s, now);
  const done = s.stoppedAt !== null || t >= cfg.capMs;
  const phase: TimerView["phase"] = done ? "done" : s.pausedAt !== null ? "paused" : t < 0 ? "lead-in" : "running";
  const progress = Number.isFinite(cfg.capMs) ? Math.min(1, Math.max(0, t / cfg.capMs)) : 0;
  if (t < 0) return { phase, displayMs: -t, elapsedMs: t, interval: 0, progress: 0 };
  switch (cfg.fmt) {
    case "amrap":
      return { phase, displayMs: Math.max(0, cfg.capMs - t), elapsedMs: t, interval: 0, progress };
    case "emom": {
      const interval = Math.min(Math.floor(t / EMOM_INTERVAL_MS), Math.ceil(cfg.capMs / EMOM_INTERVAL_MS) - 1);
      const intervalEnd = Math.min((interval + 1) * EMOM_INTERVAL_MS, cfg.capMs);
      return { phase, displayMs: Math.max(0, intervalEnd - t), elapsedMs: t, interval, progress };
    }
    case "fortime":
      return { phase, displayMs: t, elapsedMs: t, interval: 0, progress };
  }
}

export type Cue =
  | { kind: "tick"; at: number }
  | { kind: "go"; at: number; say: string }
  | { kind: "end"; at: number; say: string }
  | { kind: "say"; at: number; say: string };

/** All cues of a timer, as workout times in ms (lead-in is negative). */
export function cueTimeline(cfg: TimerConfig): Cue[] {
  const cues: Cue[] = [
    { kind: "tick", at: -3000 },
    { kind: "tick", at: -2000 },
    { kind: "tick", at: -1000 },
    { kind: "go", at: 0, say: "Los" },
  ];
  const cap = cfg.capMs;
  if (cfg.fmt === "emom") {
    for (let m = EMOM_INTERVAL_MS; m < cap; m += EMOM_INTERVAL_MS) {
      cues.push({ kind: "tick", at: m - 3000 }, { kind: "tick", at: m - 2000 }, { kind: "tick", at: m - 1000 });
      cues.push({ kind: "go", at: m, say: `Minute ${m / EMOM_INTERVAL_MS + 1}` });
    }
  }
  if (Number.isFinite(cap)) {
    if (cfg.fmt !== "emom" && cap >= 3 * 60_000) cues.push({ kind: "say", at: cap - 60_000, say: "Noch eine Minute" });
    cues.push({ kind: "tick", at: cap - 3000 }, { kind: "tick", at: cap - 2000 }, { kind: "tick", at: cap - 1000 });
    cues.push({ kind: "end", at: cap, say: cfg.fmt === "fortime" ? "Zeitlimit erreicht" : "Zeit" });
  }
  return cues.sort((a, b) => a.at - b.at);
}

/**
 * Cues that fall into (fromMs, toMs]. Returns nothing if the gap is larger than
 * MAX_CUE_GAP_MS: after the app was asleep, old beeps are not replayed.
 */
export function cuesBetween(cfg: TimerConfig, fromMs: number, toMs: number): Cue[] {
  if (toMs <= fromMs || toMs - fromMs > MAX_CUE_GAP_MS) return [];
  return cueTimeline(cfg).filter((c) => c.at > fromMs && c.at <= toMs);
}

export function formatClock(ms: number, roundUp = false): string {
  const totalSec = Math.max(0, roundUp ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}

// ---------- Countdown for rest between sets and for timed exercises ----------

/** One countdown at a time: rest after a set or a timed exercise (e.g. 45 s plank). */
export type Clock = {
  /** "rest:<block>" or "<block>.<item>" */
  key: string;
  label: string;
  /** Time of "Los" (a timed exercise gets a short lead-in, so this can lie in the future). */
  startedAt: number;
  durationMs: number;
  kind: "rest" | "work";
};

export const CLOCK_LEAD_IN_MS = 3_000;

export function startClock(key: string, label: string, kind: Clock["kind"], durationMs: number, now: number): Clock {
  return { key, label, kind, durationMs, startedAt: kind === "work" ? now + CLOCK_LEAD_IN_MS : now };
}

export function clockView(c: Clock, now: number): { phase: "lead-in" | "running" | "done"; displayMs: number; progress: number } {
  const t = now - c.startedAt;
  if (t < 0) return { phase: "lead-in", displayMs: -t, progress: 0 };
  if (t >= c.durationMs) return { phase: "done", displayMs: 0, progress: 1 };
  return { phase: "running", displayMs: c.durationMs - t, progress: t / c.durationMs };
}

export function clockCues(c: Clock): Cue[] {
  const d = c.durationMs;
  const cues: Cue[] = [];
  if (c.kind === "work") cues.push({ kind: "tick", at: -2000 }, { kind: "tick", at: -1000 }, { kind: "go", at: 0, say: "Los" });
  for (const s of [3000, 2000, 1000]) if (d - s > 0) cues.push({ kind: "tick", at: d - s });
  cues.push({ kind: "end", at: d, say: c.kind === "rest" ? "Weiter" : "Fertig" });
  return cues;
}

/** Cues of a clock between two checks; nothing after a long gap (app was asleep). */
export function clockCuesBetween(c: Clock, fromNow: number, toNow: number): Cue[] {
  if (toNow <= fromNow || toNow - fromNow > MAX_CUE_GAP_MS) return [];
  const from = fromNow - c.startedAt;
  const to = toNow - c.startedAt;
  return clockCues(c).filter((cue) => cue.at > from && cue.at <= to);
}
