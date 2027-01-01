// Builds the exercise catalogue from the source datasets. Pure functions, used by
// tools/build-exercises.ts and the tests. Not exported from index.ts (studio/player never need it).
//
// Steps: select movekit exercises → map taxonomy → attach Free Exercise DB instructions →
// add own exercises → derive maintained fields by rule → link easier/harder/alternatives →
// apply manual corrections → validate.

import { z } from "./zod.ts";
import {
  difficulties,
  equipmentKeys,
  exerciseCatalogSchema,
  exerciseSchema,
  muscles,
  patterns,
  type EquipmentKey,
  type Exercise,
  type ExerciseCatalog,
  type Muscle,
  type Pattern,
} from "./exercise.ts";

// ---------- Source shapes (only the fields we read) ----------

export interface MovekitExercise {
  slug: string;
  name: string;
  aliases: string[];
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  implementsNeeded: number | null;
  movementPattern: string[];
  difficulty: string;
  met: number | null;
  mechanic: string | null;
  forceType: string | null;
  isUnilateral: boolean;
  url: string;
}

export interface MovekitGerman {
  exercises: Record<string, { name: string; aliases?: string[]; description?: string }>;
}

export interface Crosswalk {
  byMovekitSlug: Record<string, { legacyId: string; confidence: string }[]>;
}

export interface FedbExercise {
  id: string;
  name: string;
  instructions: string[];
  images: string[];
}

// ---------- Hand-maintained inputs (data/uebungen/) ----------

/** auswahl.json: which movekit exercises are taken over. */
export const selectionSchema = z.object({
  v: z.literal(1),
  /** movekit equipment names; an exercise is taken if all its equipment is in this list. */
  equipment: z.array(z.string().min(1)).min(1),
  /** slug → reason */
  exclude: z.record(z.string(), z.string().min(1)),
  /** slugs taken although their equipment is not in the list */
  include: z.array(z.string()).default([]),
});
export type Selection = z.infer<typeof selectionSchema>;

/** eigene.json: own exercises. Maintained fields may be given, otherwise they are derived. */
export const ownExerciseSchema = exerciseSchema
  .omit({ source: true, easier: true, harder: true, alternatives: true, reviewed: true })
  .partial({
    load: true,
    impact: true,
    noise: true,
    space: true,
    floor: true,
    measure: true,
    aliases: true,
    secondaryMuscles: true,
  })
  .extend({
    id: z.string().regex(/^own-[a-z0-9]+(-[a-z0-9]+)*$/),
    fedb: z.string().optional(),
    easier: z.array(z.string()).optional(),
    harder: z.array(z.string()).optional(),
    alternatives: z.array(z.string()).optional(),
    reviewed: z.boolean().optional(),
  });
export type OwnExercise = z.infer<typeof ownExerciseSchema>;
export const ownExercisesSchema = z.object({ v: z.literal(1), exercises: z.array(ownExerciseSchema) });

/** korrekturen.json: id → fields that override the derived values. */
export const correctionSchema = exerciseSchema
  .omit({ id: true, source: true })
  .partial()
  .extend({
    note: z.string().optional(),
    /** false: the crosswalk hit describes another movement, take neither its text nor its source. */
    fedb: z.literal(false).optional(),
  });
export type Correction = z.infer<typeof correctionSchema>;
export const correctionsSchema = z.object({ v: z.literal(1), corrections: z.record(z.string(), correctionSchema) });

// ---------- Taxonomy mapping ----------

const PATTERN_MAP: Record<string, Pattern> = { "Hip Abduction": "HipAbduction" };

export function mapPattern(name: string): Pattern {
  const p = PATTERN_MAP[name] ?? name;
  if (!(patterns as readonly string[]).includes(p)) throw new Error(`Unbekanntes Bewegungsmuster: ${name}`);
  return p as Pattern;
}

export function mapEquipmentName(name: string): EquipmentKey {
  const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  if (!(equipmentKeys as readonly string[]).includes(key)) throw new Error(`Unbekanntes Equipment: ${name}`);
  return key as EquipmentKey;
}

/** "bodyweight" only stands alone; with other items it is implied. */
export function normalizeEquipment(list: EquipmentKey[]): EquipmentKey[] {
  const unique = [...new Set(list)];
  const rest = unique.filter((e) => e !== "bodyweight");
  return rest.length > 0 ? rest : ["bodyweight"];
}

function mapMuscle(name: string): Muscle {
  if (!(muscles as readonly string[]).includes(name)) throw new Error(`Unbekannter Muskel: ${name}`);
  return name as Muscle;
}

