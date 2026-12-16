import {
  HISTORY_DIR,
  MAX_PACKAGE_FILE_BYTES,
  MAX_RESULT_FILE_BYTES,
  PACKAGES_DIR,
  historyEntrySchema,
  resultSchema,
  storedPackageSchema,
  type HistoryEntry,
  type Result,
} from "@fitcore/shared";
import { FileTooLargeError, isSafeName, moveFile, type Folder } from "./folder.ts";

// Result import from the inbox folder (Konzept-v3 3.5, Datenformate "Import am Rechner"):
// check schema -> detect duplicate by id -> write historie/<year>/<id>.json -> move file to erledigt/.
// Files that fail the check go to fehlerhaft/ so they are not reported again on every start.

export const DONE_DIR = "erledigt";
export const REJECTED_DIR = "fehlerhaft";
/** Rejected files up to this size are moved to fehlerhaft/; larger ones stay where they are. */
const MAX_MOVE_BYTES = 20 * 1024 * 1024;

export type ImportOutcome =
  | { file: string; status: "imported"; entry: HistoryEntry }
  | { file: string; status: "duplicate"; resultId: string }
  | { file: string; status: "rejected"; reason: string }
  | { file: string; status: "failed"; reason: string };

export interface ImportReport {
  outcomes: ImportOutcome[];
  imported: number;
  duplicates: number;
  rejected: number;
  failed: number;
}

export function isResultFileName(name: string): boolean {
  return name.toLowerCase().endsWith(".json");
}

type Check = { ok: true; result: Result } | { ok: false; reason: string };

export function checkResultText(text: string): Check {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: "Kein gültiges JSON" };
  }
  const parsed = resultSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    return { ok: false, reason: `Kein FITCORE-Ergebnis (${path}${issue?.message ?? "Schema"})` };
  }
  if (parsed.data.finished < parsed.data.started) return { ok: false, reason: "Ende liegt vor dem Start" };
  return { ok: true, result: parsed.data };
}

export function historyYear(result: Result): string {
  return result.finished.slice(0, 4);
}

/** Looks up the workout in pakete/<packageId>.json. A missing or broken package is not an error. */
export async function findWorkout(data: Folder, result: Result): Promise<HistoryEntry["workout"]> {
  const packages = await data.folder(PACKAGES_DIR, false);
  const fileName = `${result.packageId}.json`;
  if (!packages || !(await packages.hasFile(fileName))) return undefined;
  try {
    const parsed = storedPackageSchema.safeParse(JSON.parse(await packages.readText(fileName, MAX_PACKAGE_FILE_BYTES)));
    if (!parsed.success || parsed.data.id !== result.packageId) return undefined;
    const workout = parsed.data.w.find((w) => w.id === result.workoutId);
    return workout ? { name: workout.name, kind: workout.kind, loc: parsed.data.loc } : undefined;
  } catch {
    return undefined;
  }
}

async function importOne(inbox: Folder, data: Folder, file: string, now: () => Date): Promise<ImportOutcome> {
  let text: string;
  try {
    text = await inbox.readText(file, MAX_RESULT_FILE_BYTES);
  } catch (error) {
    if (error instanceof FileTooLargeError) {
      return reject(inbox, file, `Datei zu groß (${Math.ceil(error.size / 1024)} KB, erlaubt ${MAX_RESULT_FILE_BYTES / 1024} KB)`);
    }
    throw error;
  }

  const check = checkResultText(text);
  if (!check.ok) return reject(inbox, file, check.reason);
  const result = check.result;

  const yearDir = await (await data.folder(HISTORY_DIR, true))!.folder(historyYear(result), true);
  const entryName = `${result.id}.json`;
  if (await yearDir!.hasFile(entryName)) {
    await moveFile(inbox, file, (await inbox.folder(DONE_DIR, true))!, MAX_RESULT_FILE_BYTES);
    return { file, status: "duplicate", resultId: result.id };
  }

  const workout = await findWorkout(data, result);
  const entry = historyEntrySchema.parse({
    v: 1,
    importedAt: now().toISOString(),
    sourceFile: file,
    ...(workout ? { workout } : {}),
    result,
  });
  await yearDir!.writeText(entryName, `${JSON.stringify(entry, null, 2)}\n`);
  await moveFile(inbox, file, (await inbox.folder(DONE_DIR, true))!, MAX_RESULT_FILE_BYTES);
  return { file, status: "imported", entry };
}

async function reject(inbox: Folder, file: string, reason: string): Promise<ImportOutcome> {
  const target = (await inbox.folder(REJECTED_DIR, true))!;
  try {
    await moveFile(inbox, file, target, MAX_MOVE_BYTES);
  } catch {
    // Very large or locked files stay in the inbox and are reported again next time.
  }
  return { file, status: "rejected", reason };
}

/** Imports every *.json directly in the inbox. Other files and subfolders are ignored. */
export async function importResults(inbox: Folder, data: Folder, now: () => Date = () => new Date()): Promise<ImportReport> {
  const outcomes: ImportOutcome[] = [];
  for (const { name } of await inbox.listFiles()) {
    if (!isResultFileName(name)) continue;
    if (!isSafeName(name)) {
      outcomes.push({ file: name, status: "failed", reason: "Dateiname wird nicht unterstützt" });
      continue;
    }
    try {
      outcomes.push(await importOne(inbox, data, name, now));
    } catch (error) {
      outcomes.push({ file: name, status: "failed", reason: error instanceof Error ? error.message : String(error) });
    }
  }
  const count = (status: ImportOutcome["status"]) => outcomes.filter((o) => o.status === status).length;
  return {
    outcomes,
    imported: count("imported"),
    duplicates: count("duplicate"),
    rejected: count("rejected"),
    failed: count("failed"),
  };
}
