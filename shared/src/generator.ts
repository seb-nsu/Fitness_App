import { z } from "./zod.ts";
import { EXERCISE_ID, patternLabels, patterns, type Exercise, type Pattern } from "./exercise.ts";
import { WEIGHTED_EQUIPMENT, availableExercises, weightsFor, type Location, type PreferencesFile } from "./profile.ts";
import { packageSchema, workoutKinds, type Block, type Item, type Package, type PackageWorkout } from "./schema.ts";
import { formatLabels, scaleMix, type GeneratorFormat, type GeneratorSettings, type WorkoutKind } from "./settings.ts";
import { nextStep, type LastPerformance } from "./progression.ts";

// Rule-based workout generator (Konzept-v3 Kap. 6). No AI, reproducible with a seed:
//   location → available exercises → history → package plan (kinds, formats) → per workout: patterns,
//   reps and loads from the available weights → duration fitted to the time window → safety rules →
//   alternatives per exercise → reasons.
// Reasons and exercise ids go into a details file in the data folder, never into the package
// (they may mention complaints).

// ---------- Random numbers (seeded) ----------

export type Rng = () => number;

/** Deterministic random numbers in [0, 1) from a text seed (FNV-1a hash + mulberry32). */
export function seededRng(seed: string): Rng {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Short readable seed, e.g. "k3f9q2". */
export function newSeed(rng: Rng = Math.random): string {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(rng() * chars.length)];
  return s;
}

