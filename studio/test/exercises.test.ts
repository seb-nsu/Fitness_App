import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMPTY_FILTER, filterExercises, fold, parseCatalog } from "../src/exercises.ts";

const text = readFileSync(new URL("../../data/uebungen/uebungen.json", import.meta.url), "utf8");

describe("Übungskatalog im Studio", () => {
  const load = parseCatalog(text);
  if (!load.ok) throw new Error(load.error);
  const list = load.catalog.exercises;

  it("lädt den Katalog aus dem Repo", () => {
    expect(list.length).toBeGreaterThan(150);
  });

  it("lehnt kaputte oder zu große Dateien ab", () => {
    expect(parseCatalog("{").ok).toBe(false);
    expect(parseCatalog(JSON.stringify({ v: 2 })).ok).toBe(false);
    expect(parseCatalog(" ".repeat(5 * 1024 * 1024)).ok).toBe(false);
  });

  it("sucht deutsch, englisch und mit Umlauten", () => {
    expect(fold("Kurzhantel-Schulterdrücken")).toBe("kurzhantel-schulterdruecken");
    const hits = (query: string) => filterExercises(list, { ...EMPTY_FILTER, query }).map((e) => e.id);
    expect(hits("liegestütz")).toContain("push-up");
    expect(hits("liegestuetz")).toContain("push-up");
    expect(hits("push up")).toContain("push-up");
    expect(hits("kettlebell swing")).toContain("kettlebell-swing");
  });

  it("filtert nach Muster, Equipment, Boden und Springen", () => {
    const pull = filterExercises(list, { ...EMPTY_FILTER, pattern: "Pull", equipment: "band" });
    expect(pull.length).toBeGreaterThan(0);
    expect(pull.every((e) => e.patterns.includes("Pull") && e.equipment.includes("band"))).toBe(true);
    const office = filterExercises(list, { ...EMPTY_FILTER, noFloor: true, noJumping: true });
    expect(office.some((e) => e.floor || e.impact)).toBe(false);
    expect(office.length).toBeGreaterThan(50);
  });
});

describe("Filter nach Muskel", () => {
  it("findet Haupt- und Nebenmuskeln, Hauptmuskeln zuerst", () => {
    const load = parseCatalog(text);
    if (!load.ok) throw new Error(load.error);
    const hits = filterExercises(load.catalog.exercises, { ...EMPTY_FILTER, muscle: "Calves" });
    const main = hits.map((e) => e.primaryMuscles.includes("Calves"));
    expect(main).toContain(true);
    expect(main).toContain(false);
    expect(main.lastIndexOf(true)).toBeLessThan(main.indexOf(false));
    expect(hits.every((e) => [...e.primaryMuscles, ...e.secondaryMuscles].includes("Calves"))).toBe(true);
  });
});

describe("Filter nach Ort und Vorliebe", () => {
  const load = parseCatalog(text);
  if (!load.ok) throw new Error(load.error);
  const list = load.catalog.exercises;
  const locations = [{ id: "zuhause", name: "Zuhause", equipment: [{ key: "kettlebell" as const, weightsKg: [8] }], options: { noJumping: true } }];

  it("zeigt nur, was am Ort geht", () => {
    const hits = filterExercises(list, { ...EMPTY_FILTER, location: "zuhause" }, { locations });
    expect(hits.map((e) => e.id)).toContain("kettlebell-swing");
    expect(hits.some((e) => e.equipment.includes("dumbbell") || e.impact)).toBe(false);
  });

  it("filtert Vorlieben und „beherrscht“", () => {
    const prefs = { "push-up": { preference: "favorite" as const }, burpee: { mastered: true } };
    expect(filterExercises(list, { ...EMPTY_FILTER, preference: "favorite" }, { prefs }).map((e) => e.id)).toEqual(["push-up"]);
    expect(filterExercises(list, { ...EMPTY_FILTER, preference: "mastered" }, { prefs }).map((e) => e.id)).toEqual(["burpee"]);
  });
});
