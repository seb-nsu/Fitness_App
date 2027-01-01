import { muscles, type Exercise, type Muscle } from "./exercise.ts";
import type { PackageDetails } from "./generator.ts";
import { workoutKinds, type Block, type Package, type Result } from "./schema.ts";
import type { GeneratorSettings, WorkoutKind } from "./settings.ts";
import type { HistoryEntry } from "./studio.ts";

// Statistics for the studio (Konzept-v3 Kap. 10). Pure functions over the history in the data folder.

const DAY = 86_400_000;

export interface StatsInput {
  entries: readonly HistoryEntry[];
  /** Packages by id (pakete/<id>.json): names, planned loads, block types. */
  packages: ReadonlyMap<string, Package>;
  /** Generator details by package id: catalogue ids per item. */
  details: ReadonlyMap<string, PackageDetails>;
  catalog: ReadonlyMap<string, Exercise>;
}

export function minutesOf(r: Result): number {
  return Math.max(0, Math.round((Date.parse(r.finished) - Date.parse(r.started)) / 60_000));
}

/** Local calendar day yyyy-mm-dd of an ISO timestamp (the browser's time zone). */
export function dayOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function within(entries: readonly HistoryEntry[], days: number, now: Date): HistoryEntry[] {
  const since = now.getTime() - days * DAY;
  return entries.filter((e) => {
    const t = Date.parse(e.result.finished);
    return t >= since && t <= now.getTime() + DAY;
  });
}

// ---------- Overview ----------

export interface Summary {
  count: number;
  minutes: number;
  avgRpe?: number;
  perKind: Record<WorkoutKind | "unknown", number>;
  perLocation: { loc: string; count: number }[];
}

export function summary(entries: readonly HistoryEntry[], days: number, now: Date): Summary {
  const list = within(entries, days, now);
  const perKind = Object.fromEntries([...workoutKinds, "unknown"].map((k) => [k, 0])) as Summary["perKind"];
  const locs = new Map<string, number>();
  let rpeSum = 0;
  let rpeN = 0;
  for (const e of list) {
    perKind[e.workout?.kind ?? "unknown"]++;
    const loc = e.workout?.loc ?? "unbekannt";
    locs.set(loc, (locs.get(loc) ?? 0) + 1);
    if (e.result.rpe !== undefined) {
      rpeSum += e.result.rpe;
      rpeN++;
    }
  }
  return {
    count: list.length,
    minutes: list.reduce((s, e) => s + minutesOf(e.result), 0),
    ...(rpeN ? { avgRpe: Math.round((rpeSum / rpeN) * 10) / 10 } : {}),
    perKind,
    perLocation: [...locs].map(([loc, count]) => ({ loc, count })).sort((a, b) => b.count - a.count || a.loc.localeCompare(b.loc)),
  };
}

export interface CalendarDay {
  date: string;
  count: number;
  minutes: number;
}

