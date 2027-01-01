import { describe, expect, it } from "vitest";
import type { Exercise } from "../src/exercise.ts";
import type { PackageDetails } from "../src/generator.ts";
import type { Package, Result } from "../src/schema.ts";
import { defaultSettings } from "../src/settings.ts";
import type { HistoryEntry } from "../src/studio.ts";
import {
  calendar,
  dayOf,
  estimated1rm,
  exerciseProgress,
  mixActualVsTarget,
  muscleVolume,
  newBests,
  performedExercises,
  summary,
  swapUsage,
  workoutRecords,
} from "../src/stats.ts";

const PKG = "6f1f0a9e-3a64-4f0a-9d7b-1d7a2a0c9b11";
const NOW = new Date("2026-12-16T18:00:00");

const pkg: Package = {
  v: 1,
  id: PKG,
  created: "2026-12-01",
  loc: "Arbeit",
  win: [30, 45],
  w: [
    {
      id: "w1",
      name: "Kraft · Kniebeuge",
      kind: "strength",
      min: 38,
      load: 3,
      b: [
        { t: "warmup", x: [{ n: "Hampelmann", s: 30 }] },
        { t: "strength", fmt: "sets", rounds: 3, x: [{ n: "Goblet Squat", r: 8, kg: 16, alt: [{ n: "Kniebeuge", r: 15 }] }, { n: "Rudern", r: 10, kg: 12 }] },
      ],
    },
    { id: "w2", name: "AMRAP 20", kind: "metcon", min: 30, load: 2, b: [{ t: "metcon", fmt: "amrap", cap: 20, x: [{ n: "Burpee", r: 10 }, { n: "Swing", r: 15, kg: 16 }] }] },
  ],
};

const details: PackageDetails = {
  v: 1,
  packageId: PKG,
  seed: "x",
  locationId: "arbeit",
  window: [30, 45],
  workouts: [
    { id: "w1", kind: "strength", load: 3, patterns: ["Squat", "Pull"], reasons: [], items: [{ block: 0, item: 0, id: "jumping-jacks", alt: [] }, { block: 1, item: 0, id: "goblet-squat", alt: ["bodyweight-squat"] }, { block: 1, item: 1, id: "row", alt: [] }] },
    { id: "w2", kind: "metcon", load: 2, patterns: ["Plyometric"], reasons: [], items: [{ block: 0, item: 0, id: "burpee", alt: [] }, { block: 0, item: 1, id: "swing", alt: [] }] },
  ],
};

const ex = (id: string, primary: Exercise["primaryMuscles"], secondary: Exercise["secondaryMuscles"] = []) => [id, { id, primaryMuscles: primary, secondaryMuscles: secondary } as unknown as Exercise] as const;
const catalog = new Map([ex("goblet-squat", ["Quadriceps"], ["Glutes"]), ex("bodyweight-squat", ["Quadriceps"]), ex("row", ["Back"], ["Biceps"]), ex("swing", ["Glutes"]), ex("burpee", ["Chest"])]);

let n = 0;
function entry(workoutId: "w1" | "w2", finished: string, over: Partial<Result> = {}): HistoryEntry {
  n++;
  const w = pkg.w.find((x) => x.id === workoutId)!;
  return {
    v: 1,
    importedAt: finished,
    sourceFile: `f${n}.json`,
    workout: { name: w.name, kind: w.kind, loc: "Arbeit" },
    result: {
      v: 1,
      id: `3f1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a${String(n).padStart(2, "0")}`,
      packageId: PKG,
      workoutId,
      started: new Date(Date.parse(finished) - 40 * 60_000).toISOString(),
      finished,
      items: [],
      ...over,
    },
  };
}

const entries = [
  entry("w1", "2026-12-10T18:00:00", { rpe: 8, items: [{ block: 1, item: 0, kg: 16, reps: [8, 8, 7] }, { block: 1, item: 1, kg: 14, reps: [10, 10, 10] }] }),
  entry("w1", "2026-12-14T18:00:00", { rpe: 6, items: [{ block: 1, item: 0, swappedTo: 0, reps: [15, 15, 15] }, { block: 1, item: 1, reps: [10, 10, 9] }] }),
  entry("w2", "2026-12-12T18:00:00", { score: { rounds: 6, reps: 3 } }),
  entry("w2", "2026-12-15T18:00:00", { score: { rounds: 7 } }),
  entry("w2", "2026-10-01T18:00:00", { score: { rounds: 9 } }),
];
const input = { entries, packages: new Map([[PKG, pkg]]), details: new Map([[PKG, details]]), catalog };

