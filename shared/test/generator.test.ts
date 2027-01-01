import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exerciseCatalogSchema } from "../src/exercise.ts";
import { checkExercise, defaultLocations, type Location, type PreferencesFile } from "../src/profile.ts";
import { packageSchema } from "../src/schema.ts";
import { defaultSettings, scaleMix, settingsFileSchema, type GeneratorSettings } from "../src/settings.ts";
import {
  analyzeHistory,
  complaintPatterns,
  generatePackage,
  historyFacts,
  isJump,
  isLoadedHinge,
  isOverhead,
  planKinds,
  regenerateWorkout,
  safetyCounters,
  seededRng,
  startKg,
  timePlan,
  toDetails,
  toPackage,
  type GeneratedPackage,
  type GeneratorInput,
  type HistoryFact,
} from "../src/generator.ts";

const catalog = exerciseCatalogSchema.parse(
  JSON.parse(readFileSync(new URL("../../data/uebungen/uebungen.json", import.meta.url), "utf8")),
).exercises;
const byId = new Map(catalog.map((e) => [e.id, e]));
const NOW = new Date("2026-12-16T18:00:00Z");

function location(id: string): Location {
  const loc = structuredClone(defaultLocations().locations.find((l) => l.id === id)!);
  // Weights as they might be entered, so loads can be checked.
  for (const e of loc.equipment) {
    if (e.key === "dumbbell") e.weightsKg = [5, 7.5, 10, 12.5, 15, 20];
    if (e.key === "kettlebell" && (e.weightsKg ?? []).length === 0) e.weightsKg = [12, 16];
  }
  return loc;
}

function input(over: Partial<GeneratorInput> = {}): GeneratorInput {
  return {
    catalog,
    location: location("zuhause"),
    prefs: {},
    window: [30, 45],
    size: 8,
    settings: defaultSettings().generator,
    history: [],
    now: NOW,
    seed: "test01",
    ...over,
  };
}

const mainRefs = (pkg: GeneratedPackage, i: number) => {
  const w = pkg.workouts[i]!;
  return w.refs.filter((r) => ["metcon", "strength"].includes(w.workout.b[r.block]!.t));
};

const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

describe("Einstellungen", () => {
  it("Vorgaben entsprechen dem Konzept (8 Workouts, 3/2/2/1, Ziel 40/35/15/10) und sind gültig", () => {
    const s = defaultSettings();
    expect(settingsFileSchema.safeParse(s).success).toBe(true);
    expect(s.generator.packageSize).toBe(8);
    expect(s.generator.mix).toEqual({ metcon: 3, strength: 2, bodyweight: 2, hybrid: 0, easy: 1 });
    expect(s.generator.targetMix).toMatchObject({ strength: 40, metcon: 35, bodyweight: 15, easy: 10 });
    expect(s.generator.windows).toEqual([
      [30, 45],
      [45, 60],
    ]);
  });

  it("lehnt unsinnige Werte ab", () => {
    const s = defaultSettings();
    const bad = (mut: (x: typeof s) => void) => {
      const c = structuredClone(s);
      mut(c);
      return settingsFileSchema.safeParse(c).success;
    };
    expect(bad((c) => (c.generator.packageSize = 13))).toBe(false);
    expect(bad((c) => (c.generator.mix = { metcon: 0, strength: 0, bodyweight: 0, hybrid: 0, easy: 0 }))).toBe(false);
    expect(bad((c) => (c.generator.windows = [[50, 40]]))).toBe(false);
    expect(bad((c) => (c.generator.formats = []))).toBe(false);
    expect(bad((c) => (c.playerUrl = "http://example.org/"))).toBe(false);
  });

  it("verteilt den Mix auf die Paketgröße", () => {
    const mix = defaultSettings().generator.mix;
    expect(scaleMix(mix, 8)).toEqual({ metcon: 3, strength: 2, bodyweight: 2, hybrid: 0, easy: 1 });
    for (const size of [6, 7, 9, 10, 11, 12]) {
      const m = scaleMix(mix, size);
      expect(Object.values(m).reduce((a, b) => a + b, 0)).toBe(size);
      expect(m.hybrid).toBe(0);
    }
    expect(scaleMix({ metcon: 1, strength: 1, bodyweight: 0, hybrid: 0, easy: 0 }, 6)).toMatchObject({ metcon: 3, strength: 3 });
  });
});

