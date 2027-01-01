import { z } from "./zod.ts";
import { equipmentKeys, EXERCISE_ID, type EquipmentKey, type Exercise } from "./exercise.ts";

// Personal training profile in the studio's data folder (never in this public repo, Entscheidung 18):
//   orte.json      locations with equipment, weights and options
//   vorlieben.json per-exercise preference and "mastered"
// See docs/Datenformate.md.

export const LOCATIONS_FILE = "orte.json";
export const PREFERENCES_FILE = "vorlieben.json";
export const MAX_LOCATIONS_FILE_BYTES = 64 * 1024;
export const MAX_PREFERENCES_FILE_BYTES = 512 * 1024;

export const equipmentPreferences = ["favorite", "normal", "dislike"] as const;
export const exercisePreferences = ["favorite", "normal", "dislike", "excluded"] as const;
export type EquipmentPreference = (typeof equipmentPreferences)[number];
export type ExercisePreference = (typeof exercisePreferences)[number];

export const preferenceLabels: Record<ExercisePreference, string> = {
  favorite: "⭐ Favorit",
  normal: "Normal",
  dislike: "Ungern",
  excluded: "Ausgeschlossen",
};

/** Equipment that comes in weights the generator has to pick from. */
export const WEIGHTED_EQUIPMENT: readonly EquipmentKey[] = ["dumbbell", "kettlebell", "barbell", "weight-plate", "medicine-ball", "backpack"];

const LOCATION_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const kg = z.number().positive().max(500);

export const locationEquipmentSchema = z.object({
  key: z.enum(equipmentKeys).refine((k): boolean => k !== "bodyweight", "Körpergewicht ist immer dabei"),
  /** Available loads, ascending. Empty or missing = not yet known. */
  weightsKg: z.array(kg).max(40).optional(),
  /** For dumbbells/kettlebells: true if each weight exists twice (needed for exercises with two implements). */
  pairs: z.boolean().optional(),
  preference: z.enum(equipmentPreferences).optional(),
});
export type LocationEquipment = z.infer<typeof locationEquipmentSchema>;

export const locationOptionsSchema = z.object({
  quiet: z.boolean().optional(),
  smallSpace: z.boolean().optional(),
  noFloor: z.boolean().optional(),
  noJumping: z.boolean().optional(),
});
export type LocationOptions = z.infer<typeof locationOptionsSchema>;

export const locationSchema = z
  .object({
    id: z.string().min(1).max(40).regex(LOCATION_ID),
    name: z.string().trim().min(1).max(40),
    equipment: z.array(locationEquipmentSchema).max(equipmentKeys.length),
    options: locationOptionsSchema,
    note: z.string().trim().max(300).optional(),
  })
  .superRefine((loc, ctx) => {
    const seen = new Set<string>();
    for (const [i, e] of loc.equipment.entries()) {
      if (seen.has(e.key)) ctx.addIssue({ code: "custom", path: ["equipment", i, "key"], message: `doppelt: ${e.key}` });
      seen.add(e.key);
    }
  });
export type Location = z.infer<typeof locationSchema>;

export const locationsFileSchema = z
  .object({
    v: z.literal(1),
    locations: z.array(locationSchema).min(1).max(12),
  })
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    for (const [i, l] of file.locations.entries()) {
      if (ids.has(l.id)) ctx.addIssue({ code: "custom", path: ["locations", i, "id"], message: `doppelte ID ${l.id}` });
      ids.add(l.id);
    }
  });
export type LocationsFile = z.infer<typeof locationsFileSchema>;

export const exercisePrefSchema = z.object({
  preference: z.enum(exercisePreferences).optional(),
  mastered: z.boolean().optional(),
});
export type ExercisePref = z.infer<typeof exercisePrefSchema>;

export const preferencesFileSchema = z.object({
  v: z.literal(1),
  exercises: z.record(z.string().max(80).regex(EXERCISE_ID), exercisePrefSchema),
});
export type PreferencesFile = z.infer<typeof preferencesFileSchema>;

/** Starting point from Konzept-v3 Kap. 4. Unknown weights stay empty and are filled in by the user. */
export function defaultLocations(): LocationsFile {
  return {
    v: 1,
    locations: [
      {
        id: "zuhause",
        name: "Zuhause",
        equipment: [
          { key: "dumbbell", weightsKg: [], pairs: true },
          { key: "kettlebell", weightsKg: [8], pairs: false },
          { key: "band" },
          { key: "slider" },
          { key: "chair" },
          { key: "wall" },
          { key: "towel" },
        ],
        options: {},
      },
      {
        id: "arbeit",
        name: "Arbeit",
        equipment: [
          { key: "dumbbell", weightsKg: [], pairs: true },
          { key: "kettlebell", weightsKg: [], pairs: false },
          { key: "rower" },
          { key: "treadmill", preference: "dislike" },
          { key: "chair" },
          { key: "wall" },
        ],
        options: {},
      },
      {
        id: "studio",
        name: "Studio",
        equipment: [],
        options: {},
        note: "Ausstattung ab Januar eintragen.",
      },
      { id: "outdoor", name: "Outdoor", equipment: [], options: {} },
    ],
  };
}

