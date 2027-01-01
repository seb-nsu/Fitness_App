import { z } from "./zod.ts";
import { blockFormats, workoutKinds } from "./schema.ts";

// Studio settings in the data folder (einstellungen.json). Starting values follow Konzept-v3:
//   Kap. 3.1  package of 6–12 workouts, standard 8, mix 3× Metcon, 2× Kraft, 2× Bodyweight/Hybrid, 1× locker
//   Kap. 6    target mix over 14 days 40 % Kraft, 35 % Metcon, 15 % Bodyweight, 10 % Mobility; safety rules
//   Kap. 12/7 design: sportlich, modern, minimalistisch (dark, orange accent)
// Everything here is editable in the studio under „Einstellungen“.

export const SETTINGS_FILE = "einstellungen.json";
export const MAX_SETTINGS_FILE_BYTES = 64 * 1024;

export type WorkoutKind = (typeof workoutKinds)[number];

/** Formats the generator can use for the main block. The player times AMRAP, EMOM and For Time. */
export const generatorFormats = ["amrap", "emom", "fortime"] as const satisfies readonly (typeof blockFormats)[number][];
export type GeneratorFormat = (typeof generatorFormats)[number];

export const formatLabels: Record<GeneratorFormat, string> = { amrap: "AMRAP", emom: "EMOM", fortime: "For Time" };

const kindCounts = z.object({
  metcon: z.number().int().min(0).max(12),
  strength: z.number().int().min(0).max(12),
  bodyweight: z.number().int().min(0).max(12),
  hybrid: z.number().int().min(0).max(12),
  easy: z.number().int().min(0).max(12),
});

const kindPercents = z.object({
  metcon: z.number().min(0).max(100),
  strength: z.number().min(0).max(100),
  bodyweight: z.number().min(0).max(100),
  hybrid: z.number().min(0).max(100),
  easy: z.number().min(0).max(100),
});

const windowSchema = z
  .tuple([z.number().int().min(20).max(180), z.number().int().min(20).max(180)])
  .refine((w) => w[0] <= w[1], "Zeitfenster: Anfang nach Ende");

export const generatorSettingsSchema = z.object({
  /** Standard package size (6–12). */
  packageSize: z.number().int().min(6).max(12),
  /** Mix per package as relative counts; scaled to the package size. */
  mix: kindCounts.refine((m) => Object.values(m).some((n) => n > 0), "Mindestens eine Art braucht einen Anteil"),
  /** Rolling target over historyDays in percent. The package leans towards what is missing. */
  targetMix: kindPercents,
  /** Shift the package towards the target mix using the history. */
  balanceWithHistory: z.boolean(),
  /** How many slots the history may move away from the standard mix. */
  maxShift: z.number().int().min(0).max(6),
  historyDays: z.number().int().min(3).max(42),
  /** Time windows offered when generating, in minutes. */
  windows: z.array(windowSchema).min(1).max(8),
  /** Take loads and reps from the last result (double progression). Missing = on. */
  progression: z.boolean().optional(),
  /** Formats allowed for Metcon, Bodyweight and Hybrid main blocks. */
  formats: z.array(z.enum(generatorFormats)).min(1),
  safety: z.object({
    /** Exercises with jumps per workout. */
    maxJumpExercises: z.number().int().min(0).max(6),
    /** Hinge exercises with external load per workout. */
    maxLoadedHinges: z.number().int().min(0).max(6),
    /** Overhead exercises per workout. */
    maxOverhead: z.number().int().min(0).max(6),
    /** After a heavy day (strength, load 3 or RPE ≥ 8) no hinge with more reps than this … */
    maxHingeRepsAfterHeavy: z.number().int().min(3).max(30),
    /** … for this many days. Legs are also picked less often. */
    heavyDayRecoveryDays: z.number().int().min(0).max(7),
    /** Advanced exercises only if marked "beherrscht". */
    advancedOnlyIfMastered: z.boolean(),
    /** Reported complaints lower the matching patterns for this many days. */
    complaintDays: z.number().int().min(0).max(28),
  }),
});
export type GeneratorSettings = z.infer<typeof generatorSettingsSchema>;

export const themes = ["dark", "light"] as const;
export const accents = { orange: "#ff6a1f", red: "#ff3b3b", green: "#2fd06f", blue: "#3d8bff" } as const;
export type Accent = keyof typeof accents;

export const accentLabels: Record<Accent, string> = { orange: "Orange", red: "Rot", green: "Grün", blue: "Blau" };

export const designSettingsSchema = z.object({
  theme: z.enum(themes),
  accent: z.enum(Object.keys(accents) as [Accent, ...Accent[]]),
});
export type DesignSettings = z.infer<typeof designSettingsSchema>;

export const DEFAULT_PLAYER_URL = "https://seb-nsu.github.io/Fitness_App/";

export const settingsFileSchema = z.object({
  v: z.literal(1),
  generator: generatorSettingsSchema,
  design: designSettingsSchema,
  /** Address of the player; the package goes behind "#p=". */
  playerUrl: z.url({ protocol: /^https$/ }).max(200),
});
export type SettingsFile = z.infer<typeof settingsFileSchema>;

/** The proposals from Konzept-v3 (Kap. 3.1, 6, 12). */
export function defaultSettings(): SettingsFile {
  return {
    v: 1,
    generator: {
      packageSize: 8,
      mix: { metcon: 3, strength: 2, bodyweight: 2, hybrid: 0, easy: 1 },
      targetMix: { strength: 40, metcon: 35, bodyweight: 15, hybrid: 0, easy: 10 },
      balanceWithHistory: true,
      maxShift: 2,
      historyDays: 14,
      windows: [
        [30, 45],
        [45, 60],
      ],
      progression: true,
      formats: ["amrap", "emom", "fortime"],
      safety: {
        maxJumpExercises: 2,
        maxLoadedHinges: 2,
        maxOverhead: 2,
        maxHingeRepsAfterHeavy: 10,
        heavyDayRecoveryDays: 2,
        advancedOnlyIfMastered: true,
        complaintDays: 7,
      },
    },
    design: { theme: "dark", accent: "orange" },
    playerUrl: DEFAULT_PLAYER_URL,
  };
}

/** Distributes size slots by the relative mix (largest remainder, ties in kind order). */
export function scaleMix(mix: GeneratorSettings["mix"], size: number): Record<WorkoutKind, number> {
  const total = workoutKinds.reduce((s, k) => s + mix[k], 0);
  const out = Object.fromEntries(workoutKinds.map((k) => [k, 0])) as Record<WorkoutKind, number>;
  if (total === 0) return out;
  const exact = workoutKinds.map((k) => ({ k, v: (mix[k] * size) / total }));
  let used = 0;
  for (const { k, v } of exact) {
    out[k] = Math.floor(v);
    used += out[k];
  }
  const order = [...exact].sort((a, b) => b.v - Math.floor(b.v) - (a.v - Math.floor(a.v)));
  for (let i = 0; used < size; i++, used++) out[order[i % order.length]!.k]++;
  return out;
}
