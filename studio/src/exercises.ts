import { drawingOf } from "./drawings.ts";
import {
  MAX_EXERCISE_CATALOG_BYTES,
  exerciseCatalogSchema,
  type EquipmentKey,
  type Exercise,
  type ExerciseCatalog,
  type Muscle,
  type Pattern,
} from "@fitcore/shared/exercise";
import { checkExercise, type ExercisePreference, type Location, type PreferencesFile } from "@fitcore/shared/profile";

// The exercise catalogue is public data from this repo (data/uebungen/uebungen.json), bundled at build time
// as its own chunk. It is still checked with Zod: a hand edit could break it.

export type CatalogLoad = { ok: true; catalog: ExerciseCatalog } | { ok: false; error: string };

export function parseCatalog(text: string): CatalogLoad {
  if (text.length > MAX_EXERCISE_CATALOG_BYTES) return { ok: false, error: "Übungskatalog ist zu groß." };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "Übungskatalog ist kein gültiges JSON." };
  }
  const parsed = exerciseCatalogSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: `Übungskatalog ungültig: ${first?.path.join(".")} ${first?.message}` };
  }
  return { ok: true, catalog: parsed.data };
}

export async function loadCatalog(): Promise<CatalogLoad> {
  const raw = await import("../../data/uebungen/uebungen.json?raw");
  return parseCatalog(raw.default);
}

export interface ExerciseFilter {
  query: string;
  pattern: Pattern | "";
  /** Main or secondary muscle; the ones with it as main muscle come first. */
  muscle: Muscle | "";
  equipment: EquipmentKey | "";
  difficulty: Exercise["difficulty"] | "";
  /** Only exercises that work without floor contact / without jumping (office). */
  noFloor: boolean;
  noJumping: boolean;
  onlyUnreviewed: boolean;
  onlyDrawn: boolean;
  /** Location id; only exercises possible there. */
  location: string;
  preference: ExercisePreference | "mastered" | "";
}

export interface FilterContext {
  locations?: readonly Location[];
  prefs?: PreferencesFile["exercises"];
}

export const EMPTY_FILTER: ExerciseFilter = {
  query: "",
  pattern: "",
  muscle: "",
  equipment: "",
  difficulty: "",
  noFloor: false,
  noJumping: false,
  onlyUnreviewed: false,
  onlyDrawn: false,
  location: "",
  preference: "",
};

/** Lower case, umlauts and ß folded, so "Kniebeuge" finds "kniebeuge" and "Ausfallschritt" "ausfallschritt". */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export function filterExercises(list: readonly Exercise[], f: ExerciseFilter, ctx: FilterContext = {}): Exercise[] {
  const words = fold(f.query).split(/\s+/).filter(Boolean);
  const location = f.location ? ctx.locations?.find((l) => l.id === f.location) : undefined;
  const prefs = ctx.prefs ?? {};
  const muscle = f.muscle;
  const hits = list.filter((e) => {
    if (location && !checkExercise(e, location, prefs[e.id]).ok) return false;
    if (f.preference === "mastered" && !prefs[e.id]?.mastered) return false;
    if (f.preference && f.preference !== "mastered" && (prefs[e.id]?.preference ?? "normal") !== f.preference) return false;
    if (f.pattern && !e.patterns.includes(f.pattern)) return false;
    if (muscle && !e.primaryMuscles.includes(muscle) && !e.secondaryMuscles.includes(muscle)) return false;
    if (f.equipment && !e.equipment.includes(f.equipment)) return false;
    if (f.difficulty && e.difficulty !== f.difficulty) return false;
    if (f.noFloor && e.floor) return false;
    if (f.noJumping && e.impact) return false;
    if (f.onlyUnreviewed && e.reviewed) return false;
    if (f.onlyDrawn && !drawingOf(e.id)) return false;
    if (words.length === 0) return true;
    const hay = fold([e.nameDe, e.nameEn, e.id, ...e.aliases].join(" "));
    return words.every((w) => hay.includes(w));
  });
  if (!muscle) return hits;
  const main = (e: Exercise) => e.primaryMuscles.includes(muscle);
  return [...hits.filter(main), ...hits.filter((e) => !main(e))];
}

export function sortByGermanName(list: readonly Exercise[]): Exercise[] {
  return [...list].sort((a, b) => a.nameDe.localeCompare(b.nameDe, "de"));
}
