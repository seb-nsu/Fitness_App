import { z } from "zod";
import de from "zod/v4/locales/de.js";

// No code generation: the player's CSP forbids eval, and Zod would otherwise probe with new Function().
// Messages in German: the studio and the player show them.
z.config({ jitless: true, ...de() });

// Schemas follow docs/Datenformate.md. Package fields use short keys to keep the link short.
// All text fields are capped: package and result data are untrusted input.

const text = (max: number) => z.string().trim().min(1).max(max);
const count = z.number().int().nonnegative().max(100_000);
const amount = z.number().nonnegative().max(100_000);

export const alternativeSchema = z.object({
  n: text(80),
  r: count.optional(),
  s: count.optional(),
  m: count.optional(),
  kg: amount.optional(),
});

export const itemSchema = z.object({
  n: text(80),
  r: count.optional(),
  s: count.optional(),
  m: count.optional(),
  cal: count.optional(),
  kg: amount.optional(),
  cue: text(200).optional(),
  alt: z.array(alternativeSchema).min(1).max(2).optional(),
});

export const blockTypes = ["warmup", "strength", "metcon", "cooldown"] as const;
export const blockFormats = ["amrap", "emom", "fortime", "intervals", "sets", "tabata"] as const;

export const blockSchema = z.object({
  t: z.enum(blockTypes),
  fmt: z.enum(blockFormats).optional(),
  cap: z.number().positive().max(180).optional(),
  rounds: z.number().int().positive().max(100).optional(),
  x: z.array(itemSchema).min(1).max(30),
});

export const workoutKinds = ["metcon", "strength", "bodyweight", "hybrid", "easy"] as const;

export const packageWorkoutSchema = z.object({
  id: text(64),
  name: text(60),
  kind: z.enum(workoutKinds),
  min: z.number().int().positive().max(180),
  load: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  best: text(80).optional(),
  b: z.array(blockSchema).min(1).max(8),
});

export const packageSchema = z
  .object({
    v: z.literal(1),
    id: z.uuid(),
    created: z.iso.date().or(z.iso.datetime({ offset: true })),
    loc: text(40),
    win: z.tuple([z.number().int().positive().max(240), z.number().int().positive().max(240)]),
    w: z.array(packageWorkoutSchema).min(6).max(12),
  })
  .refine((p) => p.win[0] <= p.win[1], { message: "Zeitfenster: Anfang nach Ende", path: ["win"] })
  .refine((p) => new Set(p.w.map((w) => w.id)).size === p.w.length, {
    message: "Workout-IDs sind nicht eindeutig",
    path: ["w"],
  });

export const resultSchema = z.object({
  v: z.literal(1),
  id: z.uuid(),
  packageId: z.uuid(),
  workoutId: text(64),
  started: z.iso.datetime({ offset: true }),
  finished: z.iso.datetime({ offset: true }),
  score: z
    .object({
      rounds: count.optional(),
      reps: count.optional(),
      timeSec: count.optional(),
      text: text(200).optional(),
    })
    .optional(),
  items: z
    .array(
      z.object({
        block: z.number().int().nonnegative().max(20),
        item: z.number().int().nonnegative().max(50),
        swappedTo: z.number().int().nonnegative().max(1).optional(),
        kg: amount.optional(),
        reps: z.array(count).max(50).optional(),
        note: text(200).optional(),
      }),
    )
    .max(200),
  rpe: z.number().int().min(1).max(10).optional(),
  complaint: z.object({ area: text(60), note: text(300).optional() }).optional(),
  note: text(1000).optional(),
});

export type Alternative = z.infer<typeof alternativeSchema>;
export type Item = z.infer<typeof itemSchema>;
export type Block = z.infer<typeof blockSchema>;
export type BlockFormat = (typeof blockFormats)[number];
export type PackageWorkout = z.infer<typeof packageWorkoutSchema>;
export type Package = z.infer<typeof packageSchema>;
export type Result = z.infer<typeof resultSchema>;

/** File name for a result, as in docs/Datenformate.md: fitcore-ergebnis-<yyyy-mm-dd>-<kurzid>.json */
export function resultFileName(result: Pick<Result, "id" | "finished">): string {
  const day = result.finished.slice(0, 10);
  return `fitcore-ergebnis-${day}-${result.id.slice(0, 8)}.json`;
}
