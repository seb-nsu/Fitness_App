import { z } from "zod";
import { packageSchema, resultSchema, type Package, type Result } from "@fitcore/shared";
import type { TimerState } from "./timer.ts";

// All Pages projects under seb-nsu.github.io share one origin and therefore one localStorage.
// Every key carries a unique prefix (Konzept-v3 8.3).
const PREFIX = "fitcore-player:";
const KEY = {
  pkg: `${PREFIX}package`,
  seen: `${PREFIX}seen-packages`,
  results: `${PREFIX}results`,
  session: `${PREFIX}session`,
  settings: `${PREFIX}settings`,
} as const;

function read<T>(key: string, schema: z.ZodType<T>): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// ---------- package ----------

export const loadPackage = (): Package | null => read(KEY.pkg, packageSchema);

export type ImportOutcome = "new" | "already-seen" | "not-stored";

/**
 * Stores a package. A package id that was imported before is not imported again: the link
 * stays in the address bar (and possibly in the Home Screen start address) and would
 * otherwise overwrite a newer package on every start.
 */
export function importPackage(pkg: Package, { force = false } = {}): ImportOutcome {
  const seen = read(KEY.seen, z.array(z.string()).max(200)) ?? [];
  if (!force && seen.includes(pkg.id) && loadPackage() !== null) return "already-seen";
  if (!write(KEY.pkg, pkg)) return "not-stored";
  write(KEY.seen, [pkg.id, ...seen.filter((id) => id !== pkg.id)].slice(0, 50));
  return "new";
}

// ---------- results ----------

const storedResultSchema = z.object({ result: resultSchema, sentAt: z.string().nullable() });
export type StoredResult = z.infer<typeof storedResultSchema>;

export const loadResults = (): StoredResult[] => read(KEY.results, z.array(storedResultSchema)) ?? [];

export function addResult(result: Result): boolean {
  return write(KEY.results, [...loadResults(), { result, sentAt: null }]);
}

export function markResultSent(id: string): void {
  write(
    KEY.results,
    loadResults().map((r) => (r.result.id === id ? { ...r, sentAt: new Date().toISOString() } : r)),
  );
}

/** Drops sent results older than 30 days; open results stay until they are sent. */
export function pruneResults(now = Date.now()): void {
  const keep = loadResults().filter((r) => r.sentAt === null || now - Date.parse(r.sentAt) < 30 * 86_400_000);
  write(KEY.results, keep);
}

// ---------- running session (crash safety) ----------

const timerStateSchema = z.object({
  tappedAt: z.number(),
  pausedAt: z.number().nullable(),
  pausedTotal: z.number(),
  stoppedAt: z.number().nullable(),
});

const sessionSchema = z.object({
  packageId: z.string(),
  workoutId: z.string(),
  started: z.string(),
  /** "block.item" → index of the chosen alternative */
  swaps: z.record(z.string(), z.number().int().min(0).max(1)),
  /** block index → timer */
  timers: z.record(z.string(), timerStateSchema),
  rounds: z.number().int().nonnegative(),
  /** block index → finished sets (strength blocks). Optional: sessions from older versions lack it. */
  sets: z.record(z.string(), z.number().int().min(0).max(100)).optional(),
  /** "block.item" → load and reps per set as done */
  log: z.record(z.string(), z.object({ kg: z.number().nonnegative().max(1000).optional(), reps: z.array(z.number().int().min(0).max(1000)).max(50).optional() })).optional(),
  /** Running countdown: rest between sets or a timed exercise. */
  clock: z
    .object({ key: z.string().max(40), label: z.string().max(100), startedAt: z.number(), durationMs: z.number().positive().max(3_600_000), kind: z.enum(["rest", "work"]) })
    .nullable()
    .optional(),
});

export type Session = z.infer<typeof sessionSchema> & { timers: Record<string, TimerState> };

export const loadSession = (): Session | null => read(KEY.session, sessionSchema);
export const saveSession = (s: Session): boolean => write(KEY.session, s);
export const clearSession = (): void => localStorage.removeItem(KEY.session);

// ---------- settings ----------

const settingsSchema = z.object({
  sound: z.boolean(),
  speech: z.boolean(),
  /** iOS 17+: play beeps even when the ring/silent switch is set to silent */
  ignoreSilentSwitch: z.boolean(),
  /** Rest between strength sets in seconds. Optional: settings from older versions lack it. */
  restSec: z.number().int().min(15).max(300).optional(),
});
export type Settings = z.infer<typeof settingsSchema>;
export const DEFAULT_REST_SEC = 90;
const defaultSettings: Settings = { sound: true, speech: true, ignoreSilentSwitch: true, restSec: DEFAULT_REST_SEC };

export const loadSettings = (): Settings => read(KEY.settings, settingsSchema) ?? defaultSettings;
export const saveSettings = (s: Settings): boolean => write(KEY.settings, s);
