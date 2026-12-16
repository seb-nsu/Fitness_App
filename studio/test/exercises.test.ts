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
