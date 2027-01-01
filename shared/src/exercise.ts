import { z } from "./zod.ts";

// Exercise catalogue (studio only, never sent to the phone). Built by tools/build-exercises.ts
// from data/quellen/ into data/uebungen/uebungen.json. See docs/Datenformate.md.

export const EXERCISE_CATALOG_FILE = "data/uebungen/uebungen.json";
export const MAX_EXERCISE_CATALOG_BYTES = 4 * 1024 * 1024;

export const patterns = [
  "Squat",
  "Hinge",
  "Push",
  "Pull",
  "Lunge",
  "Core",
  "Carry",
  "Cardio",
  "Plyometric",
  "Rotation",
  "Mobility",
  "Stretch",
  "Isolation",
  "HipAbduction",
] as const;
export type Pattern = (typeof patterns)[number];

export const patternLabels: Record<Pattern, string> = {
  Squat: "Kniebeuge",
  Hinge: "Hüftscharnier",
  Push: "Druck",
  Pull: "Zug",
  Lunge: "Ausfallschritt",
  Core: "Rumpf",
  Carry: "Tragen",
  Cardio: "Ausdauer",
  Plyometric: "Plyometrie",
  Rotation: "Rotation",
  Mobility: "Mobilität",
  Stretch: "Dehnung",
  Isolation: "Isolation",
  HipAbduction: "Hüftabduktion",
};

/**
 * Equipment keys. "bodyweight" means nothing is needed and only appears alone.
 * Labels follow the German movekit translation where one exists.
 */
export const equipmentLabels = {
  bodyweight: "Körpergewicht",
  dumbbell: "Kurzhantel",
  kettlebell: "Kettlebell",
  band: "Widerstandsband",
  slider: "Gleitpads",
  chair: "Stuhl",
  wall: "Wand",
  towel: "Handtuch",
  rower: "Rudergerät",
  treadmill: "Laufband",
  "jump-rope": "Springseil",
  backpack: "Rucksack",
  barbell: "Langhantel",
  "battle-ropes": "Battle Ropes",
  bench: "Hantelbank",
  bicycle: "Fahrrad",
  box: "Sprungbox",
  "cable-machine": "Kabelzug",
  "dip-bars": "Dip-Barren",
  dowel: "Trainingsstab",
  "foam-roller": "Faszienrolle",
  landmine: "Landmine",
  machine: "Maschine",
  "medicine-ball": "Medizinball",
  pole: "Stange",
  "pull-up-bar": "Klimmzugstange",
  sled: "Gewichtsschlitten",
  "squat-rack": "Kniebeugenständer",
  "stability-ball": "Gymnastikball",
  "suspension-straps": "Schlingengurte",
  "weight-plate": "Hantelscheibe",
  "wrist-roller": "Unterarmroller",
} as const;
export type EquipmentKey = keyof typeof equipmentLabels;
export const equipmentKeys = Object.keys(equipmentLabels) as [EquipmentKey, ...EquipmentKey[]];

export const muscles = [
  "Adductors",
  "Back",
  "Biceps",
  "Calves",
  "Chest",
  "Core",
  "Forearms",
  "Glutes",
  "Hamstrings",
  "Lower Back",
  "Neck",
  "Quadriceps",
  "Shoulders",
  "Tibialis",
  "Trapezius",
  "Triceps",
] as const;
export type Muscle = (typeof muscles)[number];

export const muscleLabels: Record<Muscle, string> = {
  Adductors: "Adduktoren",
  Back: "Rücken",
  Biceps: "Bizeps",
  Calves: "Waden",
  Chest: "Brust",
  Core: "Rumpf",
  Forearms: "Unterarme",
  Glutes: "Gesäß",
  Hamstrings: "Beinbeuger",
  "Lower Back": "Unterer Rücken",
  Neck: "Halsmuskulatur",
  Quadriceps: "Quadrizeps",
  Shoulders: "Schultern",
  Tibialis: "Vorderer Schienbeinmuskel",
  Trapezius: "Trapezmuskel",
  Triceps: "Trizeps",
};

export const difficulties = ["beginner", "intermediate", "advanced"] as const;
export const difficultyLabels: Record<(typeof difficulties)[number], string> = {
  beginner: "Einsteiger",
  intermediate: "Mittel",
  advanced: "Fortgeschritten",
};

