import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  SOURCES,
  buildCatalog,
  deriveFloor,
  deriveImpact,
  deriveLoad,
  deriveMeasure,
  deriveNoise,
  deriveSpace,
  linkRelations,
  mapEquipmentName,
  mapPattern,
  normalizeEquipment,
  readBuildInput,
  serializeCatalog,
  type BuildInput,
  type RuleInput,
} from "../src/exercise-build.ts";
import { exerciseCatalogSchema, type Exercise, type ExerciseCatalog } from "../src/exercise.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

const rule = (id: string, over: Partial<RuleInput> = {}): RuleInput => ({
  id,
  nameEn: id.replace(/-/g, " "),
  patterns: ["Core"],
  equipment: ["bodyweight"],
  difficulty: "beginner",
  ...over,
});

describe("Regeln für die Zusatzfelder", () => {
  it("erkennt Sprünge nur an ganzen Wörtern", () => {
    expect(deriveImpact(rule("jump-squats", { patterns: ["Plyometric"] }))).toBe(true);
    expect(deriveImpact(rule("pogo-hops"))).toBe(true);
    expect(deriveImpact(rule("burpee"))).toBe(true);
    expect(deriveImpact(rule("band-wood-chopper", { patterns: ["Rotation"] }))).toBe(false);
    expect(deriveImpact(rule("own-burpee-no-jump"))).toBe(false);
    expect(deriveImpact(rule("squat-thrusts", { patterns: ["Cardio"] }))).toBe(false);
  });

  it("Sprünge sind laut", () => {
    expect(deriveNoise(rule("tuck-jump", { patterns: ["Plyometric"] }))).toBe("high");
    expect(deriveNoise(rule("kettlebell-swing", { patterns: ["Hinge"], equipment: ["kettlebell"] }))).toBe("medium");
    expect(deriveNoise(rule("dead-bug"))).toBe("low");
  });

  it("erkennt Bodenübungen", () => {
    expect(deriveFloor(rule("push-up", { patterns: ["Push"] }))).toBe(true);
    expect(deriveFloor(rule("glute-bridge", { patterns: ["Hinge"] }))).toBe(true);
    expect(deriveFloor(rule("dumbbell-goblet-squat", { patterns: ["Squat"] }))).toBe(false);
    expect(deriveFloor(rule("lying-leg-curl", { equipment: ["machine"] }))).toBe(false);
    expect(deriveFloor(rule("dumbbell-bench-press-lying", { equipment: ["dumbbell", "bench"] }))).toBe(false);
  });

  it("Platzbedarf", () => {
    expect(deriveSpace(rule("dumbbell-walking-lunges", { patterns: ["Lunge"] }))).toBe("large");
    expect(deriveSpace(rule("dumbbell-curl", { patterns: ["Isolation"] }))).toBe("small");
    expect(deriveSpace(rule("front-plank"))).toBe("medium");
  });

  it("Belastung", () => {
    expect(deriveLoad(rule("cat-camel", { patterns: ["Mobility"] }))).toBe("low");
    expect(deriveLoad(rule("devil-press", { patterns: ["Hinge", "Push"], equipment: ["dumbbell"], difficulty: "advanced" }))).toBe("high");
    expect(deriveLoad(rule("dumbbell-goblet-squat", { patterns: ["Squat"], equipment: ["dumbbell"] }))).toBe("medium");
    expect(deriveLoad(rule("bodyweight-squat", { patterns: ["Squat"] }))).toBe("low");
  });

  it("Messart", () => {
    expect(deriveMeasure(rule("front-plank", { forceType: "static" }))).toEqual(["time"]);
    expect(deriveMeasure(rule("kettlebell-farmers-carry", { patterns: ["Carry"], equipment: ["kettlebell"] }))).toEqual([
      "distance",
      "time",
      "weight",
    ]);
    expect(deriveMeasure(rule("own-row-erg", { patterns: ["Cardio"], equipment: ["rower"] }))).toEqual(["distance", "calories", "time"]);
    expect(deriveMeasure(rule("dumbbell-curl", { patterns: ["Isolation"], equipment: ["dumbbell"] }))).toEqual(["reps", "weight"]);
  });
});

describe("Taxonomie", () => {
  it("übersetzt movekit-Namen und lehnt Unbekanntes ab", () => {
    expect(mapPattern("Hip Abduction")).toBe("HipAbduction");
    expect(mapEquipmentName("Pull-up Bar")).toBe("pull-up-bar");
    expect(mapEquipmentName("Cable Machine")).toBe("cable-machine");
    expect(() => mapEquipmentName("Spaceship")).toThrow();
    expect(() => mapPattern("Flying")).toThrow();
  });

  it("Körpergewicht steht nur allein", () => {
    expect(normalizeEquipment(["bodyweight", "wall"])).toEqual(["wall"]);
    expect(normalizeEquipment(["bodyweight", "bodyweight"])).toEqual(["bodyweight"]);
  });
});

function ex(id: string, over: Partial<Exercise> = {}): Exercise {
  return {
    id,
    nameDe: id,
    nameEn: id,
    aliases: [],
    patterns: ["Squat"],
    equipment: ["bodyweight"],
    difficulty: "intermediate",
    unilateral: false,
    primaryMuscles: ["Quadriceps", "Glutes"],
    secondaryMuscles: [],
    load: "medium",
    impact: false,
    noise: "low",
    space: "small",
    floor: false,
    measure: ["reps"],
    easier: [],
    harder: [],
    alternatives: [],
    reviewed: false,
    source: [{ dataset: "own", id, license: "eigen" }],
    ...over,
  };
}