/** The last `weeks` full weeks up to today, Monday first, oldest first. */
export function calendar(entries: readonly HistoryEntry[], weeks: number, now: Date): CalendarDay[] {
  const byDay = new Map<string, CalendarDay>();
  for (const e of entries) {
    const date = dayOf(e.result.finished);
    const d = byDay.get(date) ?? { date, count: 0, minutes: 0 };
    d.count++;
    d.minutes += minutesOf(e.result);
    byDay.set(date, d);
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const mondayOffset = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(today.getDate() - mondayOffset - (weeks - 1) * 7);
  const out: CalendarDay[] = [];
  for (const d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    const date = dayOf(d.toISOString());
    out.push(byDay.get(date) ?? { date, count: 0, minutes: 0 });
  }
  return out;
}

export interface MixRow {
  kind: WorkoutKind;
  actual: number;
  target: number;
}

/** Share per kind within the generator's history window, against the target mix (both in %). */
export function mixActualVsTarget(entries: readonly HistoryEntry[], settings: GeneratorSettings, now: Date): MixRow[] {
  const list = within(entries, settings.historyDays, now).filter((e) => e.workout?.kind);
  const targetTotal = workoutKinds.reduce((s, k) => s + settings.targetMix[k], 0) || 1;
  return workoutKinds
    .map((kind) => ({
      kind,
      actual: list.length ? Math.round((list.filter((e) => e.workout!.kind === kind).length / list.length) * 100) : 0,
      target: Math.round((settings.targetMix[kind] / targetTotal) * 100),
    }))
    .filter((r) => r.actual > 0 || r.target > 0);
}

// ---------- Exercises as done ----------

export interface Performed {
  finished: string;
  resultId: string;
  /** Catalogue id, if the package came from the generator. */
  exerciseId?: string;
  name: string;
  kg?: number;
  reps?: number[];
  /** Name of the planned exercise if an alternative was used. */
  swappedFrom?: string;
  /** Planned reps (for progression). */
  plannedReps?: number;
  block: Block["t"];
}

/** Every main exercise of every training (warm-up and cool-down left out), with load and reps as done. */
export function performedExercises(input: StatsInput): Performed[] {
  const out: Performed[] = [];
  for (const e of input.entries) {
    const r = e.result;
    const workout = input.packages.get(r.packageId)?.w.find((w) => w.id === r.workoutId);
    if (!workout) continue;
    const refs = input.details.get(r.packageId)?.workouts.find((w) => w.id === r.workoutId)?.items ?? [];
    workout.b.forEach((b, bi) => {
      if (b.t === "warmup" || b.t === "cooldown") return;
      b.x.forEach((item, ii) => {
        const done = r.items.find((x) => x.block === bi && x.item === ii);
        const ref = refs.find((x) => x.block === bi && x.item === ii);
        const alt = done?.swappedTo !== undefined ? item.alt?.[done.swappedTo] : undefined;
        const shown = alt ?? item;
        const exerciseId = alt ? ref?.alt[done!.swappedTo!] : ref?.id;
        const kg = done?.kg ?? shown.kg;
        out.push({
          finished: r.finished,
          resultId: r.id,
          ...(exerciseId ? { exerciseId } : {}),
          name: shown.n,
          ...(kg !== undefined ? { kg } : {}),
          ...(done?.reps?.length ? { reps: done.reps } : {}),
          ...(alt ? { swappedFrom: item.n } : {}),
          ...(shown.r !== undefined ? { plannedReps: shown.r } : {}),
          block: b.t,
        });
      });
    });
  }
  return out.sort((a, b) => a.finished.localeCompare(b.finished));
}

/** Estimated one-rep max (Epley), only for 1–12 reps; no max testing needed. One rep is the max itself. */
export function estimated1rm(kg: number, reps: number): number | undefined {
  if (!(kg > 0) || reps < 1 || reps > 12) return undefined;
  if (reps === 1) return kg;
  return Math.round(kg * (1 + reps / 30) * 10) / 10;
}

export interface ProgressPoint {
  finished: string;
  /** Missing for exercises without a load: progress is then the reps. */
  kg?: number;
  bestReps?: number;
  e1rm?: number;
}

export interface ExerciseProgress {
  key: string;
  name: string;
  /** What the chart shows: the load, or the best reps if the exercise was never done with one. */
  unit: "kg" | "reps";
  points: ProgressPoint[];
  maxKg: number;
  maxReps: number;
  bestE1rm?: number;
}

const progressKey = (p: Performed) => p.exerciseId ?? `name:${p.name}`;
const bestRepsOf = (p: Performed) => (p.reps?.length ? Math.max(...p.reps) : undefined);

/** History per exercise (by catalogue id, otherwise by name): loads, or reps where there is no load. */
export function exerciseProgress(performed: readonly Performed[]): ExerciseProgress[] {
  const map = new Map<string, ExerciseProgress>();
  const loaded = new Set(performed.filter((p) => p.kg !== undefined).map(progressKey));
  for (const p of performed) {
    const key = progressKey(p);
    const unit = loaded.has(key) ? "kg" : "reps";
    const bestReps = bestRepsOf(p);
    if (unit === "kg" ? p.kg === undefined : !bestReps) continue;
    const g: ExerciseProgress = map.get(key) ?? { key, name: p.name, unit, points: [], maxKg: 0, maxReps: 0 };
    const e1rm = p.kg !== undefined && bestReps !== undefined ? estimated1rm(p.kg, bestReps) : undefined;
    g.points.push({ finished: p.finished, ...(p.kg !== undefined ? { kg: p.kg } : {}), ...(bestReps !== undefined ? { bestReps } : {}), ...(e1rm !== undefined ? { e1rm } : {}) });
    g.maxKg = Math.max(g.maxKg, p.kg ?? 0);
    g.maxReps = Math.max(g.maxReps, bestReps ?? 0);
    if (e1rm !== undefined) g.bestE1rm = Math.max(g.bestE1rm ?? 0, e1rm);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name, "de"));
}

export interface PersonalBest {
  resultId: string;
  name: string;
  kg?: number;
  reps: number;
  /** The best performance before. */
  before: { kg?: number; reps: number };
}

/** 1 = a is better, -1 = b is better, 0 = equal or not comparable (few heavy reps against many light ones). */
function comparePerformance(a: { kg?: number; reps: number }, b: { kg?: number; reps: number }): number {
  const [ka, kb] = [a.kg ?? 0, b.kg ?? 0];
  if (ka === kb) return Math.sign(a.reps - b.reps);
  const [ea, eb] = [estimated1rm(ka, a.reps), estimated1rm(kb, b.reps)];
  if (ea !== undefined && eb !== undefined) return Math.sign(ea - eb);
  if (ka > kb && a.reps >= b.reps) return 1;
  if (kb > ka && b.reps >= a.reps) return -1;
  return 0;
}