describe("Paket", () => {
  it("ist mit gleichem Seed gleich und mit anderem Seed anders", () => {
    const a = generatePackage(input());
    const b = generatePackage(input());
    const c = generatePackage(input({ seed: "anders" }));
    expect(JSON.stringify(a.workouts)).toBe(JSON.stringify(b.workouts));
    expect(JSON.stringify(a.workouts)).not.toBe(JSON.stringify(c.workouts));
  });

  it("folgt dem Standard-Mix und ergibt ein gültiges Paket", () => {
    const gen = generatePackage(input());
    const kinds = gen.workouts.map((w) => w.workout.kind);
    expect(kinds).toEqual(["metcon", "metcon", "metcon", "strength", "strength", "bodyweight", "bodyweight", "easy"]);
    const pkg = toPackage(gen, {
      id: "6f1f0a9e-3a64-4f0a-9d7b-1d7a2a0c9b11",
      created: "2026-12-16",
      locationName: "Zuhause",
      workoutId: (i) => `w${i + 1}`,
    });
    expect(packageSchema.safeParse(pkg).success).toBe(true);
    expect(new Set(pkg.w.map((w) => w.name)).size).toBe(pkg.w.length);
    // Formats vary within the package.
    expect(new Set(gen.workouts.filter((w) => w.workout.kind === "metcon").map((w) => w.format)).size).toBe(3);
  });

  it.each([
    ["zuhause", [30, 45]],
    ["zuhause", [45, 60]],
    ["arbeit", [30, 45]],
    ["arbeit", [45, 60]],
    ["outdoor", [30, 45]],
  ] as const)("%s %j: Dauer im Zeitfenster, Übungen am Ort möglich, nur vorhandene Gewichte", (locId, win) => {
    for (const seed of ["s1", "s2", "s3"]) {
      const loc = location(locId);
      const gen = generatePackage(input({ location: loc, window: [win[0], win[1]], seed }));
      expect(gen.workouts.length).toBe(8);
      for (const w of gen.workouts) {
        expect(w.workout.min).toBeGreaterThanOrEqual(win[0]);
        expect(w.workout.min).toBeLessThanOrEqual(win[1]);
        for (const r of w.refs) {
          expect(checkExercise(byId.get(r.id)!, loc).ok).toBe(true);
          for (const a of r.alt) expect(checkExercise(byId.get(a)!, loc).ok).toBe(true);
        }
        for (const b of w.workout.b)
          for (const x of b.x) {
            const all = [x.kg, ...(x.alt ?? []).map((a) => a.kg)].filter((k) => k !== undefined);
            const available = loc.equipment.flatMap((e) => e.weightsKg ?? []);
            for (const kg of all) expect(available).toContain(kg);
          }
      }
    }
  });

  it("Studio ohne Equipment: nur Körpergewicht, Kraft fällt nicht weg", () => {
    const gen = generatePackage(input({ location: location("studio") }));
    expect(gen.workouts.length).toBe(8);
    for (const w of gen.workouts) for (const r of w.refs) expect(byId.get(r.id)!.equipment).toEqual(["bodyweight"]);
  });

  it("schlägt kein kg vor, solange die Gewichte am Ort fehlen, und sagt es", () => {
    const loc = structuredClone(defaultLocations().locations[0]!); // Kurzhanteln ohne Gewichte
    const gen = generatePackage(input({ location: loc }));
    expect(gen.warnings.join(" ")).toMatch(/Kurzhanteln/);
    for (const w of gen.workouts)
      w.refs.forEach((r) => {
        const item = w.workout.b[r.block]!.x[r.item]!;
        if (byId.get(r.id)!.equipment.includes("dumbbell")) expect(item.kg).toBeUndefined();
        if (byId.get(r.id)!.equipment.includes("kettlebell") && item.kg !== undefined) expect(item.kg).toBe(8);
      });
  });
});