function pickWeighted<T>(items: readonly T[], weight: (t: T) => number, rng: Rng): T | undefined {
  let total = 0;
  for (const it of items) total += Math.max(0, weight(it));
  if (total <= 0) return undefined;
  let r = rng() * total;
  for (const it of items) {
    r -= Math.max(0, weight(it));
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

// ---------- Exercise classification ----------

const LOWER: readonly Pattern[] = ["Squat", "Lunge", "Hinge"];
const OVERHEAD = /overhead|shoulder-press|military|push-press|jerk|snatch|thruster|handstand|pike-push|arnold|z-press|wall-walk|devil-press/;

export function isLower(ex: Exercise): boolean {
  return ex.patterns.some((p) => LOWER.includes(p));
}
export function isOverhead(ex: Exercise): boolean {
  return OVERHEAD.test(ex.id);
}
export function isLoaded(ex: Exercise): boolean {
  return ex.equipment.some((k) => WEIGHTED_EQUIPMENT.includes(k));
}
export function isLoadedHinge(ex: Exercise): boolean {
  return ex.patterns.includes("Hinge") && isLoaded(ex);
}
export function isJump(ex: Exercise): boolean {
  return ex.impact;
}
function isMachineCardio(ex: Exercise): boolean {
  return ex.equipment.includes("rower") || ex.equipment.includes("treadmill") || ex.equipment.includes("bicycle");
}
/** Bodyweight workouts: no weights and no machines. */
const BODYWEIGHT_OK = new Set(["bodyweight", "chair", "wall", "towel", "slider", "band", "pull-up-bar", "dip-bars", "suspension-straps", "box", "jump-rope"]);
function isBodyweightish(ex: Exercise): boolean {
  return ex.equipment.every((k) => BODYWEIGHT_OK.has(k));
}

type Slot = "lower" | "push" | "pull" | "core" | "cardio" | "mobility" | "stretch";

const SLOT_PATTERNS: Record<Slot, readonly Pattern[]> = {
  lower: ["Squat", "Lunge", "Hinge"],
  push: ["Push"],
  pull: ["Pull"],
  core: ["Core", "Rotation", "Carry"],
  cardio: ["Cardio", "Plyometric"],
  mobility: ["Mobility"],
  stretch: ["Stretch", "Mobility"],
};

function fitsSlot(ex: Exercise, slot: Slot): boolean {
  const first = ex.patterns[0]!;
  // Main pattern decides, so a burpee (Plyometric, Push) counts as cardio, not as push.
  if (slot === "stretch") return ex.patterns.some((p) => SLOT_PATTERNS.stretch.includes(p));
  return SLOT_PATTERNS[slot].includes(first);
}

// ---------- History ----------

/** One past training, reduced to what the generator needs. Built by historyFacts(). */
export interface HistoryFact {
  finished: string;
  kind?: WorkoutKind;
  load?: 1 | 2 | 3;
  rpe?: number;
  patterns: Pattern[];
  complaint?: string;
}

const COMPLAINT_PATTERNS: [RegExp, Pattern[]][] = [
  [/knie/i, ["Squat", "Lunge", "Plyometric"]],
  [/r(ü|ue)cken|lws|bandscheibe|kreuz|ischias/i, ["Hinge", "Rotation"]],
  [/schulter/i, ["Push", "Pull"]],
  [/ell(en)?bogen/i, ["Push", "Pull"]],
  [/handgelenk|hand/i, ["Push"]],
  [/h(ü|ue)fte|leiste/i, ["Hinge", "Lunge", "Squat", "HipAbduction"]],
  [/sprunggelenk|kn(ö|oe)chel|fu(ß|ss)|achilles|wade/i, ["Plyometric", "Cardio", "Lunge"]],
  [/nacken|hals/i, ["Pull", "Push"]],
];

/** Patterns a complaint text points to, e.g. "Knie links" → Squat, Lunge, Plyometric. */
export function complaintPatterns(area: string): Pattern[] {
  const out = new Set<Pattern>();
  for (const [re, ps] of COMPLAINT_PATTERNS) if (re.test(area)) ps.forEach((p) => out.add(p));
  return [...out];
}

const DAY = 86_400_000;

export interface HistoryAnalysis {
  /** Trainings per kind within historyDays. */
  kindCounts: Record<WorkoutKind, number>;
  total: number;
  /** Days since the last heavy training with leg work, if within heavyDayRecoveryDays. */
  heavyLegsDaysAgo?: number;
  /** Patterns lowered because of complaints, with the reported area. */
  complaints: { area: string; daysAgo: number; patterns: Pattern[] }[];
  /** Main patterns trained least within the window (only with enough data). */
  neglected: Pattern[];
}

const MAIN_PATTERNS: readonly Pattern[] = ["Squat", "Hinge", "Lunge", "Push", "Pull", "Core", "Cardio"];

export function analyzeHistory(facts: readonly HistoryFact[], settings: GeneratorSettings, now: Date): HistoryAnalysis {
  const kindCounts = Object.fromEntries(workoutKinds.map((k) => [k, 0])) as Record<WorkoutKind, number>;
  const out: HistoryAnalysis = { kindCounts, total: 0, complaints: [], neglected: [] };
  const patternCounts = new Map<Pattern, number>(MAIN_PATTERNS.map((p) => [p, 0]));
  let withPatterns = 0;
  for (const f of facts) {
    const age = (now.getTime() - Date.parse(f.finished)) / DAY;
    if (!(age >= 0) || age > settings.historyDays) continue;
    if (f.kind) {
      kindCounts[f.kind]++;
      out.total++;
    }
    if (f.patterns.length > 0) withPatterns++;
    for (const p of new Set(f.patterns)) if (patternCounts.has(p)) patternCounts.set(p, patternCounts.get(p)! + 1);
    const heavy = f.kind === "strength" || f.load === 3 || (f.rpe ?? 0) >= 8;
    const legs = f.patterns.length === 0 ? f.kind === "strength" : f.patterns.some((p) => LOWER.includes(p));
    if (heavy && legs && age <= settings.safety.heavyDayRecoveryDays) {
      const days = Math.floor(age);
      if (out.heavyLegsDaysAgo === undefined || days < out.heavyLegsDaysAgo) out.heavyLegsDaysAgo = days;
    }
    if (f.complaint && age <= settings.safety.complaintDays) {
      out.complaints.push({ area: f.complaint, daysAgo: Math.floor(age), patterns: complaintPatterns(f.complaint) });
    }
  }
  if (withPatterns >= 3) {
    const max = Math.max(...patternCounts.values());
    out.neglected = MAIN_PATTERNS.filter((p) => patternCounts.get(p)! <= Math.floor(max / 4));
  }
  return out;
}

// ---------- Package plan ----------

export interface PlanSlot {
  kind: WorkoutKind;
  /** Why this kind: from the standard mix, or moved by the history. */
  reason: string;
}

const KIND_LABEL: Record<WorkoutKind, string> = {
  metcon: "Metcon",
  strength: "Kraft",
  bodyweight: "Bodyweight",
  hybrid: "Hybrid",
  easy: "Locker",
};
export const kindLabels = KIND_LABEL;

/** Distributes kinds over the package: standard mix, then up to maxShift slots towards the target mix. */
export function planKinds(size: number, settings: GeneratorSettings, history: HistoryAnalysis): PlanSlot[] {
  const counts = scaleMix(settings.mix, size);
  const moved = new Map<WorkoutKind, string>();
  const targetTotal = workoutKinds.reduce((s, k) => s + settings.targetMix[k], 0);
  if (settings.balanceWithHistory && history.total >= 3 && targetTotal > 0) {
    const after = history.total + size;
    for (let i = 0; i < settings.maxShift; i++) {
      const gap = (k: WorkoutKind) => (settings.targetMix[k] / targetTotal) * after - (history.kindCounts[k] + counts[k]);
      const need = [...workoutKinds].filter((k) => settings.targetMix[k] > 0).sort((a, b) => gap(b) - gap(a))[0];
      const give = [...workoutKinds].filter((k) => counts[k] > 1 || (counts[k] === 1 && settings.mix[k] === 0)).sort((a, b) => gap(a) - gap(b))[0];
      if (!need || !give || need === give || gap(need) - gap(give) < 1.5) break;
      counts[need]++;
      counts[give]--;
      const pct = Math.round((history.kindCounts[need] / history.total) * 100);
      moved.set(need, `${KIND_LABEL[need]} kam in den letzten ${settings.historyDays} Tagen zu kurz (${pct} % statt ${Math.round((settings.targetMix[need] / targetTotal) * 100)} %)`);
    }
  }
  const slots: PlanSlot[] = [];
  for (const kind of workoutKinds) {
    for (let i = 0; i < counts[kind]; i++) {
      const reason = i === counts[kind] - 1 && moved.has(kind) ? moved.get(kind)! : `Standard-Mix: ${counts[kind]}× ${KIND_LABEL[kind]}`;
      slots.push({ kind, reason });
    }
  }
  // Metcon first, then strength, bodyweight, hybrid, easy (as in Konzept-v3 3.4).
  const order: WorkoutKind[] = ["metcon", "strength", "bodyweight", "hybrid", "easy"];
  return slots.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

// ---------- Generator ----------

export interface GeneratorInput {
  catalog: readonly Exercise[];
  location: Location;
  prefs: PreferencesFile["exercises"];
  window: [number, number];
  size: number;
  settings: GeneratorSettings;
  history: readonly HistoryFact[];
  now: Date;
  seed: string;
  /** Last performance per exercise id, for progression (optional). */
  progression?: ReadonlyMap<string, LastPerformance>;
}

/** One item of a generated workout with its catalogue ids (for the details file). */
export interface ItemRef {
  block: number;
  item: number;
  id: string;
  alt: string[];
}

export interface GeneratedWorkout {
  workout: Omit<PackageWorkout, "id">;
  refs: ItemRef[];
  patterns: Pattern[];
  reasons: string[];
  format?: GeneratorFormat;
}

export interface GeneratedPackage {
  seed: string;
  window: [number, number];
  locationId: string;
  workouts: GeneratedWorkout[];
  /** Hints for the user, e.g. missing weights. Never in the package. */
  warnings: string[];
  history: HistoryAnalysis;
}

interface Pool {
  all: Exercise[];
  weight: Map<string, number>;
  byId: Map<string, Exercise>;
}

interface Ctx {
  input: GeneratorInput;
  pool: Pool;
  history: HistoryAnalysis;
  /** How often an exercise is already used in the package. */
  used: Map<string, number>;
  /** Patterns already used in the package (main blocks). */
  patternUse: Map<Pattern, number>;
}

function buildPool(input: GeneratorInput): { pool: Pool; warnings: string[] } {
  const warnings: string[] = [];
  const s = input.settings.safety;
  const list = availableExercises(input.catalog, input.location, input.prefs).filter(({ exercise: ex }) => {
    if (s.advancedOnlyIfMastered && ex.difficulty === "advanced" && !input.prefs[ex.id]?.mastered) return false;
    return true;
  });
  const missingWeights = new Set<string>();
  for (const e of input.location.equipment) {
    if (WEIGHTED_EQUIPMENT.includes(e.key) && (e.weightsKg ?? []).length === 0) missingWeights.add(e.key);
  }
  if (missingWeights.size > 0) {
    const names = [...missingWeights].map((k) => ({ dumbbell: "Kurzhanteln", kettlebell: "Kettlebell" })[k as "dumbbell"] ?? k);
    warnings.push(`${input.location.name}: Gewichte für ${names.join(", ")} fehlen noch (unter „Orte“ eintragen). Diese Übungen bekommen keinen kg-Vorschlag.`);
  }
  return {
    pool: {
      all: list.map((l) => l.exercise),
      weight: new Map(list.map((l) => [l.exercise.id, l.weight])),
      byId: new Map(input.catalog.map((e) => [e.id, e])),
    },
    warnings,
  };
}

interface Counters {
  jumps: number;
  loadedHinges: number;
  overhead: number;
}

/** Safety limits per workout (Konzept-v3 Kap. 6). */
export function safetyCounters(list: readonly Exercise[]): Counters {
  return {
    jumps: list.filter(isJump).length,
    loadedHinges: list.filter(isLoadedHinge).length,
    overhead: list.filter(isOverhead).length,
  };
}

function allowedBySafety(ex: Exercise, chosen: readonly Exercise[], settings: GeneratorSettings): boolean {
  const c = safetyCounters([...chosen, ex]);
  const s = settings.safety;
  return c.jumps <= s.maxJumpExercises && c.loadedHinges <= s.maxLoadedHinges && c.overhead <= s.maxOverhead;
}

interface PickOptions {
  slot: Slot;
  kind: WorkoutKind;
  chosen: Exercise[];
  filter?: (ex: Exercise) => boolean;
  prefer?: (ex: Exercise) => number;
}

function pickExercise(ctx: Ctx, o: PickOptions, rng: Rng): Exercise | undefined {
  const { history, input } = ctx;
  const candidates = ctx.pool.all.filter(
    (ex) =>
      fitsSlot(ex, o.slot) &&
      !o.chosen.some((c) => c.id === ex.id) &&
      (o.filter ? o.filter(ex) : true) &&
      allowedBySafety(ex, o.chosen, input.settings),
  );
  return pickWeighted(
    candidates,
    (ex) => {
      let w = ctx.pool.weight.get(ex.id) ?? 1;
      w *= Math.pow(0.2, ctx.used.get(ex.id) ?? 0);
      if (ex.patterns.some((p) => history.neglected.includes(p))) w *= 1.6;
      if (history.heavyLegsDaysAgo !== undefined && isLower(ex)) w *= 0.4;
      for (const c of history.complaints) if (ex.patterns.some((p) => c.patterns.includes(p))) w *= 0.1;
      // Spread patterns over the package.
      w *= 1 / (1 + 0.8 * (ctx.patternUse.get(ex.patterns[0]!) ?? 0));
      if (o.prefer) w *= o.prefer(ex);
      return w;
    },
    rng,
  );
}

// ---------- Dosing ----------

const TRANSITION_SEC = 10;
const REST_BETWEEN_SETS_SEC = 75;

function secPerRep(ex: Exercise): number {
  return ex.secondsPerRep ?? 3;
}

/** Speed in metres per second for distance work. */
function metresPerSec(ex: Exercise): number {
  return ex.equipment.includes("rower") ? 4 : 3.3;
}

function roundReps(n: number): number {
  if (n <= 10) return Math.max(3, Math.round(n));
  return Math.round(n / 2) * 2 > 20 ? Math.round(n / 5) * 5 : Math.round(n / 2) * 2;
}

/** Picks a load from the available weights. share 0 = lightest, 1 = heaviest. */
function pickKg(weights: readonly number[], share: number): number | undefined {
  if (weights.length === 0) return undefined;
  return weights[Math.min(weights.length - 1, Math.max(0, Math.round((weights.length - 1) * share)))];
}

const START_HINT = "Gewicht wählen, mit dem 8 saubere Wdh. gehen";

/**
 * Cautious load for an exercise without a result so far. Not "the heaviest available": with a full rack that
 * would be 100 kg on the first bench press. The phone lets you change it, and the next package builds on the result.
 */
export function startKg(ex: Exercise, weights: readonly number[]): number | undefined {
  const small = isOverhead(ex) || ex.patterns.includes("Isolation");
  const limit = ex.equipment.includes("barbell")
    ? small || !isLower(ex) ? 20 : 40
    : (small ? 8 : isLower(ex) ? 16 : 12) / (ex.implements === 2 && isLower(ex) ? 1.6 : 1);
  return [...weights].reverse().find((w) => w <= limit) ?? weights[0];
}

interface Dose {
  item: Item;
  seconds: number;
}

export function itemName(ex: Exercise): string {
  return ex.nameDe.length <= 80 ? ex.nameDe : `${ex.nameDe.slice(0, 79)}…`;
}

export function itemCue(ex: Exercise, extra?: string): string | undefined {
  const parts = [ex.unilateral ? "je Seite" : "", extra ?? "", ex.cueDe ?? ""].filter(Boolean);
  const cue = parts.join(" · ");
  return cue ? cue.slice(0, 200) : undefined;
}

/** Work for one exercise, aimed at about workSec seconds. */
function doseFor(ex: Exercise, loc: Location, workSec: number, kgShare: number, maxReps?: number): Dose {
  const m = ex.measure[0];
  const weights = weightsFor(ex, loc);
  const picked = isLoaded(ex) ? pickKg(weights, kgShare) : undefined;
  const kg = picked === undefined ? undefined : Math.min(picked, startKg(ex, weights)!);
  if (m === "distance") {
    // Distance work needs at least a minute to be worth the walk to the machine.
    const step = ex.equipment.includes("rower") ? 50 : 100;
    const metres = Math.max(200, Math.round((Math.max(60, workSec) * metresPerSec(ex)) / step) * step);
    return { item: { n: itemName(ex), m: metres, cue: itemCue(ex) }, seconds: metres / metresPerSec(ex) };
  }
  if (m === "time" || m === "calories") {
    const s = Math.max(20, Math.round(workSec / 5) * 5);
    return { item: { n: itemName(ex), s, ...(kg ? { kg } : {}), cue: itemCue(ex) }, seconds: s };
  }
  let reps = roundReps(workSec / secPerRep(ex) / (ex.unilateral ? 2 : 1));
  if (maxReps !== undefined) reps = Math.min(reps, maxReps);
  // Loaded and technical lifts stay in a clean range.
  if (isLoaded(ex)) reps = Math.min(reps, ex.load === "high" ? 10 : 12);
  reps = Math.max(3, Math.min(reps, 30));
  return {
    item: { n: itemName(ex), r: reps, ...(kg ? { kg } : {}), cue: itemCue(ex) },
    seconds: reps * secPerRep(ex) * (ex.unilateral ? 2 : 1),
  };
}

// ---------- Alternatives ----------

function alternativesFor(ex: Exercise, ctx: Ctx, chosen: readonly Exercise[], rng: Rng): Exercise[] {
  const ok = (a: Exercise) =>
    a.id !== ex.id &&
    ctx.pool.weight.has(a.id) &&
    !chosen.some((c) => c.id === a.id) &&
    (ex.impact || !a.impact) &&
    (isOverhead(ex) || !isOverhead(a)) &&
    (isLoadedHinge(ex) || !isLoadedHinge(a));
  const sameEquipment = (a: Exercise) => a.equipment.join() === ex.equipment.join();
  const out: Exercise[] = [];
  // 1. Curated alternatives from the catalogue, other equipment first (the point is "Gerät besetzt").
  const curated = ex.alternatives.map((id) => ctx.pool.byId.get(id)).filter((a): a is Exercise => !!a && ok(a));
  curated.sort((a, b) => Number(sameEquipment(a)) - Number(sameEquipment(b)));
  for (const a of curated) if (out.length < 2) out.push(a);
  // 2. Same main pattern, different equipment.
  if (out.length < 2) {
    const rest = ctx.pool.all.filter((a) => ok(a) && !out.includes(a) && a.patterns[0] === ex.patterns[0]);
    const other = rest.filter((a) => !sameEquipment(a));
    const pickFrom = other.length > 0 ? other : rest;
    while (out.length < 2 && pickFrom.length > 0) {
      const a = pickWeighted(pickFrom, (x) => (ctx.pool.weight.get(x.id) ?? 1) * (x.difficulty === ex.difficulty ? 2 : 1), rng);
      if (!a) break;
      out.push(a);
      pickFrom.splice(pickFrom.indexOf(a), 1);
    }
  }
  return out;
}

// ---------- Workouts ----------

interface MainPart {
  blocks: { block: Block; exercises: Exercise[] }[];
  minutes: number;
  format?: GeneratorFormat;
  notes: string[];
  /** Light sets of the strength exercises before the working sets; already part of `minutes`. */
  light?: { block: Block; exercises: Exercise[] };
}

function chooseExercises(ctx: Ctx, kind: WorkoutKind, slots: Slot[], rng: Rng, opts: Omit<PickOptions, "slot" | "kind" | "chosen"> = {}): Exercise[] {
  const chosen: Exercise[] = [];
  for (const slot of slots) {
    const ex = pickExercise(ctx, { ...opts, slot, kind, chosen }, rng);
    if (ex) chosen.push(ex);
  }
  return chosen;
}

function hingeCap(ctx: Ctx, ex: Exercise): number | undefined {
  return ctx.history.heavyLegsDaysAgo !== undefined && ex.patterns.includes("Hinge") ? ctx.input.settings.safety.maxHingeRepsAfterHeavy : undefined;
}

/** A timed main block (AMRAP, EMOM, For Time) of about `minutes`. */
function timedBlock(ctx: Ctx, exercises: Exercise[], fmt: GeneratorFormat, minutes: number, intensity: "normal" | "easy"): { block: Block; minutes: number } {
  const loc = ctx.input.location;
  const kgShare = intensity === "easy" ? 0 : 0.35;
  if (fmt === "emom") {
    const work = intensity === "easy" ? 30 : 40;
    const x = exercises.map((ex) => withLastKg(ctx, ex, doseFor(ex, loc, work, kgShare, hingeCap(ctx, ex))).item);
    // Whole rounds through all exercises.
    const per = x.length;
    const mins = Math.max(per, Math.round(minutes / per) * per);
    return { block: { t: "metcon", fmt: "emom", cap: mins, x }, minutes: mins };
  }
  const work = intensity === "easy" ? 30 : 35;
  const doses = exercises.map((ex) => withLastKg(ctx, ex, doseFor(ex, loc, work, kgShare, hingeCap(ctx, ex))));
  const x = doses.map((d) => d.item);
  if (fmt === "amrap") return { block: { t: "metcon", fmt: "amrap", cap: minutes, x }, minutes };
  // For Time: rounds so that the estimate is about 85 % of the cap.
  const roundSec = doses.reduce((s, d) => s + d.seconds + TRANSITION_SEC, 0);
  const rounds = Math.max(2, Math.min(10, Math.round((minutes * 60 * 0.85) / roundSec)));
  return { block: { t: "metcon", fmt: "fortime", cap: minutes, rounds, x }, minutes };
}

function progressionFor(ctx: Ctx, ex: Exercise): LastPerformance | undefined {
  if (ctx.input.settings.progression === false) return undefined;
  return ctx.input.progression?.get(ex.id);
}

/** Metcon: the load used last time (nearest available weight), if there is one. */
function withLastKg(ctx: Ctx, ex: Exercise, dose: Dose): Dose {
  const last = progressionFor(ctx, ex);
  if (!last?.kg || dose.item.kg === undefined) return dose;
  const weights = weightsFor(ex, ctx.input.location);
  const kg = weights.reduce((b, w) => (Math.abs(w - last.kg!) < Math.abs(b - last.kg!) ? w : b), dose.item.kg);
  return { ...dose, item: { ...dose.item, kg } };
}

function metconMain(ctx: Ctx, kind: WorkoutKind, fmt: GeneratorFormat, minutes: number, rng: Rng): MainPart {
  const bodyweight = kind === "bodyweight";
  const hybrid = kind === "hybrid";
  const opts: Omit<PickOptions, "slot" | "kind" | "chosen"> = {
    filter: (ex) => ex.load !== "low" && (bodyweight ? isBodyweightish(ex) : true) && !ex.patterns.includes("Isolation"),
    prefer: (ex) => (hybrid && isLoaded(ex) ? 2 : 1) * (kind === "metcon" && (ex.met ?? 5) >= 7 ? 1.5 : 1),
  };
  const upper: Slot = rng() < 0.5 ? "push" : "pull";
  const slots: Slot[] = [];
  if (hybrid) slots.push("cardio");
  slots.push("lower", upper, hybrid ? "core" : rng() < 0.6 ? "cardio" : "core");
  if (minutes >= 16 && !hybrid) slots.push(upper === "push" ? "pull" : "push");
  let chosen = chooseExercises(ctx, kind, slots, rng, {
    ...opts,
    prefer: (ex) => opts.prefer!(ex) * (hybrid && isMachineCardio(ex) ? 3 : 1),
  });
  // EMOM works best with 2–4 stations.
  if (fmt === "emom" && chosen.length > 4) chosen = chosen.slice(0, 4);
  const t = timedBlock(ctx, chosen, fmt, minutes, "normal");
  return { blocks: [{ block: t.block, exercises: chosen }], minutes: t.minutes, format: fmt, notes: [] };
}

function strengthMain(ctx: Ctx, minutes: number, rng: Rng): MainPart {
  const loc = ctx.input.location;
  const notes: string[] = [];
  const loadedAvailable = ctx.pool.all.some((ex) => isLoaded(ex) && ex.load !== "low");
  const prefer = (ex: Exercise) =>
    (isLoaded(ex) ? 4 : 1) * (ex.load === "high" ? 1.5 : 1) * (ex.patterns.includes("Isolation") ? 0.2 : 1) * preferHard(ex);
  const filter = (ex: Exercise) => (ex.load !== "low" || !loadedAvailable) && !isJump(ex) && !ex.patterns.includes("Stretch");
  const preferHard = (ex: Exercise) => (loadedAvailable ? 1 : ex.difficulty === "beginner" ? 0.5 : 1.5);
  const upper: Slot = rng() < 0.5 ? "push" : "pull";
  const chosen = chooseExercises(ctx, "strength", ["lower", upper], rng, { filter, prefer });
  if (chosen.length < 2) {
    const other = pickExercise(ctx, { slot: upper === "push" ? "pull" : "push", kind: "strength", chosen, filter, prefer }, rng);
    if (other) chosen.push(other);
  }
  if (minutes >= 30) {
    const third = pickExercise(ctx, { slot: upper === "push" ? "pull" : "push", kind: "strength", chosen, filter, prefer }, rng);
    if (third) chosen.push(third);
  }
  // Superset: sets × (all exercises + rest).
  const items: Item[] = [];
  let setSec = REST_BETWEEN_SETS_SEC;
  for (const ex of chosen) {
    const weights = weightsFor(ex, loc);
    const heaviest = weights.length ? weights[weights.length - 1]! : undefined;
    // No max testing: at least 5 reps. Light weights → more reps and a slow lowering phase.
    let reps = 8;
    let extra: string | undefined;
    if (!isLoaded(ex)) {
      reps = ex.measure[0] === "time" ? 0 : 10;
      extra = "langsam, sauber";
    } else if (heaviest === undefined) {
      reps = 8;
      extra = START_HINT;
    } else if (heaviest <= 12 && ex.load === "high") {
      reps = 15;
      extra = "3 Sek. absenken";
    } else if (startKg(ex, weights) === heaviest && heaviest <= 20) reps = 10;
    else extra = START_HINT;
    const last = progressionFor(ctx, ex);
    let progressedKg: number | undefined;
    if (last && reps > 0) {
      const step = nextStep(last, weights, reps);
      reps = step.reps;
      progressedKg = step.kg;
      extra = undefined;
      notes.push(`Progression ${itemName(ex)}: ${step.note}`);
    }
    const cap = hingeCap(ctx, ex);
    if (cap !== undefined) reps = Math.min(reps, cap);
    reps = reps === 0 ? 0 : Math.max(5, reps);
    // The hint names 8 reps, so it only fits that number.
    if (extra === START_HINT && reps !== 8) extra = undefined;
    if (reps === 0) {
      items.push({ n: itemName(ex), s: 40, cue: itemCue(ex, extra) });
      setSec += 40 + TRANSITION_SEC;
    } else {
      const kg = progressedKg ?? (isLoaded(ex) ? startKg(ex, weights) : undefined);
      items.push({ n: itemName(ex), r: reps, ...(kg ? { kg } : {}), cue: itemCue(ex, extra) });
      setSec += reps * secPerRep(ex) * (ex.unilateral ? 2 : 1) + TRANSITION_SEC;
    }
    if (isLoaded(ex) && !last && heaviest !== undefined && startKg(ex, weights)! < heaviest) {
      notes.push(`${itemName(ex)}: noch kein Ergebnis, deshalb vorsichtiges Startgewicht`);
    }
    if (isLoaded(ex) && heaviest !== undefined && heaviest <= 12 && ex.load === "high") {
      notes.push(`${itemName(ex)}: schwerstes Gewicht ${heaviest} kg, deshalb mehr Wdh. und langsames Absenken`);
    }
  }
  const light = warmupSets(ctx, chosen, items);
  const lightMin = light ? light.minutes : 0;
  minutes -= lightMin;
  const strengthMin = Math.min(minutes - 6, Math.max(12, Math.round(minutes * 0.65)));
  const sets = Math.max(3, Math.min(5, Math.floor((strengthMin * 60) / setSec)));
  const usedMin = Math.ceil((sets * setSec) / 60);
  const blocks: MainPart["blocks"] = [{ block: { t: "strength", fmt: "sets", rounds: sets, x: items }, exercises: chosen }];
  let total = lightMin + usedMin;
  // Finisher with what is left: short AMRAP without the patterns of the strength part.
  const rest = minutes - usedMin;
  if (rest >= 5) {
    const fin = chooseExercises(ctx, "strength", ["cardio", "core"], rng, {
      filter: (ex) => ex.load !== "low" && !chosen.some((c) => c.id === ex.id) && !isLower(ex),
    });
    const all = [...chosen];
    const safe: Exercise[] = [];
    for (const ex of fin) {
      if (!allowedBySafety(ex, all, ctx.input.settings)) continue;
      all.push(ex);
      safe.push(ex);
    }
    if (safe.length > 0) {
      const t = timedBlock(ctx, safe, "amrap", rest, "normal");
      blocks.push({ block: t.block, exercises: safe });
      total += t.minutes;
    }
  }
  return { blocks, minutes: total, notes, ...(light ? { light } : {}) };
}

function easyMain(ctx: Ctx, minutes: number, rng: Rng): MainPart {
  const filter = (ex: Exercise) => ex.load !== "high" && !isJump(ex) && !isLoaded(ex);
  const chosen = chooseExercises(ctx, "easy", ["cardio", "core", "mobility"], rng, { filter, prefer: (ex) => (ex.load === "low" ? 2 : 1) });
  const emomMin = Math.max(6, Math.min(20, Math.round(minutes * 0.6)));
  const t = timedBlock(ctx, chosen, "emom", emomMin, "easy");
  const mob = chooseExercises(ctx, "easy", ["mobility", "stretch", "stretch", "mobility"], rng, { filter });
  const mobSec = Math.max(30, Math.round(((minutes - t.minutes) * 60) / Math.max(1, mob.length * 2) / 5) * 5);
  const blocks: MainPart["blocks"] = [{ block: t.block, exercises: chosen }];
  let total = t.minutes;
  if (mob.length > 0 && minutes - t.minutes >= 3) {
    blocks.push({
      block: { t: "cooldown", rounds: 2, x: mob.map((ex) => ({ n: itemName(ex), s: mobSec, cue: itemCue(ex) })) },
      exercises: mob,
    });
    total = minutes;
  }
  return { blocks, minutes: total, format: "emom", notes: [] };
}

/** Muscles the main part works: primary ones count fully, secondary ones a little. */
function mainMuscles(main: readonly Exercise[], covered: readonly Exercise[] = []): (ex: Exercise) => number {
  const done = new Set(covered.flatMap((ex) => ex.primaryMuscles));
  const primary = new Set(main.flatMap((ex) => ex.primaryMuscles).filter((m) => !done.has(m)));
  const secondary = new Set(main.flatMap((ex) => ex.secondaryMuscles));
  return (ex) => (ex.primaryMuscles.some((m) => primary.has(m)) ? 12 : ex.primaryMuscles.some((m) => secondary.has(m)) ? 2 : 1);
}

function warmup(ctx: Ctx, kind: WorkoutKind, main: readonly Exercise[], rng: Rng): { block: Block; exercises: Exercise[] } | undefined {
  const filter = (ex: Exercise) => ex.load === "low" && !isLoaded(ex) && !isMachineCardio(ex) && ex.difficulty !== "advanced";
  const slots: Slot[] = kind === "easy" ? ["mobility", "mobility", "core"] : ["cardio", "mobility", kind === "strength" ? "lower" : "core"];
  const list = chooseExercises(ctx, kind, slots, rng, { filter, prefer: mainMuscles(main) });
  if (list.length === 0) return undefined;
  const x = list.map((ex) => doseFor(ex, ctx.input.location, 30, 0).item);
  return { block: { t: "warmup", rounds: 2, x }, exercises: list };
}

const WARMUP_SET_HINT = "Aufwärmsatz, locker";

/**
 * One light set of each loaded strength exercise, about half the working load. A block of its own, so it never
 * counts as a working set: results and progression only read the strength block.
 */
function warmupSets(ctx: Ctx, chosen: readonly Exercise[], items: readonly Item[]): { block: Block; exercises: Exercise[]; minutes: number } | undefined {
  const x: Item[] = [];
  const exercises: Exercise[] = [];
  let sec = 0;
  chosen.forEach((ex, i) => {
    const kg = items[i]!.kg;
    if (kg === undefined) return;
    const light = [...weightsFor(ex, ctx.input.location)].reverse().find((w) => w <= kg * 0.65);
    if (light === undefined) return;
    x.push({ n: itemName(ex), r: 8, kg: light, cue: itemCue(ex, WARMUP_SET_HINT) });
    exercises.push(ex);
    sec += 8 * secPerRep(ex) * (ex.unilateral ? 2 : 1) + TRANSITION_SEC;
  });
  return x.length > 0 ? { block: { t: "warmup", rounds: 1, x }, exercises, minutes: Math.ceil(sec / 60) } : undefined;
}

function cooldown(ctx: Ctx, kind: WorkoutKind, main: readonly Exercise[], rng: Rng): { block: Block; exercises: Exercise[] } | undefined {
  const filter = (ex: Exercise) => ex.load === "low" && !isLoaded(ex) && !isJump(ex);
  const list: Exercise[] = [];
  for (let i = 0; i < 2; i++) {
    // Real stretches before mobility drills, the second one for a muscle the first one leaves out.
    const fits = mainMuscles(main, list);
    const ex = pickExercise(ctx, { slot: "stretch", kind, chosen: list, filter, prefer: (e) => fits(e) * (e.patterns.includes("Stretch") ? 8 : 1) }, rng);
    if (ex) list.push(ex);
  }
  if (list.length === 0) return undefined;
  return { block: { t: "cooldown", x: list.map((ex) => ({ n: itemName(ex), s: 45, cue: itemCue(ex) })) }, exercises: list };
}

function shortName(ex: Exercise): string {
  return patternLabels[ex.patterns[0]!];
}

function workoutName(kind: WorkoutKind, main: MainPart): string {
  const exercises = main.blocks[0]?.exercises ?? [];
  const block = main.blocks[0]?.block;
  const focus = [...new Set(exercises.slice(0, 3).map(shortName))].join(", ");
  const size = block?.fmt === "fortime" ? ` ${block.rounds} Rd.` : block?.cap ? ` ${block.cap}′` : "";
  const head = kind === "strength" ? "Kraft" : kind === "easy" ? "Locker" : `${main.format ? formatLabels[main.format] : KIND_LABEL[kind]}${size}`;
  const prefix = kind === "bodyweight" ? "BW " : kind === "hybrid" ? "Hybrid " : "";
  return `${prefix}${head} · ${focus}`.slice(0, 60);
}

function loadLevel(kind: WorkoutKind, main: Exercise[], loc: Location): 1 | 2 | 3 {
  if (kind === "easy") return 1;
  if (kind === "bodyweight") return 2;
  if (kind === "strength") {
    const heaviest = Math.max(0, ...main.flatMap((ex) => weightsFor(ex, loc)));
    return heaviest > 12 ? 3 : 2;
  }
  return main.some((ex) => ex.load === "high" || ex.impact) ? 3 : 2;
}

/** Duration plan for a time window: target in the middle, warm-up and cool-down around the main part. */
export function timePlan(window: [number, number]): { target: number; warm: number; cool: number; main: number } {
  const target = Math.round((window[0] + window[1]) / 2);
  const warm = target >= 45 ? 8 : 6;
  const cool = target >= 45 ? 5 : 4;
  return { target, warm, cool, main: target - warm - cool };
}

function generateWorkout(ctx: Ctx, slot: PlanSlot, format: GeneratorFormat, rng: Rng): GeneratedWorkout | undefined {
  const { input } = ctx;
  const tp = timePlan(input.window);
  const kind = slot.kind;
  let main: MainPart;
  if (kind === "strength") main = strengthMain(ctx, tp.main, rng);
  else if (kind === "easy") main = easyMain(ctx, tp.main, rng);
  else main = metconMain(ctx, kind, format, tp.main, rng);
  const mainExercises = main.blocks.flatMap((b) => b.exercises);
  if (mainExercises.length < 2) return undefined;

  // Count before warm-up and cool-down so they do not take the main exercises.
  for (const ex of mainExercises) {
    ctx.used.set(ex.id, (ctx.used.get(ex.id) ?? 0) + 1);
    ctx.patternUse.set(ex.patterns[0]!, (ctx.patternUse.get(ex.patterns[0]!) ?? 0) + 1);
  }
  const w = warmup(ctx, kind, mainExercises, rng);
  const c = kind === "easy" && main.blocks.some((b) => b.block.t === "cooldown") ? undefined : cooldown(ctx, kind, mainExercises, rng);
  const parts = [w, main.light, ...main.blocks, c].filter((p): p is { block: Block; exercises: Exercise[] } => !!p);

  // Alternatives for the main exercises only.
  const refs: ItemRef[] = [];
  const blocks: Block[] = parts.map((p, bi) => {
    const isMain = p.block.t === "metcon" || p.block.t === "strength";
    const x = p.block.x.map((item, ii) => {
      const ex = p.exercises[ii]!;
      if (!isMain) {
        refs.push({ block: bi, item: ii, id: ex.id, alt: [] });
        return item;
      }
      const alts = alternativesFor(ex, ctx, p.exercises, rng);
      refs.push({ block: bi, item: ii, id: ex.id, alt: alts.map((a) => a.id) });
      if (alts.length === 0) return item;
      const seconds = item.s ?? (item.m ? item.m / metresPerSec(ex) : (item.r ?? 10) * secPerRep(ex) * (ex.unilateral ? 2 : 1));
      const share = item.kg !== undefined ? Math.max(0, weightsFor(ex, input.location).indexOf(item.kg)) / Math.max(1, weightsFor(ex, input.location).length - 1) : 0.35;
      const alt = alts.map((a) => {
        const d = withLastKg(ctx, a, doseFor(a, input.location, seconds, share, hingeCap(ctx, a))).item;
        return { n: d.n, ...(d.r !== undefined ? { r: d.r } : {}), ...(d.s !== undefined ? { s: d.s } : {}), ...(d.m !== undefined ? { m: d.m } : {}), ...(d.kg !== undefined ? { kg: d.kg } : {}) };
      });
      return { ...item, alt };
    });
    return { ...p.block, x };
  });

  const minutes = tp.warm + main.minutes + tp.cool;
  const reasons: string[] = [slot.reason];
  const focus = [...new Set(mainExercises.map((ex) => ex.patterns[0]!))];
  reasons.push(`Schwerpunkte: ${focus.map((p) => patternLabels[p]).join(", ")}`);
  const boosted = focus.filter((p) => ctx.history.neglected.includes(p));
  if (boosted.length) reasons.push(`Zuletzt selten trainiert, deshalb bevorzugt: ${boosted.map((p) => patternLabels[p]).join(", ")}`);
  if (ctx.history.heavyLegsDaysAgo !== undefined)
    reasons.push(
      `Schwerer Beintag vor ${ctx.history.heavyLegsDaysAgo === 0 ? "weniger als einem Tag" : `${ctx.history.heavyLegsDaysAgo} Tag(en)`}: Beine seltener, Hüftscharnier höchstens ${input.settings.safety.maxHingeRepsAfterHeavy} Wdh.`,
    );
  for (const c of ctx.history.complaints)
    if (c.patterns.length) reasons.push(`Beschwerde „${c.area}“ (vor ${c.daysAgo} Tag(en)): ${c.patterns.map((p) => patternLabels[p]).join(", ")} seltener gewählt`);
  reasons.push(...main.notes);
  reasons.push(`Dauer ca. ${minutes} Min. (Fenster ${input.window[0]}–${input.window[1]}): ${tp.warm} Warm-up, ${main.minutes} Hauptteil, ${c ? tp.cool : 0} Cool-down`);

  return {
    workout: {
      name: workoutName(kind, main),
      kind,
      min: minutes,
      load: loadLevel(kind, mainExercises, input.location),
      b: blocks,
    },
    refs,
    patterns: focus,
    reasons,
    format: main.format,
  };
}

function makeCtx(input: GeneratorInput, pool: Pool, history: HistoryAnalysis, others: readonly GeneratedWorkout[]): Ctx {
  const ctx: Ctx = { input, pool, history, used: new Map(), patternUse: new Map() };
  for (const w of others) {
    // A warm-up set repeats its strength exercise, that is still one use.
    for (const id of new Set(w.refs.map((r) => r.id))) {
      if (!pool.byId.has(id)) continue;
      ctx.used.set(id, (ctx.used.get(id) ?? 0) + 1);
    }
    for (const p of w.patterns) ctx.patternUse.set(p, (ctx.patternUse.get(p) ?? 0) + 1);
  }
  return ctx;
}

const FALLBACK: Record<WorkoutKind, WorkoutKind[]> = {
  metcon: ["bodyweight"],
  strength: ["bodyweight", "metcon"],
  bodyweight: ["metcon"],
  hybrid: ["metcon", "bodyweight"],
  easy: ["bodyweight"],
};

function buildSlot(ctx: Ctx, slot: PlanSlot, format: GeneratorFormat, rng: Rng, warnings: string[]): GeneratedWorkout | undefined {
  const w = generateWorkout(ctx, slot, format, rng);
  if (w) return w;
  for (const kind of FALLBACK[slot.kind]) {
    const alt = generateWorkout(ctx, { kind, reason: `${KIND_LABEL[slot.kind]} geht hier nicht (zu wenig passende Übungen), stattdessen ${KIND_LABEL[kind]}` }, format, rng);
    if (alt) {
      warnings.push(`${KIND_LABEL[slot.kind]}: zu wenig passende Übungen am Ort, ein Platz wurde mit ${KIND_LABEL[kind]} gefüllt.`);
      return alt;
    }
  }
  return undefined;
}

/**
 * Generates a package. `keep[i]` (optional) keeps a workout at position i ("gesperrt");
 * the others are generated anew from the seed.
 */
export function generatePackage(input: GeneratorInput, keep: readonly (GeneratedWorkout | undefined)[] = []): GeneratedPackage {
  const { pool, warnings } = buildPool(input);
  const history = analyzeHistory(input.history, input.settings, input.now);
  for (const c of history.complaints)
    if (c.patterns.length === 0) warnings.push(`Beschwerde „${c.area}“ ließ sich keinem Bewegungsmuster zuordnen und wird nicht berücksichtigt.`);
  const plan = planKinds(input.size, input.settings, history);
  const rng = seededRng(`${input.seed}|${input.location.id}|${input.window.join("-")}`);
  const formats = input.settings.formats;
  let formatIndex = Math.floor(rng() * formats.length);
  const kept = keep.filter((w): w is GeneratedWorkout => !!w);
  const workouts: GeneratedWorkout[] = [];
  for (let i = 0; i < plan.length; i++) {
    const k = keep[i];
    if (k) {
      workouts.push(k);
      continue;
    }
    const ctx = makeCtx(input, pool, history, [...kept, ...workouts.filter((w) => !kept.includes(w))]);
    const slot = plan[i]!;
    const format = formats[formatIndex++ % formats.length]!;
    const w = buildSlot(ctx, slot, format, seededRng(`${input.seed}|${i}|${rng()}`), warnings);
    if (w) workouts.push(w);
  }
  if (workouts.length < 6) warnings.push(`Nur ${workouts.length} Workouts möglich; ein Paket braucht mindestens 6. Equipment oder Vorlieben am Ort prüfen.`);
  uniqueNames(workouts);
  return { seed: input.seed, window: input.window, locationId: input.location.id, workouts, warnings: [...new Set(warnings)], history };
}

/** Generates one workout anew (button "neu") with the same kind, keeping the others. */
export function regenerateWorkout(input: GeneratorInput, pkg: GeneratedPackage, index: number, seed: string): GeneratedPackage {
  const { pool, warnings } = buildPool(input);
  const old = pkg.workouts[index];
  if (!old) return pkg;
  const others = pkg.workouts.filter((_, i) => i !== index);
  const ctx = makeCtx(input, pool, pkg.history, others);
  const formats = input.settings.formats;
  const rng = seededRng(`${seed}|regen|${index}`);
  // Another format than before, if possible.
  const choices = formats.filter((f) => f !== old.format);
  const format = (choices.length ? choices : formats)[Math.floor(rng() * (choices.length || formats.length))]!;
  const w = buildSlot(ctx, { kind: old.workout.kind, reason: old.reasons[0] ?? "" }, format, rng, warnings);
  if (!w) return pkg;
  const workouts = pkg.workouts.map((x, i) => (i === index ? w : x));
  uniqueNames(workouts);
  return { ...pkg, workouts, warnings: [...new Set([...pkg.warnings, ...warnings])] };
}

function uniqueNames(list: GeneratedWorkout[]): void {
  const seen = new Map<string, number>();
  for (const w of list) {
    const base = w.workout.name.replace(/ \(\d+\)$/, "");
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    w.workout.name = n === 1 ? base : `${base.slice(0, 55)} (${n})`;
  }
}

// ---------- Package and details file ----------

export const PACKAGE_DETAILS_DIR = "details";
export const MAX_PACKAGE_DETAILS_BYTES = 512 * 1024;

const exerciseId = z.string().max(80).regex(EXERCISE_ID);

/** pakete/details/<packageId>.json in the data folder: what the generator knew, for history and display. */
export const packageDetailsSchema = z.object({
  v: z.literal(1),
  packageId: z.uuid(),
  seed: z.string().min(1).max(40),
  locationId: z.string().min(1).max(40),
  window: z.tuple([z.number().int().positive().max(240), z.number().int().positive().max(240)]),
  workouts: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        kind: z.enum(workoutKinds),
        load: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        patterns: z.array(z.enum(patterns)).max(14),
        items: z
          .array(z.object({ block: z.number().int().min(0).max(20), item: z.number().int().min(0).max(50), id: exerciseId, alt: z.array(exerciseId).max(2) }))
          .max(200),
        reasons: z.array(z.string().max(400)).max(30),
      }),
    )
    .max(12),
});
export type PackageDetails = z.infer<typeof packageDetailsSchema>;