export const levels = ["low", "medium", "high"] as const;
export const levelLabels: Record<(typeof levels)[number], string> = { low: "niedrig", medium: "mittel", high: "hoch" };
export const spaces = ["small", "medium", "large"] as const;
export const spaceLabels: Record<(typeof spaces)[number], string> = { small: "wenig", medium: "mittel", large: "viel" };
export const measures = ["reps", "time", "distance", "calories", "weight"] as const;
export const measureLabels: Record<(typeof measures)[number], string> = {
  reps: "Wdh",
  time: "Zeit",
  distance: "Strecke",
  calories: "Kalorien",
  weight: "Gewicht",
};

export const datasets = ["movekit", "free-exercise-db", "own"] as const;

export const EXERCISE_ID = /^(own-)?[a-z0-9]+(-[a-z0-9]+)*$/;

const text = (max: number) => z.string().trim().min(1).max(max);
const exerciseId = z.string().max(80).regex(EXERCISE_ID);
const idList = (max: number) => z.array(exerciseId).max(max);

export const exerciseSourceSchema = z.object({
  dataset: z.enum(datasets),
  id: text(120),
  license: text(40),
  url: z.url().max(300).optional(),
});

export const exerciseSchema = z.object({
  id: exerciseId,
  nameDe: text(120),
  nameEn: text(120),
  aliases: z.array(text(120)).max(20),
  patterns: z.array(z.enum(patterns)).min(1).max(4),
  equipment: z.array(z.enum(equipmentKeys)).min(1).max(5),
  /** How many implements of the first loaded equipment are needed (2 = a pair of dumbbells). */
  implements: z.union([z.literal(1), z.literal(2)]).optional(),
  difficulty: z.enum(difficulties),
  unilateral: z.boolean(),
  primaryMuscles: z.array(z.enum(muscles)).max(8),
  secondaryMuscles: z.array(z.enum(muscles)).max(10),
  met: z.number().positive().max(25).optional(),

  // Maintained fields: derived by rules in exercise-build.ts, corrected in data/uebungen/korrekturen.json.
  load: z.enum(levels),
  impact: z.boolean(),
  noise: z.enum(levels),
  space: z.enum(spaces),
  floor: z.boolean(),
  secondsPerRep: z.number().positive().max(30).optional(),
  measure: z.array(z.enum(measures)).min(1).max(5),
  easier: idList(3),
  harder: idList(3),
  alternatives: idList(4),
  cueDe: text(120).optional(),
  descriptionDe: text(600).optional(),
  instructionsEn: z.array(text(800)).max(15).optional(),
  /** Image paths inside the Free Exercise DB repo (not shipped, see docs/backlog.md). */
  imagesFedb: z.array(text(200)).max(4).optional(),
  /** true once a person has checked the maintained fields. */
  reviewed: z.boolean(),
  source: z.array(exerciseSourceSchema).min(1).max(4),
});
export type Exercise = z.infer<typeof exerciseSchema>;

export const exerciseCatalogSchema = z
  .object({
    v: z.literal(1),
    note: text(300),
    sources: z
      .array(
        z.object({
          dataset: z.enum(datasets),
          name: text(80),
          url: z.url().max(300),
          license: text(40),
          retrieved: z.iso.date(),
          attribution: text(200).optional(),
        }),
      )
      .min(1)
      .max(10),
    exercises: z.array(exerciseSchema).min(1).max(2000),
  })
  .superRefine((catalog, ctx) => {
    const ids = new Set<string>();
    for (const [i, e] of catalog.exercises.entries()) {
      if (ids.has(e.id)) ctx.addIssue({ code: "custom", path: ["exercises", i, "id"], message: `doppelte ID ${e.id}` });
      ids.add(e.id);
    }
    for (const [i, e] of catalog.exercises.entries()) {
      for (const key of ["easier", "harder", "alternatives"] as const) {
        for (const ref of e[key]) {
          if (!ids.has(ref) || ref === e.id)
            ctx.addIssue({ code: "custom", path: ["exercises", i, key], message: `unbekannter Verweis ${ref}` });
        }
      }
    }
  });
export type ExerciseCatalog = z.infer<typeof exerciseCatalogSchema>;