describe("Startgewicht und Aufwärmen", () => {
  const gym = structuredClone(defaultLocations().locations.find((l) => l.id === "fitnessstudio") ?? defaultLocations().locations[0]!);
  const BARS = [20, 30, 40, 50, 60, 80, 100];
  const HANDS = [2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 30, 40];
  gym.equipment = [
    { key: "dumbbell", weightsKg: HANDS },
    { key: "kettlebell", weightsKg: [8, 12, 16, 24, 32] },
    { key: "barbell", weightsKg: BARS },
    { key: "bench" },
  ];
  const packages = ["g1", "g2", "g3", "g4"].map((seed) => generatePackage(input({ seed, location: gym, window: [45, 60] })));
  const all = packages.flatMap((p) => p.workouts);

  it("beginnt ohne Vorergebnis vorsichtig statt mit dem schwersten Gewicht", () => {
    const loaded = (pattern: string, equipment: string) =>
      catalog.find((e) => e.equipment.includes(equipment as never) && e.patterns.includes(pattern as never) && !isOverhead(e) && e.implements !== 2)!;
    expect(startKg(loaded("Squat", "barbell"), BARS)).toBe(40);
    expect(startKg(loaded("Push", "barbell"), BARS)).toBe(20);
    expect(startKg(loaded("Squat", "dumbbell"), HANDS)).toBe(16);
    expect(startKg(loaded("Isolation", "dumbbell"), HANDS)).toBe(8);
    // Only heavier ones there: the lightest of them. None known: no suggestion.
    expect(startKg(loaded("Isolation", "dumbbell"), [15, 20])).toBe(15);
    expect(startKg(loaded("Isolation", "dumbbell"), [])).toBeUndefined();
    for (const w of all)
      for (const r of w.refs) {
        const item = w.workout.b[r.block]!.x[r.item]!;
        if (item.kg !== undefined) expect(item.kg).toBeLessThanOrEqual(40);
        for (const a of item.alt ?? []) if (a.kg !== undefined) expect(a.kg).toBeLessThanOrEqual(40);
      }
  });

  it("legt vor die Kraftsätze einen leichteren Aufwärmsatz, der nicht als Kraftsatz zählt", () => {
    const strength = all.filter((w) => w.workout.kind === "strength");
    let seen = 0;
    for (const w of strength) {
      const at = w.workout.b.findIndex((b) => b.t === "strength");
      const light = w.workout.b[at - 1]!;
      if (light.rounds !== 1) continue;
      seen++;
      expect(light.t).toBe("warmup");
      for (const x of light.x) {
        const main = w.workout.b[at]!.x.find((y) => y.n === x.n)!;
        expect(x.kg!).toBeLessThanOrEqual(main.kg! * 0.65);
        expect(x.cue).toContain("Aufwärmsatz");
      }
    }
    expect(seen).toBeGreaterThan(strength.length / 2);
    for (const w of all.filter((x) => x.workout.kind !== "strength")) expect(w.workout.b.some((b) => b.t === "warmup" && b.rounds === 1)).toBe(false);
  });

  it("Warm-up und Cool-down passen meist zu den Muskeln des Hauptteils", () => {
    const share = (t: string) => {
      const hits = all.filter((w) => {
        const main = new Set(w.refs.filter((r) => ["metcon", "strength"].includes(w.workout.b[r.block]!.t)).flatMap((r) => byId.get(r.id)!.primaryMuscles));
        return w.refs.some((r) => w.workout.b[r.block]!.t === t && w.workout.b[r.block]!.rounds !== 1 && byId.get(r.id)!.primaryMuscles.some((m) => main.has(m)));
      });
      return hits.length / all.length;
    };
    expect(share("warmup")).toBeGreaterThan(0.8);
    expect(share("cooldown")).toBeGreaterThan(0.8);
    // Mostly real stretches, not mobility drills.
    const cool = all.flatMap((w) => w.refs.filter((r) => w.workout.b[r.block]!.t === "cooldown" && w.workout.kind !== "easy").map((r) => byId.get(r.id)!));
    expect(cool.filter((e) => e.patterns.includes("Stretch")).length / cool.length).toBeGreaterThan(0.6);
  });
});

