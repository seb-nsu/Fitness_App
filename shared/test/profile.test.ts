import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exerciseCatalogSchema, type Exercise } from "../src/exercise.ts";
import {
  availableExercises,
  checkExercise,
  defaultLocations,
  locationsFileSchema,
  parseWeights,
  preferencesFileSchema,
  weightsFor,
  type Location,
} from "../src/profile.ts";

const catalog = exerciseCatalogSchema.parse(
  JSON.parse(readFileSync(new URL("../../data/uebungen/uebungen.json", import.meta.url), "utf8")),
);
const byId = (id: string): Exercise => {
  const e = catalog.exercises.find((x) => x.id === id);
  if (!e) throw new Error(id);
  return e;
};
const loc = (over: Partial<Location> = {}): Location => ({ id: "test", name: "Test", equipment: [], options: {}, ...over });

describe("Orte-Datei", () => {
  it("Vorlage aus dem Konzept ist gültig", () => {
    expect(locationsFileSchema.safeParse(defaultLocations()).success).toBe(true);
  });

  it("lehnt doppelte Orte, doppeltes Equipment und Körpergewicht als Gerät ab", () => {
    const d = defaultLocations();
    expect(locationsFileSchema.safeParse({ ...d, locations: [d.locations[0], d.locations[0]] }).success).toBe(false);
    const twice = { ...d.locations[0]!, equipment: [{ key: "band" }, { key: "band" }] };
    expect(locationsFileSchema.safeParse({ v: 1, locations: [twice] }).success).toBe(false);
    const bw = { ...d.locations[0]!, equipment: [{ key: "bodyweight" }] };
    expect(locationsFileSchema.safeParse({ v: 1, locations: [bw] }).success).toBe(false);
  });

  it("Vorlieben-Datei prüft IDs", () => {
    expect(preferencesFileSchema.safeParse({ v: 1, exercises: { "push-up": { preference: "favorite" } } }).success).toBe(true);
    expect(preferencesFileSchema.safeParse({ v: 1, exercises: { "<script>": { mastered: true } } }).success).toBe(false);
  });
});

describe("Welche Übung an welchem Ort geht", () => {
  it("Körpergewicht geht überall", () => {
    expect(checkExercise(byId("push-up"), loc()).ok).toBe(true);
  });

  it("fehlendes Gerät schließt aus", () => {
    const a = checkExercise(byId("kettlebell-swing"), loc());
    expect(a.ok).toBe(false);
    expect(a.reasons).toEqual([{ kind: "equipment", missing: ["kettlebell"] }]);
    expect(checkExercise(byId("kettlebell-swing"), loc({ equipment: [{ key: "kettlebell", weightsKg: [8] }] })).ok).toBe(true);
  });

  it("Übungen mit zwei Geräten brauchen ein Paar", () => {
    const double = catalog.exercises.find((e) => e.implements === 2 && e.equipment.includes("kettlebell"))!;
    expect(checkExercise(double, loc({ equipment: [{ key: "kettlebell", pairs: false }] })).reasons).toContainEqual({
      kind: "pair",
      key: "kettlebell",
    });
    expect(checkExercise(double, loc({ equipment: [{ key: "kettlebell", pairs: true }] })).ok).toBe(true);
  });

  it("Ortsoptionen: leise, kein Springen, kein Boden, wenig Platz", () => {
    expect(checkExercise(byId("tuck-jump"), loc({ options: { quiet: true } })).ok).toBe(false);
    expect(checkExercise(byId("tuck-jump"), loc({ options: { noJumping: true } })).ok).toBe(false);
    expect(checkExercise(byId("push-up"), loc({ options: { noFloor: true } })).ok).toBe(false);
    expect(checkExercise(byId("bear-crawl"), loc({ options: { smallSpace: true } })).ok).toBe(false);
    expect(checkExercise(byId("own-burpee-no-jump"), loc({ options: { quiet: true, noJumping: true } })).ok).toBe(true);
  });

  it("Vorlieben gewichten, „ausgeschlossen“ schließt aus", () => {
    const pu = byId("push-up");
    expect(checkExercise(pu, loc(), { preference: "favorite" }).weight).toBe(2);
    expect(checkExercise(pu, loc(), { preference: "dislike" }).weight).toBeLessThan(1);
    expect(checkExercise(pu, loc(), { preference: "excluded" }).ok).toBe(false);
    const tread = byId("treadmill-run");
    const work = loc({ equipment: [{ key: "treadmill", preference: "dislike" }] });
    expect(checkExercise(tread, work).weight).toBeLessThan(1);
  });

  it("die Vorlage deckt zuhause alle Grundmuster ab", () => {
    const home = defaultLocations().locations.find((l) => l.id === "zuhause")!;
    const list = availableExercises(catalog.exercises, home).map((x) => x.exercise);
    for (const p of ["Squat", "Hinge", "Push", "Pull", "Lunge", "Core", "Carry"] as const)
      expect(list.filter((e) => e.patterns.includes(p)).length, p).toBeGreaterThanOrEqual(3);
    expect(list.some((e) => e.equipment.includes("barbell"))).toBe(false);
  });

  it("liefert die vorhandenen Gewichte zur Übung", () => {
    const home = loc({ equipment: [{ key: "kettlebell", weightsKg: [16, 8] }] });
    expect(weightsFor(byId("kettlebell-swing"), home)).toEqual([8, 16]);
    expect(weightsFor(byId("push-up"), home)).toEqual([]);
  });
});

describe("Gewichte eingeben", () => {
  it("versteht Leerzeichen, Semikolon, Komma mit Leerzeichen und Dezimalkomma", () => {
    expect(parseWeights("4 6 8")).toEqual({ ok: true, weights: [4, 6, 8] });
    expect(parseWeights("8; 4;6")).toEqual({ ok: true, weights: [4, 6, 8] });
    expect(parseWeights("4, 6, 12,5")).toEqual({ ok: true, weights: [4, 6, 12.5] });
    expect(parseWeights("8kg 8 16")).toEqual({ ok: true, weights: [8, 16] });
    expect(parseWeights("")).toEqual({ ok: true, weights: [] });
  });

  it("meldet Unsinn", () => {
    expect(parseWeights("8 zwölf")).toEqual({ ok: false, bad: "zwölf" });
    expect(parseWeights("0")).toEqual({ ok: false, bad: "0" });
    expect(parseWeights("9999")).toEqual({ ok: false, bad: "9999" });
  });
});
