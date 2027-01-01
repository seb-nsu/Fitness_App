import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { drawingOf, drawnIds } from "../src/drawings.ts";
import { EMPTY_FILTER, filterExercises, parseCatalog } from "../src/exercises.ts";

const root = resolve(import.meta.dirname, "../..");
const dir = resolve(root, "data/zeichnungen");
const load = parseCatalog(readFileSync(resolve(root, "data/uebungen/uebungen.json"), "utf8"));
if (!load.ok) throw new Error(load.error);
const list = load.catalog.exercises;

describe("Strichzeichnungen", () => {
  it("jede gehört zu einer Übung und hat Bewegung und Standbild", () => {
    const ids = new Set(list.map((e) => e.id));
    expect(drawnIds().length).toBeGreaterThanOrEqual(718);
    expect(drawnIds().filter((id) => !ids.has(id))).toEqual([]);
    expect(readdirSync(dir).filter((f) => f.endsWith(".svg"))).toHaveLength(2 * drawnIds().length);
    expect(drawingOf("gibt-es-nicht")).toBeUndefined();
  });

  it("die Dateien enthalten weder Skript noch fremde Adressen, das Standbild steht still", () => {
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".svg"))) {
      const svg = readFileSync(resolve(dir, f), "utf8");
      expect(svg, f).not.toMatch(/<script|\bon\w+=|href=|url\(|NaN|undefined/);
      expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', ""), f).not.toContain("http");
      expect(svg.includes("<animate"), f).toBe(!f.endsWith(".standbild.svg"));
    }
  });

  it("die Dateien passen zum Werkzeug, Gliedmaßen und Boden stimmen", () => {
    expect(execFileSync(process.execPath, [resolve(root, "tools/strichzeichnungen.ts"), "--check"], { encoding: "utf8" })).toContain("aktuell");
  });

  it("gleich aussehende Zeichnungen haben je einen eigenen Hinweis", () => {
    const groups = new Map<string, string[]>();
    for (const id of drawnIds()) {
      const picture = readFileSync(resolve(dir, `${id}.svg`), "utf8").replace(/<title>.*?<\/title>/s, "").replace(/ aria-label="[^"]*"/, "");
      groups.set(picture, [...(groups.get(picture) ?? []), id]);
    }
    const shared = [...groups.values()].filter((ids) => ids.length > 1);
    expect(shared.length).toBeGreaterThan(0);
    for (const ids of shared) {
      const hints = ids.map((id) => drawingOf(id)?.hint);
      expect(hints.every(Boolean), ids.join(", ")).toBe(true);
      expect(new Set(hints).size, ids.join(", ")).toBe(ids.length);
    }
    expect(Object.keys(JSON.parse(readFileSync(resolve(dir, "hinweise.json"), "utf8"))).sort()).toEqual(shared.flat().sort());
  });

  it("Filter „mit Zeichnung“", () => {
    expect(filterExercises(list, { ...EMPTY_FILTER, onlyDrawn: true }).map((e) => e.id).sort()).toEqual(drawnIds().sort());
  });
});