export function toPackage(gen: GeneratedPackage, meta: { id: string; created: string; locationName: string; workoutId: (i: number) => string }): Package {
  return packageSchema.parse({
    v: 1,
    id: meta.id,
    created: meta.created,
    loc: meta.locationName,
    win: gen.window,
    w: gen.workouts.map((w, i) => ({ id: meta.workoutId(i), ...w.workout })),
  });
}

export function toDetails(gen: GeneratedPackage, pkg: Package): PackageDetails {
  return packageDetailsSchema.parse({
    v: 1,
    packageId: pkg.id,
    seed: gen.seed,
    locationId: gen.locationId,
    window: gen.window,
    workouts: gen.workouts.map((w, i) => ({
      id: pkg.w[i]!.id,
      kind: w.workout.kind,
      load: w.workout.load,
      patterns: w.patterns,
      items: w.refs,
      reasons: w.reasons,
    })),
  });
}

/** Turns history entries into facts. Patterns come from the details file of the package, if there is one. */
export function historyFacts(
  entries: readonly { result: { packageId: string; workoutId: string; finished: string; rpe?: number; complaint?: { area: string } }; workout?: { kind: WorkoutKind } }[],
  details: ReadonlyMap<string, PackageDetails>,
  catalog: ReadonlyMap<string, Exercise>,
): HistoryFact[] {
  return entries.map((e) => {
    const d = details.get(e.result.packageId)?.workouts.find((w) => w.id === e.result.workoutId);
    const patternsSeen = new Set<Pattern>(d?.patterns ?? []);
    if (d && patternsSeen.size === 0) for (const it of d.items) catalog.get(it.id)?.patterns.forEach((p) => patternsSeen.add(p));
    return {
      finished: e.result.finished,
      kind: d?.kind ?? e.workout?.kind,
      load: d?.load,
      rpe: e.result.rpe,
      patterns: [...patternsSeen],
      complaint: e.result.complaint?.area,
    };
  });
}