function mapDifficulty(name: string): Exercise["difficulty"] {
  if (!(difficulties as readonly string[]).includes(name)) throw new Error(`Unbekannte Schwierigkeit: ${name}`);
  return name as Exercise["difficulty"];
}

// ---------- Rules for the maintained fields ----------

/** The base data a rule may look at. */
export interface RuleInput {
  id: string;
  nameEn: string;
  patterns: Pattern[];
  equipment: EquipmentKey[];
  difficulty: Exercise["difficulty"];
  forceType?: string | null;
  mechanic?: string | null;
}

const words = (e: RuleInput) => `${e.id} ${e.nameEn.toLowerCase()}`;
const has = (e: RuleInput, re: RegExp) => re.test(words(e));
const loaded = (e: RuleInput) => e.equipment.some((q) => q === "dumbbell" || q === "kettlebell" || q === "barbell");

const IMPACT =
  /\b(jump|hop|bound|burpee|jacks?\b|skip|high-knees|running|run\b|sprint|snap-down|landing|double-under|single-under|skater)/;
const NO_IMPACT = /\b(no-jump|step-back|swim|squat-thrust|seated|rowing|cycling|ride|bike|ski-erg|treadmill-walk)/;
const FLOOR =
  /push-up|push-ups|plank|crunch|sit-up|situp|v-up|bridge|hip-thrust|frog-pump|lying|supine|prone|bird-dog|dead-bug|quadruped|kneeling|mountain-climber|bear-crawl|hollow|superman|leg-raise|floor-press|burpee|squat-thrust|man-maker|devil-press|renegade|get-up|russian-twist|clamshell|fire-hydrant|hip-abduction|cat-camel|frog-rock|90-90|body-saw|pike|pilates|nordic|spiderman|worlds-greatest|open-book|leg-curl|abdominals-stretch-variation-one|adductor-groin|inchworm|slider-mountain|knee-tuck|gorilla-row/;
const LARGE = /\b(sled|battle-ropes|walking|walk\b|crawl|running|run\b|sprint|shuttle|bound|broad-jump|skater|lunge-sprint|monster-walk|heel-and-toe|carry|rower|row-erg|treadmill)/;
const EXPLOSIVE = /\b(swing|clean|snatch|thruster|devil-press|man-maker|push-press|burpee)/;
const TIMED = /\b(hold|plank|wall-sit|isometric|balance|carry|stretch)/;

export function deriveImpact(e: RuleInput): boolean {
  if (has(e, NO_IMPACT)) return false;
  return e.patterns.includes("Plyometric") || has(e, IMPACT);
}

const ON_DEVICE = new Set<EquipmentKey>(["bench", "machine", "cable-machine", "stability-ball", "dip-bars", "pull-up-bar", "suspension-straps", "bicycle", "box"]);

export function deriveFloor(e: RuleInput): boolean {
  // "lying" or "seated" on a bench or machine is not floor work
  if (e.equipment.some((q) => ON_DEVICE.has(q))) return false;
  return has(e, FLOOR);
}

export function deriveSpace(e: RuleInput): Exercise["space"] {
  if (has(e, LARGE)) return "large";
  if (deriveFloor(e) || deriveImpact(e) || e.patterns.some((p) => p === "Lunge" || p === "Cardio")) return "medium";
  if (has(e, /swing|windmill|get-up|halo|wood-chop|lateral-lunge|cossack/)) return "medium";
  return "small";
}

export function deriveNoise(e: RuleInput): Exercise["noise"] {
  if (deriveImpact(e)) return "high";
  if (e.patterns.includes("Cardio") || has(e, EXPLOSIVE) || has(e, /rower|treadmill/)) return "medium";
  return "low";
}

export function deriveLoad(e: RuleInput): Exercise["load"] {
  const ps = e.patterns;
  if (ps.every((p) => p === "Mobility" || p === "Stretch")) return "low";
  if (ps.includes("Plyometric") || has(e, EXPLOSIVE)) return e.difficulty === "beginner" && !loaded(e) ? "medium" : "high";
  if (ps.every((p) => p === "Isolation" || p === "HipAbduction" || p === "Mobility" || p === "Stretch")) return "low";
  if (e.difficulty === "advanced") return "high";
  if (ps.includes("Cardio")) return "medium";
  if (ps.every((p) => p === "Core" || p === "Rotation" || p === "Mobility")) return e.difficulty === "beginner" ? "low" : "medium";
  if (loaded(e)) return "medium";
  return e.difficulty === "beginner" ? "low" : "medium";
}

