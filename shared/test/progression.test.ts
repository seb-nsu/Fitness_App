import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exerciseCatalogSchema } from "../src/exercise.ts";
import { generatePackage } from "../src/generator.ts";
import { lastPerformances, nextStep } from "../src/progression.ts";
import { defaultLocations } from "../src/profile.ts";
import { defaultSettings } from "../src/settings.ts";

const W = [8, 12, 16, 20, 24];
const last = (kg: number | undefined, reps: number[], plannedReps = 8) => ({ exerciseId: "x", finished: "2026-12-10T10:00:00Z", ...(kg !== undefined ? { kg } : {}), reps, plannedReps });

describe("Doppelprogression", () => {
  it("alle Sätze am oberen Ende → nächstes vorhandenes Gewicht, unteres Ende", () => {
    expect(nextStep(last(16, [8, 8, 8]), W, 8)).toMatchObject({ kg: 20, reps: 5 });
  });
  it("noch nicht alle Sätze → gleiches Gewicht, gleiches Ziel", () => {
    expect(nextStep(last(16, [8, 7, 6]), W, 8)).toMatchObject({ kg: 16, reps: 8 });
  });
  it("deutlich unter dem Ziel → leichter", () => {
    expect(nextStep(last(16, [8, 4, 3], 10), W, 10)).toMatchObject({ kg: 12, reps: 10 });
  });
  it("schwerstes Gewicht erreicht → mehr Wiederholungen", () => {
    expect(nextStep(last(24, [8, 8, 8]), W, 8)).toMatchObject({ kg: 24, reps: 10 });
    expect(nextStep(last(24, [20, 20], 20), W, 20).reps).toBe(20);
  });
  it("Gewicht von einem anderen Ort wird auf das nächste vorhandene gerundet", () => {
    expect(nextStep(last(15, [6, 6, 5]), W, 8).kg).toBe(16);
  });
  it("ohne Last: über Wiederholungen; ohne Protokoll: letztes Gewicht", () => {
    expect(nextStep(last(undefined, [12, 12, 12], 12), [], 12)).toMatchObject({ reps: 14 });
    expect(nextStep(last(16, []), W, 10)).toMatchObject({ kg: 16, reps: 10 });
  });
  it("nie unter 5 Wiederholungen (kein Maximaltest)", () => {
    expect(nextStep(last(8, [5, 5, 5], 5), W, 5).reps).toBeGreaterThanOrEqual(5);
  });

  it("nimmt je Übung die letzte Leistung", () => {
    const map = lastPerformances([
      { finished: "2026-12-01T10:00:00Z", resultId: "a", exerciseId: "x", name: "X", kg: 12, reps: [8, 8], block: "strength" },
      { finished: "2026-12-08T10:00:00Z", resultId: "b", exerciseId: "x", name: "X", kg: 16, reps: [8, 6], block: "strength" },
      { finished: "2026-12-09T10:00:00Z", resultId: "c", name: "ohne ID", kg: 20, block: "metcon" },
    ]);
    expect([...map.keys()]).toEqual(["x"]);
    expect(map.get("x")).toMatchObject({ kg: 16, reps: [8, 6] });
  });
});

describe("Progression im Generator", () => {
  const catalog = exerciseCatalogSchema.parse(JSON.parse(readFileSync(new URL("../../data/uebungen/uebungen.json", import.meta.url), "utf8"))).exercises;
  const loc = structuredClone(defaultLocations().locations[1]!);
  loc.equipment[0]!.weightsKg = [5, 10, 15, 20, 25];
  loc.equipment[1]!.weightsKg = [12, 16];
  const base = { catalog, location: loc, prefs: {}, window: [30, 45] as [number, number], size: 8, settings: defaultSettings().generator, history: [], now: new Date("2026-12-16T18:00:00Z"), seed: "prog" };

  it("übernimmt die nächste Stufe für Kraftübungen und begründet sie", () => {
    const first = generatePackage(base);
    const strength = first.workouts.find((w) => w.workout.kind === "strength")!;
    const ref = strength.refs.find((r) => strength.workout.b[r.block]!.t === "strength" && strength.workout.b[r.block]!.x[r.item]!.kg !== undefined)!;
    const planned = strength.workout.b[ref.block]!.x[ref.item]!;
    const progression = new Map([[ref.id, { exerciseId: ref.id, finished: "2026-12-14T10:00:00Z", kg: 15, reps: [planned.r!, planned.r!, planned.r!], plannedReps: planned.r! }]]);
    const again = generatePackage({ ...base, progression });
    const w = again.workouts.find((x) => x.refs.some((r) => r.id === ref.id && x.workout.b[r.block]!.t === "strength"))!;
    const r2 = w.refs.find((r) => r.id === ref.id && w.workout.b[r.block]!.t === "strength")!;
    expect(w.workout.b[r2.block]!.x[r2.item]!.kg).toBe(20);
    expect(w.reasons.join(" ")).toMatch(/Progression/);
    // Switched off in the settings: no effect.
    const off = generatePackage({ ...base, progression, settings: { ...base.settings, progression: false } });
    expect(JSON.stringify(off.workouts)).toBe(JSON.stringify(first.workouts));
  });
});