// ---------- Single items (workout editor, AI bridge) ----------

export type ItemEnv = Pick<GeneratorInput, "catalog" | "location" | "prefs" | "settings">;

const EMPTY_HISTORY: HistoryAnalysis = {
  kindCounts: { metcon: 0, strength: 0, bodyweight: 0, hybrid: 0, easy: 0 },
  total: 0,
  complaints: [],
  neglected: [],
};

/** Exercises usable at the location (location, preferences, "beherrscht"). */
export function usableExercises(env: ItemEnv): Exercise[] {
  return buildPool({ ...env, window: [30, 45], size: 6, history: [], now: new Date(0), seed: "-" }).pool.all;
}

/**
 * An item for one exercise with a default dose (about workSec of work) and 1–2 alternatives.
 * `amounts` overrides the dose; kg is snapped to an available weight.
 */
export function itemFor(env: ItemEnv, ex: Exercise, amounts: Partial<Pick<Item, "r" | "s" | "m" | "cal" | "kg">> = {}, workSec = 35): { item: Item; alt: string[] } {
  const input: GeneratorInput = { ...env, window: [30, 45], size: 6, history: [], now: new Date(0), seed: ex.id };
  const { pool } = buildPool(input);
  const ctx = makeCtx(input, pool, EMPTY_HISTORY, []);
  const base = doseFor(ex, env.location, workSec, 0.35).item;
  const weights = weightsFor(ex, env.location);
  const has = (k: keyof typeof amounts) => amounts[k] !== undefined;
  const item: Item = { n: base.n, ...(base.cue ? { cue: base.cue } : {}) };
  if (has("r") || has("s") || has("m") || has("cal")) {
    for (const k of ["r", "s", "m", "cal"] as const) if (amounts[k] !== undefined) item[k] = amounts[k];
  } else {
    for (const k of ["r", "s", "m", "cal"] as const) if (base[k] !== undefined) item[k] = base[k];
  }
  const wantKg = amounts.kg ?? base.kg;
  if (wantKg !== undefined && isLoaded(ex)) {
    item.kg = weights.length ? weights.reduce((b, w) => (Math.abs(w - wantKg) < Math.abs(b - wantKg) ? w : b), weights[0]!) : wantKg;
  }
  const alts = alternativesFor(ex, ctx, [ex], seededRng(ex.id));
  const seconds = item.s ?? (item.m ? item.m / metresPerSec(ex) : (item.r ?? 10) * secPerRep(ex) * (ex.unilateral ? 2 : 1));
  if (alts.length) {
    item.alt = alts.map((a) => {
      const d = doseFor(a, env.location, seconds, 0.35).item;
      return { n: d.n, ...(d.r !== undefined ? { r: d.r } : {}), ...(d.s !== undefined ? { s: d.s } : {}), ...(d.m !== undefined ? { m: d.m } : {}), ...(d.kg !== undefined ? { kg: d.kg } : {}) };
    });
  }
  return { item, alt: alts.map((a) => a.id) };
}