export function deriveMeasure(e: RuleInput): Exercise["measure"] {
  const weight = loaded(e) ? (["weight"] as const) : [];
  if (has(e, /rower|row-erg|\browing|ski-erg|assault-bike/)) return ["distance", "calories", "time"];
  if (has(e, /treadmill|running|run\b|trail-run|shuttle|cycling|ride|hill-climb/)) return ["time", "distance"];
  if (e.patterns.includes("Carry")) return ["distance", "time", ...weight];
  if (e.forceType === "static" || has(e, TIMED) || e.patterns.every((p) => p === "Stretch")) return ["time", ...weight];
  if (e.patterns.includes("Cardio") && !has(e, /burpee|squat-thrust|mountain-climber|jumping-jack|bear-crawl/))
    return ["time", "reps"];
  return ["reps", ...weight];
}

export function deriveSecondsPerRep(e: RuleInput, measure: Exercise["measure"]): number | undefined {
  if (measure[0] !== "reps") return undefined;
  if (has(e, /burpee|devil-press|man-maker|get-up|squat-thrust/)) return has(e, /get-up/) ? 20 : 4;
  if (e.patterns.includes("Plyometric") || has(e, /jumping-jack|mountain-climber|high-knees/)) return 1.5;
  if (has(e, /swing|snatch|clean|thruster|push-press/)) return 2.5;
  if (e.patterns.some((p) => p === "Mobility" || p === "Stretch")) return 4;
  return 3;
}

// ---------- Relations ----------

const DIFF_RANK = { beginner: 0, intermediate: 1, advanced: 2 } as const;

function overlap(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const sb = new Set(b);
  const common = a.filter((x) => sb.has(x)).length;
  return common / new Set([...a, ...b]).size;
}

function related(a: Exercise, b: Exercise): number {
  if (a.id === b.id || a.patterns[0] !== b.patterns[0]) return 0;
  const m = overlap(a.primaryMuscles, b.primaryMuscles);
  if (m < 0.5) return 0;
  return m + overlap(a.patterns, b.patterns) * 0.5;
}

/**
 * easier/harder: same main pattern, similar muscles, one difficulty step apart, equipment not more demanding.
 * alternatives: same main pattern, similar muscles, other equipment first (for when a device is busy).
 */
export function linkRelations(list: Exercise[]): Exercise[] {
  const sameEquipment = (a: Exercise, b: Exercise) => a.equipment.join() === b.equipment.join();
  const byScore = (base: Exercise, pool: Exercise[], extra: (c: Exercise) => number) =>
    pool
      .map((c) => ({ c, s: related(base, c) }))
      .filter((x) => x.s > 0)
      .sort((x, y) => y.s + extra(y.c) - (x.s + extra(x.c)) || x.c.id.localeCompare(y.c.id))
      .map((x) => x.c.id);

  return list.map((e) => {
    const rank = DIFF_RANK[e.difficulty];
    const sameKit = (c: Exercise) => (sameEquipment(e, c) || c.equipment[0] === "bodyweight" ? 0.3 : 0);
    // Progressions use the same kit (or none): an easier push-up is not a barbell bench press.
    const kit = (c: Exercise) => c.equipment.every((q) => q === "bodyweight" || e.equipment.includes(q));
    const easier = byScore(e, list.filter((c) => DIFF_RANK[c.difficulty] === rank - 1 && kit(c)), sameKit).slice(0, 2);
    const harder = byScore(e, list.filter((c) => DIFF_RANK[c.difficulty] === rank + 1 && kit(c)), sameKit).slice(0, 2);
    const alternatives = byScore(e, list, (c) => (sameEquipment(e, c) ? 0 : 0.4) + (c.difficulty === e.difficulty ? 0.2 : 0)).slice(0, 3);
    return { ...e, easier, harder, alternatives };
  });
}

// ---------- Assembly ----------

export interface BuildInput {
  movekit: { exercises: MovekitExercise[]; license: { name: string; url: string; attribution: string } };
  german: MovekitGerman;
  crosswalk: Crosswalk;
  fedb: FedbExercise[];
  selection: Selection;
  own: OwnExercise[];
  corrections: Record<string, Correction>;
}

const CONFIDENCE = ["exact", "alias", "close"];

function fedbFor(slug: string, crosswalk: Crosswalk, fedb: Map<string, FedbExercise>): FedbExercise | undefined {
  const matches = [...(crosswalk.byMovekitSlug[slug] ?? [])]
    .filter((m) => CONFIDENCE.includes(m.confidence))
    .sort((a, b) => CONFIDENCE.indexOf(a.confidence) - CONFIDENCE.indexOf(b.confidence) || a.legacyId.localeCompare(b.legacyId));
  for (const m of matches) {
    const hit = fedb.get(m.legacyId);
    if (hit) return hit;
  }
  return undefined;
}

