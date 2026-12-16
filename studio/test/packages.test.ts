import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exerciseCatalogSchema } from "@fitcore/shared/exercise";
import { generatePackage, toDetails, toPackage } from "@fitcore/shared/generator";
import { defaultLocations } from "@fitcore/shared/profile";
import { defaultSettings } from "@fitcore/shared/settings";
import type { HistoryEntry } from "@fitcore/shared";
import { loadDetails, loadFacts, loadGeneratorHistory, saveGenerated } from "../src/packages.ts";
import { loadSettings, saveSettings } from "../src/settings.ts";
import { blockTitle, localDate, withBest } from "../src/PackageView.tsx";
import { MemoryFolder } from "./memoryFolder.ts";
import { makeResult } from "./fixtures.ts";

const catalog = exerciseCatalogSchema.parse(JSON.parse(readFileSync(new URL("../../data/uebungen/uebungen.json", import.meta.url), "utf8"))).exercises;
const PKG_ID = "0b6c1f3e-2d4a-4b8e-9f1a-7c3d5e6f7a8b";

function generated() {
  const gen = generatePackage({
    catalog,
    location: defaultLocations().locations[1]!,
    prefs: {},
    window: [30, 45],
    size: 8,
    settings: defaultSettings().generator,
    history: [],
    now: new Date("2026-12-16T18:00:00Z"),
    seed: "studio",
  });
  const pkg = toPackage(gen, { id: PKG_ID, created: "2026-12-16", locationName: "Arbeit", workoutId: (i) => `w${i + 1}` });
  return { gen, pkg, details: toDetails(gen, pkg) };
}

describe("Einstellungen im Datenordner", () => {
  it("fehlt, wird gespeichert und wieder gelesen; kaputte Datei wird gemeldet", async () => {
    const folder = new MemoryFolder();
    expect(await loadSettings(folder)).toEqual({ state: "missing" });
    await saveSettings(folder, defaultSettings());
    expect(await loadSettings(folder)).toEqual({ state: "ok", data: defaultSettings() });
    folder.files.set("einstellungen.json", JSON.stringify({ ...defaultSettings(), generator: { packageSize: 99 } }));
    expect((await loadSettings(folder)).state).toBe("invalid");
  });
});

describe("Generierte Pakete", () => {
  it("speichert Paket und Details getrennt; Details landen nicht im Paket", async () => {
    const folder = new MemoryFolder();
    const { pkg, details } = generated();
    await saveGenerated(folder, pkg, details);
    const stored = JSON.parse(folder.folders.get("pakete")!.files.get(`${PKG_ID}.json`)!);
    expect(stored).toEqual(pkg);
    expect(JSON.stringify(stored)).not.toMatch(/reasons|Begründung|Standard-Mix/);
    const map = await loadDetails(folder, [PKG_ID, "kein-paket"]);
    expect(map.get(PKG_ID)).toEqual(details);
    await expect(saveGenerated(folder, pkg, details)).rejects.toThrow(/schon/);
  });

  it("liest die Historie mit Mustern aus den Details", async () => {
    const folder = new MemoryFolder();
    const { gen, pkg, details } = generated();
    await saveGenerated(folder, pkg, details);
    const entry: HistoryEntry = {
      v: 1,
      importedAt: "2026-12-16T10:00:00Z",
      sourceFile: "x.json",
      workout: { name: pkg.w[0]!.name, kind: pkg.w[0]!.kind, loc: "Arbeit" },
      result: makeResult({ packageId: PKG_ID, workoutId: "w1", started: "2026-12-15T12:00:00+01:00", finished: "2026-12-15T12:40:00+01:00" }),
    };
    const old = { ...entry, result: { ...entry.result, finished: "2026-10-01T12:00:00+01:00" } };
    const facts = await loadFacts(folder, [entry, old], catalog, 14, new Date("2026-12-16T18:00:00Z"));
    expect(facts).toHaveLength(1);
    expect(facts[0]!.patterns).toEqual(gen.workouts[0]!.patterns);
  });

  it("kaputte Details-Datei wird übersprungen", async () => {
    const folder = new MemoryFolder();
    const { pkg, details } = generated();
    await saveGenerated(folder, pkg, details);
    folder.folders.get("pakete")!.folders.get("details")!.files.set(`${PKG_ID}.json`, "{kaputt");
    expect((await loadDetails(folder, [PKG_ID])).size).toBe(0);
  });
});

describe("Anzeige", () => {
  it("Blocktitel und Datum", () => {
    expect(blockTitle({ t: "metcon", fmt: "fortime", cap: 28, rounds: 8, x: [{ n: "a" }] })).toBe("For Time · 8 Runden, max. 28′");
    expect(blockTitle({ t: "strength", fmt: "sets", rounds: 5, x: [{ n: "a" }] })).toBe("Kraft · 5 Sätze im Wechsel");
    expect(localDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("Bestwert im Paket", () => {
  it("übernimmt den Bestwert eines schon gemachten Workouts mit gleichem Namen", () => {
    const { pkg } = generated();
    const name = pkg.w[0]!.name;
    const entry: HistoryEntry = {
      v: 1,
      importedAt: "2026-12-10T10:00:00Z",
      sourceFile: "x.json",
      workout: { name, kind: pkg.w[0]!.kind, loc: "Arbeit" },
      result: makeResult({ score: { rounds: 7, reps: 4 } }),
    };
    const out = withBest(pkg, [entry]);
    expect(out.w[0]!.best).toBe("7 Runden + 4");
    expect(out.w[1]!.best).toBeUndefined();
  });
});

describe("Progression aus der Historie", () => {
  it("liefert die letzte Leistung je Übung aus Paket, Details und Ergebnis", async () => {
    const folder = new MemoryFolder();
    const { gen, pkg, details } = generated();
    await saveGenerated(folder, pkg, details);
    const wi = pkg.w.findIndex((w) => w.kind === "strength");
    const bi = pkg.w[wi]!.b.findIndex((b) => b.t === "strength");
    const ref = gen.workouts[wi]!.refs.find((r) => r.block === bi && r.item === 0)!;
    const entry: HistoryEntry = {
      v: 1,
      importedAt: "2026-12-15T12:00:00Z",
      sourceFile: "x.json",
      workout: { name: pkg.w[wi]!.name, kind: "strength", loc: "Arbeit" },
      result: makeResult({ packageId: PKG_ID, workoutId: `w${wi + 1}`, finished: "2026-12-15T12:40:00+01:00", items: [{ block: bi, item: 0, kg: 12, reps: [8, 8, 8] }] }),
    };
    const h = await loadGeneratorHistory(folder, [entry], catalog, 28, new Date("2026-12-16T18:00:00Z"));
    expect(h.facts).toHaveLength(1);
    expect(h.progression.get(ref.id)).toMatchObject({ kg: 12, reps: [8, 8, 8] });
  });
});
