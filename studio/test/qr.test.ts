import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildLink, shortWorkoutId } from "@fitcore/shared";
import { exerciseCatalogSchema } from "@fitcore/shared/exercise";
import { generatePackage, toPackage } from "@fitcore/shared/generator";
import { defaultLocations } from "@fitcore/shared/profile";
import { defaultSettings } from "@fitcore/shared/settings";
import { MAX_QR_VERSION, planQr } from "../src/qr.ts";

describe("QR-Code für den Paket-Link", () => {
  it("kurzer Link passt", () => {
    const plan = planQr(`https://seb-nsu.github.io/Fitness_App/#p=${"A".repeat(300)}`);
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.modules.length).toBe(plan.size * plan.size);
  });
  it("langer Link: nur Link, mit Begründung", () => {
    const plan = planQr(`https://seb-nsu.github.io/Fitness_App/#p=${"Ab1-_".repeat(500)}`);
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.version).toBeGreaterThan(MAX_QR_VERSION);
      expect(plan.reason).toMatch(/Link/);
    }
    expect(planQr("x".repeat(5000)).ok).toBe(false);
  });
});

describe("Generiertes Paket mit acht Workouts als QR-Code", () => {
  const catalog = exerciseCatalogSchema.parse(JSON.parse(readFileSync(new URL("../../data/uebungen/uebungen.json", import.meta.url), "utf8"))).exercises;
  const settings = defaultSettings();
  it(`passt an jedem Ort in Version ${MAX_QR_VERSION}, auch mit Bestwert in jedem Workout`, async () => {
    const versions: number[] = [];
    for (const location of defaultLocations().locations) {
      for (const e of location.equipment) if (e.weightsKg) e.weightsKg = [6, 8, 12.5, 16];
      for (const window of settings.generator.windows)
        for (let i = 0; i < 5; i++) {
          const gen = generatePackage({ catalog, location, prefs: {}, window, size: 8, settings: settings.generator, history: [], now: new Date("2026-12-29T12:00:00Z"), seed: `qr${i}` });
          const pkg = toPackage(gen, { id: crypto.randomUUID(), created: "2026-12-29", locationName: location.name, workoutId: shortWorkoutId });
          for (const [wi, w] of pkg.w.entries()) w.best = `${6 + wi} Runden + ${12 + wi} Wdh`;
          const plan = planQr(await buildLink(settings.playerUrl, pkg));
          expect(plan).toMatchObject({ ok: true });
          if (plan.ok) versions.push(plan.version);
        }
    }
    console.info(`[Messung] QR-Version bei 8 Workouts: ${Math.min(...versions)}–${Math.max(...versions)} (${versions.length} Pakete)`);
  });
});