function fedbFields(hit: FedbExercise | undefined): Pick<Exercise, "instructionsEn" | "imagesFedb"> & { source?: Exercise["source"][number] } {
  if (!hit) return {};
  return {
    instructionsEn: hit.instructions.length > 0 ? hit.instructions.slice(0, 15) : undefined,
    imagesFedb: hit.images.length > 0 ? hit.images.slice(0, 4) : undefined,
    source: { dataset: "free-exercise-db", id: hit.id, license: "Unlicense" },
  };
}

function withDerived(base: Omit<Exercise, "load" | "impact" | "noise" | "space" | "floor" | "measure" | "easier" | "harder" | "alternatives">, rule: RuleInput, given: Partial<Exercise> = {}): Exercise {
  const measure = given.measure ?? deriveMeasure(rule);
  return {
    ...base,
    load: given.load ?? deriveLoad(rule),
    impact: given.impact ?? deriveImpact(rule),
    noise: given.noise ?? deriveNoise(rule),
    space: given.space ?? deriveSpace(rule),
    floor: given.floor ?? deriveFloor(rule),
    measure,
    secondsPerRep: given.secondsPerRep ?? base.secondsPerRep ?? deriveSecondsPerRep(rule, measure),
    easier: [],
    harder: [],
    alternatives: [],
  };
}

function dropUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

export function selectMovekit(exercises: MovekitExercise[], selection: Selection): MovekitExercise[] {
  const allowed = new Set(selection.equipment);
  return exercises.filter(
    (x) =>
      !(x.slug in selection.exclude) &&
      (selection.include.includes(x.slug) || x.equipment.every((q) => allowed.has(q))),
  );
}

export function buildCatalog(input: BuildInput, sources: ExerciseCatalog["sources"]): ExerciseCatalog {
  const fedb = new Map(input.fedb.map((f) => [f.id, f]));
  const out: Exercise[] = [];

  for (const x of selectMovekit(input.movekit.exercises, input.selection)) {
    const de = input.german.exercises[x.slug];
    if (!de) throw new Error(`Keine deutsche Übersetzung für ${x.slug}`);
    const ps = [...new Set(x.movementPattern.map(mapPattern))];
    const equipment = normalizeEquipment(x.equipment.map(mapEquipmentName));
    const difficulty = mapDifficulty(x.difficulty);
    const f = fedbFields(input.corrections[x.slug]?.fedb === false ? undefined : fedbFor(x.slug, input.crosswalk, fedb));
    const base = dropUndefined({
      id: x.slug,
      nameDe: de.name,
      nameEn: x.name,
      aliases: [...new Set([...x.aliases, ...(de.aliases ?? [])])].filter((a) => a !== de.name && a !== x.name).slice(0, 20),
      patterns: ps,
      equipment,
      implements: x.implementsNeeded === 1 ? (1 as const) : x.implementsNeeded === 2 ? (2 as const) : undefined,
      difficulty,
      unilateral: x.isUnilateral,
      primaryMuscles: x.primaryMuscles.map(mapMuscle),
      secondaryMuscles: x.secondaryMuscles.map(mapMuscle),
      met: x.met ?? undefined,
      descriptionDe: de.description,
      instructionsEn: f.instructionsEn,
      imagesFedb: f.imagesFedb,
      reviewed: false,
      source: [
        { dataset: "movekit" as const, id: x.slug, license: input.movekit.license.name, url: x.url },
        ...(f.source ? [f.source] : []),
      ],
    });
    out.push(withDerived(base, { id: x.slug, nameEn: x.name, patterns: ps, equipment, difficulty, forceType: x.forceType, mechanic: x.mechanic }));
  }

  for (const o of input.own) {
    const { fedb: fedbId, easier, harder, alternatives, reviewed, ...rest } = o;
    const hit = fedbId ? fedb.get(fedbId) : undefined;
    if (fedbId && !hit) throw new Error(`${o.id}: Free-Exercise-DB-Eintrag ${fedbId} fehlt`);
    const f = fedbFields(hit);
    const equipment = normalizeEquipment(o.equipment);
    const base = dropUndefined({
      ...rest,
      equipment,
      aliases: o.aliases ?? [],
      secondaryMuscles: o.secondaryMuscles ?? [],
      instructionsEn: o.instructionsEn ?? f.instructionsEn,
      imagesFedb: o.imagesFedb ?? f.imagesFedb,
      reviewed: reviewed ?? false,
      source: [{ dataset: "own" as const, id: o.id, license: "eigen" }, ...(f.source ? [f.source] : [])],
    });
    const ex = withDerived(base, { id: o.id, nameEn: o.nameEn, patterns: o.patterns, equipment, difficulty: o.difficulty }, o);
    out.push(dropUndefined({ ...ex, easier: easier ?? [], harder: harder ?? [], alternatives: alternatives ?? [] }));
  }

  // Corrections that change base data must apply before relations are linked.
  const corrected = out.map((e) => applyCorrection(e, input.corrections[e.id], ["easier", "harder", "alternatives"]));
  const fixedLinks = new Set(input.own.filter((o) => o.easier || o.harder || o.alternatives).map((o) => o.id));
  const linked = linkRelations(corrected).map((e, i) => {
    const orig = corrected[i]!;
    if (!fixedLinks.has(e.id)) return e;
    return {
      ...e,
      easier: orig.easier.length ? orig.easier : e.easier,
      harder: orig.harder.length ? orig.harder : e.harder,
      alternatives: orig.alternatives.length ? orig.alternatives : e.alternatives,
    };
  });
  const final = linked.map((e) => applyCorrection(e, pickLinks(input.corrections[e.id]), []));

  for (const id of Object.keys(input.corrections)) {
    if (!final.some((e) => e.id === id)) throw new Error(`Korrektur für unbekannte Übung ${id}`);
  }

  final.sort((a, b) => a.id.localeCompare(b.id));
  return exerciseCatalogSchema.parse({
    v: 1,
    note: "Erzeugt mit `pnpm build:uebungen` aus data/quellen/ und data/uebungen/{auswahl,eigene,korrekturen}.json. Nicht von Hand ändern.",
    sources,
    exercises: final.map(orderKeys),
  });
}