describe("Verknüpfungen", () => {
  const list = linkRelations([
    ex("air-squat", { difficulty: "beginner" }),
    ex("goblet-squat", { equipment: ["kettlebell"] }),
    ex("pistol-squat", { difficulty: "advanced" }),
    ex("push-up", { patterns: ["Push"], primaryMuscles: ["Chest"] }),
    ex("barbell-back-squat", { equipment: ["barbell"], difficulty: "advanced" }),
  ]);
  const get = (id: string) => list.find((e) => e.id === id)!;

  it("leichter/schwerer liegen eine Stufe daneben, im gleichen Muster", () => {
    expect(get("goblet-squat").easier).toEqual(["air-squat"]);
    expect(get("goblet-squat").harder).toEqual(["pistol-squat"]);
    expect(get("air-squat").easier).toEqual([]);
    // no barbell progression for a kettlebell or bodyweight squat
    expect(get("goblet-squat").harder).not.toContain("barbell-back-squat");
  });

  it("Alternativen: gleiches Muster, nie die Übung selbst, anderes Gerät zuerst", () => {
    expect(get("air-squat").alternatives).toEqual(expect.arrayContaining(["goblet-squat", "barbell-back-squat"]));
    expect(get("air-squat").alternatives.at(-1)).toBe("pistol-squat");
    expect(get("push-up").alternatives).toEqual([]);
    for (const e of list) expect(e.alternatives).not.toContain(e.id);
  });
});

describe("Übungskatalog data/uebungen/uebungen.json", () => {
  let input: BuildInput;
  let built: ExerciseCatalog;
  let file: string;

  beforeAll(async () => {
    input = await readBuildInput(root);
    built = buildCatalog(input, SOURCES);
    file = readFileSync(`${root}/data/uebungen/uebungen.json`, "utf8");
  });

  it("ist aktuell (sonst `pnpm build:uebungen`)", () => {
    expect(file).toBe(serializeCatalog(built));
  });

  it("besteht die Schema-Prüfung", () => {
    expect(exerciseCatalogSchema.safeParse(JSON.parse(file)).success).toBe(true);
  });

  it("hat einen sinnvollen Umfang", () => {
    expect(built.exercises.length).toBeGreaterThanOrEqual(150);
    expect(built.exercises.length).toBeLessThanOrEqual(800);
  });

  it("jede Übung nennt ihre Quelle samt Lizenz, movekit mit CC BY", () => {
    for (const e of built.exercises) {
      const main = e.source[0]!;
      if (e.id.startsWith("own-")) expect(main.dataset).toBe("own");
      else expect(main).toMatchObject({ dataset: "movekit", license: "CC BY 4.0", id: e.id });
    }
    expect(built.sources.find((s) => s.dataset === "movekit")?.attribution).toContain("MoveKit");
  });

  it("übernimmt nur Equipment aus der Auswahl und lässt Ausschlüsse weg", () => {
    const ids = new Set(built.exercises.map((e) => e.id));
    for (const slug of Object.keys(input.selection.exclude)) expect(ids.has(slug)).toBe(false);
    for (const x of input.movekit.exercises) {
      if (!ids.has(x.slug)) continue;
      for (const q of x.equipment) expect(input.selection.equipment).toContain(q);
    }
  });

  it("wendet Korrekturen an", () => {
    const jumpRope = built.exercises.find((e) => e.id === "jump-rope")!;
    expect(jumpRope.equipment).toEqual(["jump-rope"]);
    expect(built.exercises.find((e) => e.id === "push-up")?.cueDe).toBeTruthy();
  });

  it("lässt unpassende Anleitungen der Free Exercise DB weg", () => {
    for (const [id, c] of Object.entries(input.corrections)) {
      if (c.fedb !== false) continue;
      const e = built.exercises.find((x) => x.id === id)!;
      expect(e.instructionsEn, id).toBeUndefined();
      expect(e.imagesFedb, id).toBeUndefined();
      expect(e.source.map((s) => s.dataset), id).toEqual(["movekit"]);
      expect(e, id).not.toHaveProperty("fedb");
    }
    expect(built.exercises.find((e) => e.id === "cable-bench-press")?.instructionsEn).toBeUndefined();
    expect(built.exercises.find((e) => e.id === "push-up")?.instructionsEn).toBeDefined();
  });

  it("markiert Bodenübungen an Geräten, aber nicht die im Stand", () => {
    const floor = (id: string) => built.exercises.find((e) => e.id === id)?.floor;
    expect(floor("suspension-high-plank")).toBe(true);
    expect(floor("z-press")).toBe(true);
    expect(floor("bodyweight-hip-abduction")).toBe(false);
  });

  it("enthält keine persönlichen Angaben", () => {
    for (const e of built.exercises) {
      expect(e).not.toHaveProperty("preference");
      expect(e).not.toHaveProperty("mastered");
    }
  });

  it("deckt alle Bewegungsmuster für Zuhause ab", () => {
    const home = new Set(["bodyweight", "dumbbell", "kettlebell", "band", "slider", "chair", "wall", "towel"]);
    const atHome = built.exercises.filter((e) => e.equipment.every((q) => home.has(q)));
    for (const p of ["Squat", "Hinge", "Push", "Pull", "Lunge", "Core", "Carry", "Cardio", "Mobility"] as const) {
      expect(atHome.filter((e) => e.patterns.includes(p)).length, p).toBeGreaterThanOrEqual(4);
    }
  });

  it("lehnt Korrekturen für unbekannte Übungen ab", () => {
    expect(() => buildCatalog({ ...input, corrections: { "gibt-es-nicht": { floor: true } } }, SOURCES)).toThrow(/unbekannte/);
  });
});
