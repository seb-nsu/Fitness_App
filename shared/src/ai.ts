import { z } from "./zod.ts";
import { equipmentLabels, type Exercise } from "./exercise.ts";
import { emptyWorkout, fromEditable, type EditItem, type EditWorkout } from "./editor.ts";
import { itemFor, kindLabels, usableExercises, type GeneratedWorkout, type ItemEnv } from "./generator.ts";
import { WEIGHTED_EQUIPMENT } from "./profile.ts";
import { workoutKinds } from "./schema.ts";
import type { WorkoutKind } from "./settings.ts";

// AI bridge (Konzept-v3 Kap. 9, Entscheidung 5): build a prompt to paste into Claude, ChatGPT or Gemini,
// then read the answer back. The answer is untrusted input: size limit, Zod, only exercises from the
// catalogue that work at the location, loads snapped to available weights, safety limits. Never rendered as HTML.
// Health data (complaints) never goes into the prompt.

export const MAX_AI_ANSWER_CHARS = 64 * 1024;
const MAX_PROMPT_EXERCISES = 320;

export interface PromptOptions {
  env: ItemEnv;
  window: [number, number];
  count: number;
  kinds: WorkoutKind[];
  /** Trainings per kind in the last days, from the history (counts only). */
  recent?: Partial<Record<WorkoutKind, number>>;
  recentDays?: number;
  /** Free text from the user, e.g. "Fokus Oberkörper". */
  wish?: string;
}

export function buildPrompt(o: PromptOptions): string {
  const loc = o.env.location;
  const usable = usableExercises(o.env)
    .filter((e) => !e.patterns.includes("Stretch") || e.patterns.length > 1)
    .slice(0, MAX_PROMPT_EXERCISES);
  const equipment = loc.equipment.map((e) => {
    const w = WEIGHTED_EQUIPMENT.includes(e.key) ? ` (${(e.weightsKg ?? []).length ? `${e.weightsKg!.join(", ")} kg${e.pairs ? ", paarweise" : ""}` : "Gewichte unbekannt"})` : "";
    return `${equipmentLabels[e.key]}${w}`;
  });
  const favorites = Object.entries(o.env.prefs)
    .filter(([id, p]) => p.preference === "favorite" && usable.some((e) => e.id === id))
    .map(([id]) => id);
  const s = o.env.settings.safety;
  const recent = o.recent
    ? workoutKinds
        .filter((k) => (o.recent![k] ?? 0) > 0)
        .map((k) => `${kindLabels[k]} ${o.recent![k]}×`)
        .join(", ")
    : "";
  const lines = [
    "Du bist mein Trainer. Erstelle Workouts für mich als JSON.",
    "",
    `Ort: ${loc.name}. Equipment: Körpergewicht${equipment.length ? `, ${equipment.join(", ")}` : ""}.`,
    `Bedingungen: ${[loc.options.quiet && "leise", loc.options.noJumping && "kein Springen", loc.options.noFloor && "keine Bodenübungen", loc.options.smallSpace && "wenig Platz"].filter(Boolean).join(", ") || "keine"}.`,
    `Zeitfenster pro Workout: ${o.window[0]}–${o.window[1]} Minuten inklusive Warm-up und Cool-down.`,
    `Anzahl: ${o.count} Workout(s). Arten: ${o.kinds.map((k) => kindLabels[k]).join(", ")}.`,
    recent ? `Zuletzt (${o.recentDays ?? 14} Tage): ${recent}.` : "",
    o.wish?.trim() ? `Wunsch: ${o.wish.trim().slice(0, 300)}` : "",
    "",
    "Regeln:",
    `- Pro Hauptteil höchstens ${s.maxJumpExercises} Übungen mit Sprüngen, ${s.maxLoadedHinges} Hüftscharnier-Übungen mit Gewicht, ${s.maxOverhead} Überkopf-Übungen.`,
    "- Kraftsätze mindestens 5 Wiederholungen, kein Maximaltest.",
    "- Gewichte nur aus der Liste oben.",
    "- Nur Übungen aus der Liste unten, mit genau dieser id.",
    "- Formate im Hauptteil: amrap, emom, fortime (mit cap in Minuten, bei fortime auch rounds) oder sets (Kraft, mit rounds = Sätze).",
    "",
    "Antworte nur mit JSON in diesem Format, ohne weiteren Text:",
    '{"workouts":[{"name":"kurzer Name","kind":"metcon|strength|bodyweight|hybrid|easy","min":40,"load":1|2|3,"why":"ein Satz Begründung",',
    '  "blocks":[{"type":"warmup|strength|metcon|cooldown","format":"amrap|emom|fortime|sets","cap":20,"rounds":3,',
    '    "items":[{"id":"übungs-id","reps":10,"seconds":30,"meters":250,"kg":16}]}]}]}',
    "Pro Übung genau eine Mengenangabe (reps, seconds oder meters), kg nur bei Übungen mit Gewicht.",
    favorites.length ? `Favoriten (gern verwenden): ${favorites.join(", ")}` : "",
    "",
    "Übungen (id – Name):",
    ...usable.map((e) => `${e.id} – ${e.nameDe}`),
  ];
  return lines.filter((l, i, all) => l !== "" || all[i - 1] !== "").join("\n");
}

// ---------- Answer ----------