function pickLinks(c: Correction | undefined): Correction | undefined {
  if (!c) return undefined;
  return dropUndefined({ easier: c.easier, harder: c.harder, alternatives: c.alternatives });
}

function applyCorrection(e: Exercise, c: Correction | undefined, skip: (keyof Correction)[]): Exercise {
  if (!c) return e;
  const { note: _note, fedb: _fedb, ...fields } = c;
  void _note;
  void _fedb;
  const patch = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v !== undefined && !skip.includes(k as keyof Correction)));
  const next = { ...e, ...patch } as Exercise;
  if (patch.equipment) next.equipment = normalizeEquipment(next.equipment);
  return next;
}

const KEY_ORDER = Object.keys(exerciseSchema.shape) as (keyof Exercise)[];

/** Stable key order, so the generated file diffs cleanly. */
function orderKeys(e: Exercise): Exercise {
  const o: Record<string, unknown> = {};
  for (const k of KEY_ORDER) if (e[k] !== undefined) o[k] = e[k];
  return o as Exercise;
}

// ---------- Reading the files (Node only) ----------

export const SOURCES: ExerciseCatalog["sources"] = [
  {
    dataset: "movekit",
    name: "MoveKit exercise-database",
    url: "https://github.com/movekit-dev/exercise-database",
    license: "CC BY 4.0",
    retrieved: "2026-12-16",
    attribution: "Exercise data by MoveKit (https://movekit.com), licensed under CC BY 4.0.",
  },
  {
    dataset: "free-exercise-db",
    name: "Free Exercise DB (yuhonas)",
    url: "https://github.com/yuhonas/free-exercise-db",
    license: "Unlicense",
    retrieved: "2026-12-16",
  },
  {
    dataset: "own",
    name: "Eigene Ergänzungen",
    url: "https://github.com/seb-nsu/Fitness_App/blob/main/data/uebungen/eigene.json",
    license: "eigen",
    retrieved: "2026-12-16",
  },
];

export async function readBuildInput(root: string): Promise<BuildInput> {
  const { readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const json = async (path: string): Promise<unknown> => JSON.parse(await readFile(join(root, path), "utf8"));
  const movekit = (await json("data/quellen/movekit/exercises.json")) as BuildInput["movekit"];
  return {
    movekit,
    german: (await json("data/quellen/movekit/i18n-de.json")) as MovekitGerman,
    crosswalk: (await json("data/quellen/movekit/crosswalk-free-exercise-db.json")) as Crosswalk,
    fedb: (await json("data/quellen/free-exercise-db/exercises.json")) as FedbExercise[],
    selection: selectionSchema.parse(await json("data/uebungen/auswahl.json")),
    own: ownExercisesSchema.parse(await json("data/uebungen/eigene.json")).exercises,
    corrections: correctionsSchema.parse(await json("data/uebungen/korrekturen.json")).corrections,
  };
}

export function serializeCatalog(catalog: ExerciseCatalog): string {
  return JSON.stringify(catalog, null, 2) + "\n";
}
