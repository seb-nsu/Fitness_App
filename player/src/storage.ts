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
  brokenResults: `${PREFIX}results-broken`,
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

// One damaged entry must not hide or overwrite the others. Damaged entries are never deleted:
// they stay in the list as they are, and a list that is no JSON array at all is set aside
// before the next write. Annahme, siehe docs/OFFENE-FRAGEN.md Nr. 1.
function readResults(): { ok: StoredResult[]; broken: unknown[]; unreadable: string | null } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY.results);
    if (raw === null) return { ok: [], broken: [], unreadable: null };
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return { ok: [], broken: [], unreadable: raw };
    const ok: StoredResult[] = [];
    const broken: unknown[] = [];
    for (const entry of list) {
      const parsed = storedResultSchema.safeParse(entry);
      if (parsed.success) ok.push(parsed.data);
      else broken.push(entry);
    }
    return { ok, broken, unreadable: null };
  } catch {
    return { ok: [], broken: [], unreadable: raw };
  }
}

const setAside = (): string[] => read(KEY.brokenResults, z.array(z.string())) ?? [];

/** Replaces the readable results and keeps everything else. false: nothing was changed. */
function writeResults(change: (results: StoredResult[]) => StoredResult[]): boolean {
  const { ok, broken, unreadable } = readResults();
  if (unreadable !== null && !setAside().includes(unreadable) && !write(KEY.brokenResults, [...setAside(), unreadable])) return false;
  return write(KEY.results, [...change(ok), ...broken]);
}

export const loadResults = (): StoredResult[] => readResults().ok;

/** How many stored results cannot be shown. An unreadable list counts as one. */
export function countBrokenResults(): number {
  const { broken, unreadable } = readResults();
  return broken.length + (unreadable === null ? 0 : 1) + setAside().length;
}

export function addResult(result: Result): boolean {
  return writeResults((results) => [...results, { result, sentAt: null }]);
}

export function markResultSent(id: string): void {
  writeResults((results) => results.map((r) => (r.result.id === id ? { ...r, sentAt: new Date().toISOString() } : r)));
}

/** Drops sent results older than 30 days; open results stay until they are sent. */
export function pruneResults(now = Date.now()): void {
  const expired = (r: StoredResult) => r.sentAt !== null && now - Date.parse(r.sentAt) >= 30 * 86_400_000;
  if (loadResults().some(expired)) writeResults((results) => results.filter((r) => !expired(r)));
}

// ---------- running session (crash safety) ----------

const timerStateSchema = z.object({
  tappedAt: z.number(),
  pausedAt: z.number().nullable(),
  pausedTotal: z.number(),
  stoppedAt: z.number().nullable(),
});

/**
 * Result form as far as filled in. Only touched fields are kept, the others follow the session.
 * Holds complaints and notes: stays on this device and goes away with the session
 * (Annahme, siehe docs/OFFENE-FRAGEN.md Nr. 2).
 */
const formDraftSchema = z.object({
  rounds: z.string().optional(),
  reps: z.string().optional(),
  time: z.string().optional(),
  text: z.string().optional(),
  rpe: z.number().int().min(1).max(10).optional(),
  complaintArea: z.string().optional(),
  complaintNote: z.string().optional(),
  note: z.string().optional(),
  /** "block.item" → load as typed */
  kg: z.record(z.string(), z.string()).optional(),
});
export type FormDraft = z.infer<typeof formDraftSchema>;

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
  /** A damaged form must not cost the session. */
  form: formDraftSchema.optional().catch(undefined),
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