describe("Sicherheitsregeln", () => {
  const settings = defaultSettings().generator;

  it("hält die Obergrenzen für Sprünge, Hinge unter Last und Überkopf je Workout ein", () => {
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      for (const locId of ["zuhause", "arbeit"]) {
        const gen = generatePackage(input({ seed, location: location(locId) }));
        gen.workouts.forEach((_, i) => {
          const c = safetyCounters(mainRefs(gen, i).map((r) => byId.get(r.id)!));
          expect(c.jumps).toBeLessThanOrEqual(settings.safety.maxJumpExercises);
          expect(c.loadedHinges).toBeLessThanOrEqual(settings.safety.maxLoadedHinges);
          expect(c.overhead).toBeLessThanOrEqual(settings.safety.maxOverhead);
        });
      }
    }
  });

  it("strengere Grenzen aus den Einstellungen gelten", () => {
    const strict: GeneratorSettings = structuredClone(settings);
    strict.safety.maxJumpExercises = 0;
    strict.safety.maxOverhead = 0;
    for (const seed of ["a", "b", "c"]) {
      const gen = generatePackage(input({ seed, settings: strict }));
      gen.workouts.forEach((_, i) => {
        const list = mainRefs(gen, i).map((r) => byId.get(r.id)!);
        expect(list.filter(isJump)).toEqual([]);
        expect(list.filter(isOverhead)).toEqual([]);
      });
    }
  });

  it("Alternativen bringen kein neues Risiko (Sprung, Überkopf, Hinge unter Last)", () => {
    for (const seed of ["a", "b", "c"]) {
      const gen = generatePackage(input({ seed, location: location("arbeit") }));
      for (const w of gen.workouts)
        for (const r of w.refs) {
          const ex = byId.get(r.id)!;
          expect(r.alt.length).toBeLessThanOrEqual(2);
          for (const a of r.alt.map((id) => byId.get(id)!)) {
            expect(a.id).not.toBe(ex.id);
            if (!isJump(ex)) expect(isJump(a)).toBe(false);
            if (!isOverhead(ex)) expect(isOverhead(a)).toBe(false);
            if (!isLoadedHinge(ex)) expect(isLoadedHinge(a)).toBe(false);
          }
        }
    }
  });

  it("anspruchsvolle Übungen nur, wenn als beherrscht markiert", () => {
    const advanced = catalog.filter((e) => e.difficulty === "advanced" && checkExercise(e, location("zuhause")).ok);
    expect(advanced.length).toBeGreaterThan(0);
    const used = (prefs: PreferencesFile["exercises"]) =>
      ["a", "b", "c", "d"].flatMap((seed) => generatePackage(input({ seed, prefs })).workouts.flatMap((w) => w.refs.flatMap((r) => [r.id, ...r.alt])));
    expect(used({}).filter((id) => byId.get(id)!.difficulty === "advanced")).toEqual([]);
    const mastered = Object.fromEntries(advanced.map((e) => [e.id, { mastered: true }]));
    expect(used(mastered).some((id) => byId.get(id)!.difficulty === "advanced")).toBe(true);
  });

  it("ausgeschlossene Übungen kommen nie vor", () => {
    const first = generatePackage(input());
    const ids = new Set(first.workouts.flatMap((w) => w.refs.map((r) => r.id)));
    const prefs = Object.fromEntries([...ids].map((id) => [id, { preference: "excluded" as const }]));
    const again = generatePackage(input({ prefs }));
    for (const w of again.workouts) for (const r of w.refs) {
      expect(ids.has(r.id)).toBe(false);
      for (const a of r.alt) expect(ids.has(a)).toBe(false);
    }
  });

  it("kein Maximaltest: Kraftsätze haben mindestens 5 Wiederholungen", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      const gen = generatePackage(input({ seed, location: location("arbeit") }));
      for (const w of gen.workouts)
        for (const b of w.workout.b) if (b.t === "strength") for (const x of b.x) if (x.r !== undefined) expect(x.r).toBeGreaterThanOrEqual(5);
    }
  });

  it("nach schwerem Beintag: Hüftscharnier höchstens mit der eingestellten Wdh.-Zahl, Begründung nennt es", () => {
    const history: HistoryFact[] = [{ finished: daysAgo(1), kind: "strength", load: 3, patterns: ["Squat", "Hinge"] }];
    for (const seed of ["a", "b", "c", "d"]) {
      const gen = generatePackage(input({ seed, history }));
      expect(gen.history.heavyLegsDaysAgo).toBe(1);
      for (const w of gen.workouts) {
        expect(w.reasons.join(" ")).toMatch(/Beintag/);
        for (const r of w.refs) {
          const b = w.workout.b[r.block]!;
          if (b.t === "warmup" || b.t === "cooldown") continue;
          const item = b.x[r.item]!;
          if (byId.get(r.id)!.patterns.includes("Hinge") && item.r !== undefined) expect(item.r).toBeLessThanOrEqual(10);
        }
      }
    }
    // Older than the recovery time: no effect.
    expect(analyzeHistory([{ finished: daysAgo(3), kind: "strength", patterns: ["Squat"] }], defaultSettings().generator, NOW).heavyLegsDaysAgo).toBeUndefined();
  });

  it("Beschwerden werten die betroffenen Muster ab und stehen nie im Paket", () => {
    expect(complaintPatterns("Knie links")).toEqual(["Squat", "Lunge", "Plyometric"]);
    expect(complaintPatterns("Schulter rechts")).toEqual(["Push", "Pull"]);
    expect(complaintPatterns("Zeh")).toEqual([]);
    const count = (history: HistoryFact[]) => {
      let n = 0;
      for (const seed of ["a", "b", "c", "d", "e", "f"]) {
        const gen = generatePackage(input({ seed, history }));
        for (let i = 0; i < gen.workouts.length; i++) n += mainRefs(gen, i).filter((r) => ["Squat", "Lunge"].includes(byId.get(r.id)!.patterns[0]!)).length;
      }
      return n;
    };
    const history: HistoryFact[] = [{ finished: daysAgo(2), kind: "metcon", patterns: ["Core"], complaint: "Knie links, geheimnis" }];
    expect(count(history)).toBeLessThan(count([]) * 0.6);
    const gen = generatePackage(input({ history }));
    expect(gen.workouts[0]!.reasons.join(" ")).toMatch(/Knie/);
    const pkg = toPackage(gen, { id: "6f1f0a9e-3a64-4f0a-9d7b-1d7a2a0c9b11", created: "2026-12-16", locationName: "Zuhause", workoutId: (i) => `w${i}` });
    expect(JSON.stringify(pkg)).not.toMatch(/geheimnis|Beschwerde|Knie links/);
    // Too old: ignored.
    expect(analyzeHistory([{ finished: daysAgo(10), patterns: [], complaint: "Knie" }], defaultSettings().generator, NOW).complaints).toEqual([]);
  });
});

