import {
  MAX_EXERCISE_CATALOG_BYTES,
  exerciseCatalogSchema,
  type EquipmentKey,
  type Exercise,
  type ExerciseCatalog,
  type Pattern,
} from "@fitcore/shared/exercise";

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
  equipment: EquipmentKey | "";
  difficulty: Exercise["difficulty"] | "";
  /** Only exercises that work without floor contact / without jumping (office). */
  noFloor: boolean;
  noJumping: boolean;
  onlyUnreviewed: boolean;
}

export const EMPTY_FILTER: ExerciseFilter = {
  query: "",
  pattern: "",
  equipment: "",
  difficulty: "",
  noFloor: false,
  noJumping: false,
  onlyUnreviewed: false,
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

export function filterExercises(list: readonly Exercise[], f: ExerciseFilter): Exercise[] {
  const words = fold(f.query).split(/\s+/).filter(Boolean);
  return list.filter((e) => {
    if (f.pattern && !e.patterns.includes(f.pattern)) return false;
    if (f.equipment && !e.equipment.includes(f.equipment)) return false;
    if (f.difficulty && e.difficulty !== f.difficulty) return false;
    if (f.noFloor && e.floor) return false;
    if (f.noJumping && e.impact) return false;
    if (f.onlyUnreviewed && e.reviewed) return false;
    if (words.length === 0) return true;
    const hay = fold([e.nameDe, e.nameEn, e.id, ...e.aliases].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

export function sortByGermanName(list: readonly Exercise[]): Exercise[] {
  return [...list].sort((a, b) => a.nameDe.localeCompare(b.nameDe, "de"));
}
