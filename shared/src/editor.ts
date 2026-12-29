import type { Exercise, Pattern } from "./exercise.ts";
import { itemFor, safetyCounters, type GeneratedWorkout, type ItemEnv, type ItemRef } from "./generator.ts";
import { packageWorkoutSchema, type Block, type Item } from "./schema.ts";
import type { GeneratorSettings, WorkoutKind } from "./settings.ts";

// Workout editor (v1.1): edit a generated workout or build one by hand. The editable form keeps the
// catalogue id next to each item, so the details file (history, statistics, progression) stays right.

export interface EditItem {
  exerciseId?: string;
  alt: string[];
  item: Item;
}
export interface EditBlock extends Omit<Block, "x"> {
  x: EditItem[];
}
export interface EditWorkout {
  name: string;
  kind: WorkoutKind;
  min: number;
  load: 1 | 2 | 3;
  best?: string;
  b: EditBlock[];
}

export function toEditable(w: GeneratedWorkout): EditWorkout {
  const { b, ...rest } = w.workout;
  return {
    ...structuredClone(rest),
    b: b.map((block, bi) => ({
      ...structuredClone({ ...block, x: undefined }),
      x: block.x.map((item, ii) => {
        const ref = w.refs.find((r) => r.block === bi && r.item === ii);
        return { ...(ref ? { exerciseId: ref.id } : {}), alt: ref?.alt ?? [], item: structuredClone(item) };
      }),
    })),
  };
}

export function emptyWorkout(kind: WorkoutKind = "metcon"): EditWorkout {
  return { name: "Eigenes Workout", kind, min: 30, load: 2, b: [{ t: "metcon", fmt: "amrap", cap: 20, x: [] }] };
}

/** A new item for an exercise from the catalogue (default dose, alternatives at the location). */
export function editItem(env: ItemEnv, ex: Exercise, amounts?: Parameters<typeof itemFor>[2]): EditItem {
  const { item, alt } = itemFor(env, ex, amounts);
  return { exerciseId: ex.id, alt, item };
}

export interface EditCheck {
  workout?: GeneratedWorkout;
  /** Blocking: the workout would not be a valid package entry. */
  errors: string[];
  /** Not blocking: safety limits, exercises not possible at the location. */
  warnings: string[];
}

const FIELD: Record<string, string> = { name: "Name", min: "Dauer", b: "Blöcke", x: "Übungen", n: "Übungsname", cap: "Zeitlimit", rounds: "Runden" };

/** Checks an edited workout and turns it back into a generated workout (with refs for the details file). */
export function fromEditable(
  e: EditWorkout,
  env: { catalog: ReadonlyMap<string, Exercise>; settings: GeneratorSettings; usable?: ReadonlySet<string> },
  reasons: string[] = [],
): EditCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const blocks = e.b.filter((b) => b.x.length > 0);
  if (blocks.length < e.b.length) warnings.push("Leere Blöcke werden weggelassen.");
  const candidate = {
    id: "edit",
    name: e.name.trim(),
    kind: e.kind,
    min: e.min,
    load: e.load,
    ...(e.best ? { best: e.best } : {}),
    b: blocks.map((b) => {
      const { x, ...rest } = b;
      const clean = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && !(typeof v === "number" && Number.isNaN(v))));
      return { ...clean, x: x.map((i) => i.item) };
    }),
  };
  const parsed = packageWorkoutSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 6)) {
      const where = issue.path.map((p) => (typeof p === "number" ? `#${p + 1}` : (FIELD[String(p)] ?? String(p)))).join(" › ");
      const missing = issue.code === "too_small" && (issue.origin === "string" || issue.origin === "array");
      errors.push(`${where || "Workout"}: ${missing ? "fehlt noch" : issue.message}`);
    }
    return { errors, warnings };
  }
  const refs: ItemRef[] = [];
  const patterns = new Set<Pattern>();
  blocks.forEach((b, bi) => {
    const main = b.t === "metcon" || b.t === "strength";
    const exercises: Exercise[] = [];
    b.x.forEach((it, ii) => {
      if (!it.exerciseId) return;
      refs.push({ block: bi, item: ii, id: it.exerciseId, alt: it.alt.slice(0, 2) });
      const ex = env.catalog.get(it.exerciseId);
      if (!ex) return;
      if (env.usable && !env.usable.has(ex.id)) warnings.push(`${it.item.n}: geht an diesem Ort laut Profil nicht (Equipment, Bedingungen oder Vorliebe).`);
      if (main) {
        exercises.push(ex);
        patterns.add(ex.patterns[0]!);
      }
    });
    if (main) {
      const c = safetyCounters(exercises);
      const s = env.settings.safety;
      if (c.jumps > s.maxJumpExercises) warnings.push(`Block ${bi + 1}: ${c.jumps} Übungen mit Sprüngen (Grenze ${s.maxJumpExercises}).`);
      if (c.loadedHinges > s.maxLoadedHinges) warnings.push(`Block ${bi + 1}: ${c.loadedHinges}× Hüftscharnier mit Gewicht (Grenze ${s.maxLoadedHinges}).`);
      if (c.overhead > s.maxOverhead) warnings.push(`Block ${bi + 1}: ${c.overhead} Überkopf-Übungen (Grenze ${s.maxOverhead}).`);
    }
    for (const it of b.x) if (b.fmt === "sets" && it.item.r !== undefined && it.item.r < 5) warnings.push(`${it.item.n}: unter 5 Wdh. – kein Maximaltest vorgesehen.`);
  });
  const { id: _id, ...workout } = parsed.data;
  const fmt = workout.b.find((b) => b.t === "metcon")?.fmt;
  const format = fmt === "amrap" || fmt === "emom" || fmt === "fortime" ? fmt : undefined;
  return { workout: { workout, refs, patterns: [...patterns], reasons, ...(format ? { format } : {}) }, errors, warnings };
}

/** Moves an element within an array (editor buttons ↑ ↓). */
export function move<T>(list: readonly T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return [...list];
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x!);
  return out;
}