const text = (max: number) => z.string().trim().min(1).max(max);
const amount = z.number().nonnegative().max(10_000);

const aiItemSchema = z.object({
  id: text(120),
  reps: amount.optional(),
  seconds: amount.optional(),
  meters: amount.optional(),
  calories: amount.optional(),
  kg: z.number().nonnegative().max(500).optional(),
});

const aiBlockSchema = z.object({
  type: z.enum(["warmup", "strength", "metcon", "cooldown"]),
  format: z.enum(["amrap", "emom", "fortime", "sets"]).optional(),
  cap: z.number().positive().max(180).optional(),
  rounds: z.number().int().positive().max(100).optional(),
  items: z.array(aiItemSchema).min(1).max(30),
});

const aiWorkoutSchema = z.object({
  name: text(60),
  kind: z.enum(workoutKinds),
  min: z.number().int().positive().max(180),
  load: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  why: text(300).optional(),
  blocks: z.array(aiBlockSchema).min(1).max(8),
});

export const aiAnswerSchema = z.object({ workouts: z.array(aiWorkoutSchema).min(1).max(12) });

/** Finds the JSON in an answer: a ```json block, otherwise from the first { to the last }. */
export function extractJson(answer: string): string | null {
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(answer);
  if (fence?.[1]?.includes("{")) return fence[1].trim();
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  return start >= 0 && end > start ? answer.slice(start, end + 1) : null;
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export interface AiImport {
  workouts: GeneratedWorkout[];
  /** Per workout name: why it was not taken, or what was changed. */
  problems: string[];
}

export function parseAiAnswer(answer: string, env: ItemEnv): AiImport {
  if (answer.length > MAX_AI_ANSWER_CHARS) return { workouts: [], problems: [`Antwort ist zu lang (höchstens ${MAX_AI_ANSWER_CHARS / 1024} KB).`] };
  const raw = extractJson(answer);
  if (!raw) return { workouts: [], problems: ["Kein JSON in der Antwort gefunden."] };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { workouts: [], problems: ["Das JSON in der Antwort ist fehlerhaft."] };
  }
  const parsed = aiAnswerSchema.safeParse(json);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return { workouts: [], problems: [`Antwort passt nicht zum Format: ${i?.path.join(".")} ${i?.message}`] };
  }

  const catalog = new Map(env.catalog.map((e) => [e.id, e]));
  const usable = new Set(usableExercises(env).map((e) => e.id));
  const byName = new Map<string, Exercise>();
  for (const e of env.catalog) for (const n of [e.nameDe, e.nameEn, ...e.aliases]) byName.set(fold(n), e);

  const out: AiImport = { workouts: [], problems: [] };
  for (const w of parsed.data.workouts) {
    const notes: string[] = [];
    const edit: EditWorkout = { ...emptyWorkout(w.kind), name: w.name, min: w.min, load: w.load, b: [] };
    for (const b of w.blocks) {
      const items: EditItem[] = [];
      for (const it of b.items) {
        const ex = catalog.get(it.id) ?? byName.get(fold(it.id));
        if (!ex) {
          notes.push(`unbekannte Übung „${it.id.slice(0, 60)}“ weggelassen`);
          continue;
        }
        if (!usable.has(ex.id)) {
          notes.push(`„${ex.nameDe}“ geht hier nicht, weggelassen`);
          continue;
        }
        const amounts = {
          ...(it.reps !== undefined ? { r: Math.round(it.reps) } : {}),
          ...(it.seconds !== undefined ? { s: Math.round(it.seconds) } : {}),
          ...(it.meters !== undefined ? { m: Math.round(it.meters) } : {}),
          ...(it.calories !== undefined ? { cal: Math.round(it.calories) } : {}),
          ...(it.kg !== undefined ? { kg: it.kg } : {}),
        };
        const { item, alt } = itemFor(env, ex, amounts);
        if (it.kg !== undefined && item.kg !== undefined && item.kg !== it.kg) notes.push(`${ex.nameDe}: ${it.kg} kg → ${item.kg} kg (vorhandenes Gewicht)`);
        items.push({ exerciseId: ex.id, alt, item });
      }
      if (items.length) edit.b.push({ t: b.type, ...(b.format ? { fmt: b.format } : {}), ...(b.cap ? { cap: b.cap } : {}), ...(b.rounds ? { rounds: b.rounds } : {}), x: items });
    }
    const check = fromEditable(edit, { catalog, settings: env.settings, usable }, ["Von der KI vorgeschlagen und geprüft", ...(w.why ? [`KI: ${w.why}`] : []), ...notes]);
    const safety = check.warnings.filter((x) => /Grenze|Maximaltest/.test(x));
    if (!check.workout || check.errors.length) {
      out.problems.push(`„${w.name}“ nicht übernommen: ${[...check.errors, ...notes].join("; ") || "keine gültigen Übungen"}`);
    } else if (safety.length) {
      out.problems.push(`„${w.name}“ nicht übernommen (Sicherheitsregeln): ${safety.join("; ")}`);
    } else if (!edit.b.some((b) => b.t === "metcon" || b.t === "strength")) {
      out.problems.push(`„${w.name}“ nicht übernommen: kein Hauptteil.`);
    } else {
      out.workouts.push(check.workout);
      if (notes.length) out.problems.push(`„${w.name}“ angepasst: ${notes.join("; ")}`);
    }
  }
  return out;
}