// ---------- Which exercises work at a location ----------

export type Unavailable =
  | { kind: "equipment"; missing: EquipmentKey[] }
  | { kind: "pair"; key: EquipmentKey }
  | { kind: "option"; option: keyof LocationOptions }
  | { kind: "excluded" };

export interface Availability {
  ok: boolean;
  /** Why not, in order of the checks. Empty when ok. */
  reasons: Unavailable[];
  /** Relative weight for picking: favourite > normal > disliked. 0 when not ok. */
  weight: number;
}

const PREF_WEIGHT: Record<ExercisePreference, number> = { favorite: 2, normal: 1, dislike: 0.3, excluded: 0 };

export function checkExercise(ex: Exercise, loc: Location, pref?: ExercisePref): Availability {
  const reasons: Unavailable[] = [];
  const items = new Map(loc.equipment.map((e) => [e.key, e]));
  const missing = ex.equipment.filter((k) => k !== "bodyweight" && !items.has(k));
  if (missing.length > 0) reasons.push({ kind: "equipment", missing });
  if (ex.implements === 2) {
    const loaded = ex.equipment.find((k) => k === "dumbbell" || k === "kettlebell");
    if (loaded && items.has(loaded) && items.get(loaded)!.pairs !== true) reasons.push({ kind: "pair", key: loaded });
  }
  const o = loc.options;
  if (o.quiet && ex.noise === "high") reasons.push({ kind: "option", option: "quiet" });
  if (o.noJumping && ex.impact) reasons.push({ kind: "option", option: "noJumping" });
  if (o.noFloor && ex.floor) reasons.push({ kind: "option", option: "noFloor" });
  if (o.smallSpace && ex.space === "large") reasons.push({ kind: "option", option: "smallSpace" });
  if (pref?.preference === "excluded") reasons.push({ kind: "excluded" });

  if (reasons.length > 0) return { ok: false, reasons, weight: 0 };
  let weight = PREF_WEIGHT[pref?.preference ?? "normal"];
  for (const k of ex.equipment) {
    const p = items.get(k)?.preference;
    if (p) weight *= PREF_WEIGHT[p];
  }
  return { ok: true, reasons, weight };
}

export function availableExercises(
  list: readonly Exercise[],
  loc: Location,
  prefs: PreferencesFile["exercises"] = {},
): { exercise: Exercise; weight: number }[] {
  return list.flatMap((exercise) => {
    const a = checkExercise(exercise, loc, prefs[exercise.id]);
    return a.ok ? [{ exercise, weight: a.weight }] : [];
  });
}

/** Loads available for an exercise at a location (first weighted equipment it uses), ascending. */
export function weightsFor(ex: Exercise, loc: Location): number[] {
  const key = ex.equipment.find((k) => WEIGHTED_EQUIPMENT.includes(k));
  if (!key) return [];
  const item = loc.equipment.find((e) => e.key === key);
  return [...(item?.weightsKg ?? [])].sort((a, b) => a - b);
}

/**
 * Parses user input like "4 6 8 12,5" or "4; 6; 8" or "4, 6, 8" into sorted unique kilograms.
 * A comma between digits is a decimal comma; a comma followed by a space separates.
 */
export function parseWeights(text: string): { ok: true; weights: number[] } | { ok: false; bad: string } {
  const parts = text
    .replace(/,\s+/g, " ")
    .split(/[\s;]+/)
    .map((p) => p.trim().replace(/kg$/i, ""))
    .filter(Boolean);
  const out = new Set<number>();
  for (const p of parts) {
    if (!/^\d+([.,]\d+)?$/.test(p)) return { ok: false, bad: p };
    const n = Number(p.replace(",", "."));
    if (!(n > 0 && n <= 500)) return { ok: false, bad: p };
    out.add(n);
  }
  return { ok: true, weights: [...out].sort((a, b) => a - b) };
}

export function formatWeights(weights: readonly number[] | undefined): string {
  return (weights ?? []).map((w) => w.toLocaleString("de-DE")).join(" ");
}