describe("Historie und Ziel-Mix", () => {
  it("betont, was im Verhältnis fehlt (höchstens maxShift Plätze)", () => {
    const settings = defaultSettings().generator;
    const facts: HistoryFact[] = Array.from({ length: 6 }, (_, i) => ({ finished: daysAgo(i + 1), kind: "metcon" as const, patterns: [] }));
    const a = analyzeHistory(facts, settings, NOW);
    expect(a.kindCounts.metcon).toBe(6);
    const plan = planKinds(8, settings, a);
    const strength = plan.filter((s) => s.kind === "strength").length;
    const metcon = plan.filter((s) => s.kind === "metcon").length;
    expect(strength).toBe(4);
    expect(metcon).toBe(1);
    expect(plan.some((s) => /zu kurz/.test(s.reason))).toBe(true);
    // Switched off or too little history: standard mix.
    expect(planKinds(8, { ...settings, balanceWithHistory: false }, a).filter((s) => s.kind === "strength").length).toBe(2);
    expect(planKinds(8, settings, analyzeHistory(facts.slice(0, 2), settings, NOW)).filter((s) => s.kind === "strength").length).toBe(2);
    expect(planKinds(8, { ...settings, maxShift: 1 }, a).filter((s) => s.kind === "strength").length).toBe(3);
  });

  it("ignoriert Trainings außerhalb des Zeitraums", () => {
    const a = analyzeHistory([{ finished: daysAgo(20), kind: "metcon", patterns: [] }], defaultSettings().generator, NOW);
    expect(a.total).toBe(0);
  });

  it("bevorzugt vernachlässigte Bewegungsmuster", () => {
    const facts: HistoryFact[] = Array.from({ length: 5 }, (_, i) => ({
      finished: daysAgo(i + 3),
      kind: "metcon" as const,
      patterns: ["Squat", "Hinge", "Lunge", "Push", "Core", "Cardio"],
    }));
    const a = analyzeHistory(facts, defaultSettings().generator, NOW);
    expect(a.neglected).toEqual(["Pull"]);
    const gen = generatePackage(input({ history: facts }));
    expect(gen.workouts.some((w) => w.reasons.some((r) => /selten trainiert.*Zug/.test(r)))).toBe(true);
  });

  it("liest Muster und Art über die Details-Datei des Pakets", () => {
    const gen = generatePackage(input());
    const pkg = toPackage(gen, { id: "6f1f0a9e-3a64-4f0a-9d7b-1d7a2a0c9b11", created: "2026-12-16", locationName: "Zuhause", workoutId: (i) => `w${i + 1}` });
    const details = toDetails(gen, pkg);
    const entry = {
      result: { packageId: pkg.id, workoutId: "w4", finished: daysAgo(1), rpe: 9 },
      workout: { kind: "strength" as const },
    };
    const [fact] = historyFacts([entry], new Map([[pkg.id, details]]), byId);
    expect(fact!.kind).toBe("strength");
    expect(fact!.patterns).toEqual(gen.workouts[3]!.patterns);
    const [noDetails] = historyFacts([entry], new Map(), byId);
    expect(noDetails!.patterns).toEqual([]);
    expect(noDetails!.kind).toBe("strength");
  });
});