describe("Statistik", () => {
  it("Überblick: Anzahl, Minuten, RPE, Arten und Orte im Zeitraum", () => {
    const s = summary(entries, 28, NOW);
    expect(s.count).toBe(4);
    expect(s.minutes).toBe(160);
    expect(s.avgRpe).toBe(7);
    expect(s.perKind).toMatchObject({ strength: 2, metcon: 2 });
    expect(s.perLocation).toEqual([{ loc: "Arbeit", count: 4 }]);
  });

  it("Kalender: volle Wochen ab Montag, Tage mit Trainings", () => {
    const days = calendar(entries, 2, NOW);
    expect(days[0]!.date).toBe("2026-12-07"); // Monday
    expect(days.at(-1)!.date).toBe("2026-12-16");
    expect(days.find((d) => d.date === "2026-12-10")).toEqual({ date: "2026-12-10", count: 1, minutes: 40 });
    expect(days.filter((d) => d.count > 0)).toHaveLength(4);
    expect(dayOf("2026-12-10T18:00:00")).toBe("2026-12-10");
  });

  it("Ziel-Mix Ist gegen Soll", () => {
    const rows = mixActualVsTarget(entries, defaultSettings().generator, NOW);
    expect(rows.find((r) => r.kind === "strength")).toEqual({ kind: "strength", actual: 50, target: 40 });
    expect(rows.find((r) => r.kind === "easy")).toEqual({ kind: "easy", actual: 0, target: 10 });
    expect(rows.some((r) => r.kind === "hybrid")).toBe(false);
  });

  it("Übungen wie gemacht: Tausch, Last aus Ergebnis oder Plan, ohne Warm-up", () => {
    const p = performedExercises(input);
    expect(p.some((x) => x.name === "Hampelmann")).toBe(false);
    const swapped = p.find((x) => x.swappedFrom);
    expect(swapped).toMatchObject({ name: "Kniebeuge", exerciseId: "bodyweight-squat", swappedFrom: "Goblet Squat", reps: [15, 15, 15] });
    expect(swapped!.kg).toBeUndefined();
    const rows = p.filter((x) => x.exerciseId === "row");
    expect(rows.map((r) => r.kg)).toEqual([14, 12]); // logged, then planned
    expect(swapUsage(p)).toEqual([{ planned: "Goblet Squat", times: 1, used: ["Kniebeuge"] }]);
  });

  it("Gewichtsverlauf und geschätztes 1RM (nur bis 12 Wdh.)", () => {
    expect(estimated1rm(100, 5)).toBe(116.7);
    expect(estimated1rm(20, 15)).toBeUndefined();
    // One rep is the max itself, not 3 % more.
    expect(estimated1rm(100, 1)).toBe(100);
    const prog = exerciseProgress(performedExercises(input));
    const row = prog.find((g) => g.key === "row")!;
    expect(row.points.map((x) => x.kg)).toEqual([14, 12]);
    expect(row.maxKg).toBe(14);
    expect(row.bestE1rm).toBe(18.7);
    expect(prog.find((g) => g.key === "swing")!.points).toHaveLength(3);
  });

  it("Verlauf ohne Gewicht über die besten Wiederholungen", () => {
    const squat = exerciseProgress(performedExercises(input)).find((g) => g.key === "bodyweight-squat")!;
    expect(squat).toMatchObject({ unit: "reps", maxReps: 15 });
    expect(squat.points).toEqual([{ finished: "2026-12-14T18:00:00", bestReps: 15 }]);
    // Nothing logged and no load: no history.
    expect(exerciseProgress(performedExercises(input)).some((g) => g.key === "burpee")).toBe(false);
  });

  it("neue Bestleistung nur gegen Früheres, nie beim ersten Mal", () => {
    const p = (resultId: string, day: number, reps: number[] | undefined, kg?: number, exerciseId = "x") => ({
      finished: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`, resultId, exerciseId, name: "X", block: "strength" as const, ...(reps ? { reps } : {}), ...(kg !== undefined ? { kg } : {}),
    });
    const first = p("a", 1, [8, 8], 20);
    expect(newBests([first], new Set(["a"]))).toEqual([]);
    expect(newBests([first, p("b", 2, [6], 24)], new Set(["b"]))).toEqual([{ resultId: "b", name: "X", kg: 24, reps: 6, before: { kg: 20, reps: 8 } }]);
    expect(newBests([first, p("b", 2, [8], 20)], new Set(["b"]))).toEqual([]); // equal
    expect(newBests([first, p("b", 2, undefined, 40)], new Set(["b"]))).toEqual([]); // no reps logged
    expect(newBests([first, p("b", 2, [20], 16)], new Set(["b"]))).toEqual([]); // not comparable
    // Without a load the reps count.
    expect(newBests([p("a", 1, [10], undefined, "push-up"), p("b", 2, [12], undefined, "push-up")], new Set(["b"]))).toMatchObject([{ reps: 12, before: { reps: 10 } }]);
    // A late file: later trainings do not matter, and only the imported results are reported.
    expect(newBests([first, p("b", 2, [10], 20), p("c", 3, [12], 20)], new Set(["b"]))).toHaveLength(1);
  });

  it("Rekorde je Workout: meiste AMRAP-Runden, schnellste Zeit", () => {
    const rec = workoutRecords([...entries, entry("w1", "2026-12-16T08:00:00", { score: { timeSec: 600 } }), entry("w1", "2026-12-16T09:00:00", { score: { timeSec: 540 } })]);
    const amrap = rec.find((r) => r.name === "AMRAP 20")!;
    expect(amrap.times).toBe(3);
    expect(amrap.best?.text).toBe("9 Runden");
    expect(rec.find((r) => r.name.startsWith("Kraft"))!.best?.text).toBe("9:00");
  });

  it("Volumen je Muskel: Sätze, Nebenmuskeln halb", () => {
    const vol = muscleVolume(performedExercises(input), catalog, 28, NOW);
    expect(vol.find((v) => v.muscle === "Quadriceps")!.sets).toBe(6);
    expect(vol.find((v) => v.muscle === "Back")!.sets).toBe(6);
    expect(vol.find((v) => v.muscle === "Biceps")!.sets).toBe(3);
    expect(vol.find((v) => v.muscle === "Glutes")!.sets).toBe(3.5);
  });
});
