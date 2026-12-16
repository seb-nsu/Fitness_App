import {
  LOCATIONS_FILE,
  MAX_LOCATIONS_FILE_BYTES,
  MAX_PREFERENCES_FILE_BYTES,
  PREFERENCES_FILE,
  locationsFileSchema,
  preferencesFileSchema,
  type ExercisePref,
  type LocationsFile,
  type PreferencesFile,
} from "@fitcore/shared/profile";
import type { Folder } from "./folder.ts";

// orte.json and vorlieben.json in the data folder. Both are checked with Zod on every read.

export type FileLoad<T> = { state: "missing" } | { state: "ok"; data: T } | { state: "invalid"; reason: string };

export async function loadJson<T>(folder: Folder, name: string, max: number, parse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } }): Promise<FileLoad<T>> {
  if (!(await folder.hasFile(name))) return { state: "missing" };
  let json: unknown;
  try {
    json = JSON.parse(await folder.readText(name, max));
  } catch (e) {
    return { state: "invalid", reason: e instanceof SyntaxError ? "kein gültiges JSON" : e instanceof Error ? e.message : String(e) };
  }
  const parsed = parse(json);
  if (parsed.success) return { state: "ok", data: parsed.data };
  const issue = parsed.error.issues[0];
  return { state: "invalid", reason: `${issue?.path.map(String).join(".") ?? ""} ${issue?.message ?? "Schema"}`.trim() };
}

const write = (folder: Folder, name: string, data: unknown) => folder.writeText(name, `${JSON.stringify(data, null, 2)}\n`);

export function loadLocations(folder: Folder): Promise<FileLoad<LocationsFile>> {
  return loadJson(folder, LOCATIONS_FILE, MAX_LOCATIONS_FILE_BYTES, (v) => locationsFileSchema.safeParse(v));
}

export async function saveLocations(folder: Folder, file: LocationsFile): Promise<void> {
  await write(folder, LOCATIONS_FILE, locationsFileSchema.parse(file));
}

export function loadPreferences(folder: Folder): Promise<FileLoad<PreferencesFile>> {
  return loadJson(folder, PREFERENCES_FILE, MAX_PREFERENCES_FILE_BYTES, (v) => preferencesFileSchema.safeParse(v));
}

/** Sets one exercise's entry; "normal" and not mastered removes it, so the file only holds deviations. */
export function withPreference(file: PreferencesFile, id: string, pref: ExercisePref): PreferencesFile {
  const exercises = { ...file.exercises };
  const clean: ExercisePref = {};
  if (pref.preference && pref.preference !== "normal") clean.preference = pref.preference;
  if (pref.mastered) clean.mastered = true;
  if (Object.keys(clean).length === 0) delete exercises[id];
  else exercises[id] = clean;
  const sorted = Object.fromEntries(Object.entries(exercises).sort(([a], [b]) => a.localeCompare(b)));
  return { v: 1, exercises: sorted };
}

export async function savePreferences(folder: Folder, file: PreferencesFile): Promise<void> {
  await write(folder, PREFERENCES_FILE, preferencesFileSchema.parse(file));
}

export const EMPTY_PREFERENCES: PreferencesFile = { v: 1, exercises: {} };