describe("Kuratieren", () => {
  it("neu erzeugen tauscht nur ein Workout und behält die Art", () => {
    const gen = generatePackage(input());
    const next = regenerateWorkout(input(), gen, 2, "neu1");
    expect(next.workouts[2]!.workout.kind).toBe(gen.workouts[2]!.workout.kind);
    expect(JSON.stringify(next.workouts[2])).not.toBe(JSON.stringify(gen.workouts[2]));
    for (const i of [0, 1, 3, 4, 5, 6, 7]) expect(next.workouts[i]!.refs).toEqual(gen.workouts[i]!.refs);
  });

  it("gesperrte Workouts bleiben beim Neu-Würfeln erhalten", () => {
    const gen = generatePackage(input());
    const keep = gen.workouts.map((w, i) => (i === 0 || i === 5 ? w : undefined));
    const next = generatePackage(input({ seed: "anderer" }), keep);
    expect(next.workouts[0]).toBe(gen.workouts[0]);
    expect(next.workouts[5]).toBe(gen.workouts[5]);
    expect(JSON.stringify(next.workouts[1])).not.toBe(JSON.stringify(gen.workouts[1]));
  });
});

describe("Hilfen", () => {
  it("Zufall ist reproduzierbar", () => {
    const a = seededRng("x");
    const b = seededRng("x");
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it("Zeitplan legt das Ziel in die Mitte des Fensters", () => {
    expect(timePlan([30, 45])).toEqual({ target: 38, warm: 6, cool: 4, main: 28 });
    expect(timePlan([45, 60])).toEqual({ target: 53, warm: 8, cool: 5, main: 40 });
  });
});
