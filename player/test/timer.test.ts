import { describe, expect, it } from "vitest";
import {
  LEAD_IN_MS,
  clockCuesBetween,
  clockView,
  cueTimeline,
  cuesBetween,
  formatClock,
  pauseTimer,
  resumeTimer,
  startClock,
  startTimer,
  stopTimer,
  timerView,
  type TimerConfig,
} from "../src/timer.ts";

const T0 = 1_000_000;
const min = 60_000;
const go = T0 + LEAD_IN_MS;

describe("timer from timestamps", () => {
  const amrap: TimerConfig = { fmt: "amrap", capMs: 20 * min };

  it("counts the lead-in down, then the AMRAP remaining time", () => {
    const s = startTimer(T0);
    expect(timerView(amrap, s, T0 + 1000)).toMatchObject({ phase: "lead-in", displayMs: 9000 });
    expect(timerView(amrap, s, go + 5 * min)).toMatchObject({ phase: "running", displayMs: 15 * min });
    expect(timerView(amrap, s, go + 25 * min)).toMatchObject({ phase: "done", displayMs: 0, progress: 1 });
  });

  it("is correct after a long gap without ticks (app in background, screen locked)", () => {
    const s = startTimer(T0);
    // No intermediate calls: the view only depends on the timestamps.
    expect(timerView(amrap, s, go + 12 * min + 345).displayMs).toBe(8 * min - 345);
  });

  it("pauses and resumes", () => {
    let s = startTimer(T0);
    s = pauseTimer(s, go + 2 * min);
    expect(timerView(amrap, s, go + 10 * min)).toMatchObject({ phase: "paused", displayMs: 18 * min });
    s = resumeTimer(s, go + 10 * min);
    expect(timerView(amrap, s, go + 11 * min).displayMs).toBe(17 * min);
  });

  it("EMOM shows the remaining time in the current minute", () => {
    const emom: TimerConfig = { fmt: "emom", capMs: 8 * min };
    const s = startTimer(T0);
    expect(timerView(emom, s, go + 2 * min + 15_000)).toMatchObject({ interval: 2, displayMs: 45_000 });
    expect(timerView(emom, s, go + 9 * min)).toMatchObject({ phase: "done", interval: 7 });
  });

  it("For Time counts up and stops on 'Fertig'", () => {
    const ft: TimerConfig = { fmt: "fortime", capMs: 18 * min };
    let s = startTimer(T0);
    expect(timerView(ft, s, go + 90_000).displayMs).toBe(90_000);
    s = stopTimer(s, go + 11 * min + 42_000);
    expect(timerView(ft, s, go + 30 * min)).toMatchObject({ phase: "done", displayMs: 11 * min + 42_000 });
  });

  it("stopping while paused keeps the paused time out", () => {
    const ft: TimerConfig = { fmt: "fortime", capMs: Infinity };
    let s = startTimer(T0);
    s = pauseTimer(s, go + min);
    s = stopTimer(s, go + 5 * min);
    expect(timerView(ft, s, go + 9 * min).displayMs).toBe(min);
  });
});

describe("cues", () => {
  it("AMRAP: 3-2-1-Los, one-minute warning, 3-2-1-Zeit", () => {
    const cues = cueTimeline({ fmt: "amrap", capMs: 20 * min });
    expect(cues.map((c) => c.at)).toEqual([
      -3000, -2000, -1000, 0, 19 * min, 20 * min - 3000, 20 * min - 2000, 20 * min - 1000, 20 * min,
    ]);
  });

  it("EMOM announces every minute", () => {
    const cues = cueTimeline({ fmt: "emom", capMs: 3 * min });
    const says = cues.filter((c) => "say" in c).map((c) => ("say" in c ? c.say : ""));
    expect(says).toEqual(["Los", "Minute 2", "Minute 3", "Zeit"]);
  });

  it("fires each cue once when ticking normally", () => {
    const cfg: TimerConfig = { fmt: "emom", capMs: 3 * min };
    const fired = [];
    for (let t = -LEAD_IN_MS; t < 3 * min + 1000; t += 250) fired.push(...cuesBetween(cfg, t, t + 250));
    expect(fired).toEqual(cueTimeline(cfg));
  });

  it("does not replay missed cues after the app was asleep", () => {
    const cfg: TimerConfig = { fmt: "emom", capMs: 10 * min };
    expect(cuesBetween(cfg, 30_000, 5 * min)).toEqual([]);
    expect(cuesBetween(cfg, 5 * min - 500, 5 * min + 200).map((c) => c.kind)).toEqual(["go"]);
  });
});

describe("formatClock", () => {
  it("formats minutes and seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65_400)).toBe("1:05");
    expect(formatClock(65_400, true)).toBe("1:06");
    expect(formatClock(20 * min)).toBe("20:00");
  });
});

describe("Countdown (Satzpause, Zeit-Übung)", () => {
  it("Pause startet sofort und endet mit „Weiter“", () => {
    const c = startClock("rest:1", "Pause", "rest", 90_000, 1_000_000);
    expect(clockView(c, 1_000_000).phase).toBe("running");
    expect(clockView(c, 1_000_000 + 30_000).displayMs).toBe(60_000);
    expect(clockView(c, 1_000_000 + 95_000)).toEqual({ phase: "done", displayMs: 0, progress: 1 });
    const end = clockCuesBetween(c, 1_000_000 + 89_500, 1_000_000 + 90_100);
    expect(end.map((x) => x.kind)).toEqual(["end"]);
    expect(end[0]).toMatchObject({ say: "Weiter" });
  });

  it("Zeit-Übung hat 3 s Vorlauf mit „Los“", () => {
    const c = startClock("2.0", "Plank", "work", 45_000, 0);
    expect(clockView(c, 1_000)).toMatchObject({ phase: "lead-in", displayMs: 2_000 });
    expect(clockCuesBetween(c, 2_900, 3_100).map((x) => x.kind)).toEqual(["go"]);
    expect(clockView(c, 3_000 + 45_000).phase).toBe("done");
  });

  it("spielt nach dem Schlafen keine alten Töne nach", () => {
    const c = startClock("rest:1", "Pause", "rest", 60_000, 0);
    expect(clockCuesBetween(c, 10_000, 70_000)).toEqual([]);
  });
});