/**
 * New personal bests in the given results, each against everything done before it. Needs logged reps; the very
 * first time is no best, and a result that arrives late is only compared with what came before it.
 */
export function newBests(performed: readonly Performed[], resultIds: ReadonlySet<string>): PersonalBest[] {
  const out: PersonalBest[] = [];
  const done = new Map<string, { kg?: number; reps: number }[]>();
  for (const p of [...performed].sort((a, b) => a.finished.localeCompare(b.finished))) {
    const reps = bestRepsOf(p);
    if (!reps) continue;
    const now = { ...(p.kg !== undefined ? { kg: p.kg } : {}), reps };
    const earlier = done.get(progressKey(p)) ?? [];
    if (resultIds.has(p.resultId) && earlier.length > 0 && earlier.every((e) => comparePerformance(now, e) > 0)) {
      const before = earlier.reduce((best, e) => (comparePerformance(e, best) > 0 ? e : best));
      out.push({ resultId: p.resultId, name: p.name, ...now, before });
    }
    done.set(progressKey(p), [...earlier, now]);
  }
  return out;
}

// ---------- Workout records ----------

export interface WorkoutRecord {
  name: string;
  kind?: WorkoutKind;
  times: number;
  best?: { text: string; finished: string };
  last: string;
}

function scoreValue(r: Result): { better: (other: number) => boolean; value: number; text: string } | undefined {
  const s = r.score;
  if (!s) return undefined;
  if (s.timeSec !== undefined) {
    const m = Math.floor(s.timeSec / 60);
    return { value: s.timeSec, better: (o) => s.timeSec! < o, text: `${m}:${String(s.timeSec % 60).padStart(2, "0")}` };
  }
  if (s.rounds !== undefined || s.reps !== undefined) {
    const v = (s.rounds ?? 0) * 1000 + (s.reps ?? 0);
    const text = s.rounds !== undefined ? `${s.rounds} Runden${s.reps ? ` + ${s.reps}` : ""}` : `${s.reps} Wdh.`;
    return { value: v, better: (o) => v > o, text };
  }
  return undefined;
}

/** Per workout name: how often, best score (fastest For Time, most AMRAP rounds). */
export function workoutRecords(entries: readonly HistoryEntry[]): WorkoutRecord[] {
  const map = new Map<string, WorkoutRecord & { bestValue?: number }>();
  for (const e of [...entries].sort((a, b) => a.result.finished.localeCompare(b.result.finished))) {
    const name = e.workout?.name;
    if (!name) continue;
    const rec = map.get(name) ?? { name, ...(e.workout?.kind ? { kind: e.workout.kind } : {}), times: 0, last: e.result.finished };
    rec.times++;
    rec.last = e.result.finished;
    const sv = scoreValue(e.result);
    if (sv && (rec.bestValue === undefined || sv.better(rec.bestValue))) {
      rec.bestValue = sv.value;
      rec.best = { text: sv.text, finished: e.result.finished };
    }
    map.set(name, rec);
  }
  return [...map.values()]
    .map(({ bestValue: _bestValue, ...r }) => r)
    .sort((a, b) => b.times - a.times || b.last.localeCompare(a.last));
}

// ---------- Muscles and alternatives ----------

/** Work per muscle in the last `days` days: sets (or 1 per exercise without set log), secondary muscles count half. */
export function muscleVolume(performed: readonly Performed[], catalog: ReadonlyMap<string, Exercise>, days: number, now: Date): { muscle: Muscle; sets: number }[] {
  const since = now.getTime() - days * DAY;
  const sum = new Map<Muscle, number>(muscles.map((m) => [m, 0]));
  for (const p of performed) {
    if (Date.parse(p.finished) < since || !p.exerciseId) continue;
    const ex = catalog.get(p.exerciseId);
    if (!ex) continue;
    const sets = p.reps?.length || 1;
    for (const m of ex.primaryMuscles) sum.set(m, sum.get(m)! + sets);
    for (const m of ex.secondaryMuscles) sum.set(m, sum.get(m)! + sets / 2);
  }
  return [...sum]
    .map(([muscle, sets]) => ({ muscle, sets }))
    .filter((m) => m.sets > 0)
    .sort((a, b) => b.sets - a.sets);
}

/** Which planned exercises were swapped most often (shows equipment that is often busy). */
export function swapUsage(performed: readonly Performed[]): { planned: string; times: number; used: string[] }[] {
  const map = new Map<string, { planned: string; times: number; used: Set<string> }>();
  for (const p of performed) {
    if (!p.swappedFrom) continue;
    const g = map.get(p.swappedFrom) ?? { planned: p.swappedFrom, times: 0, used: new Set() };
    g.times++;
    g.used.add(p.name);
    map.set(p.swappedFrom, g);
  }
  return [...map.values()].map((g) => ({ planned: g.planned, times: g.times, used: [...g.used] })).sort((a, b) => b.times - a.times);
}
