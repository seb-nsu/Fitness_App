import {
  DATA_MARKER_FILE,
  HISTORY_DIR,
  MAX_HISTORY_FILE_BYTES,
  MAX_PACKAGE_FILE_BYTES,
  PACKAGES_DIR,
  dataMarkerSchema,
  historyEntrySchema,
  storedPackageSchema,
  type DataMarker,
  type HistoryEntry,
  type Package,
} from "@fitcore/shared";
import { FileTooLargeError, type Folder } from "./folder.ts";

// The data folder: marker file, packages and history. Everything is plain JSON so it can live in a private Git repo.

export type DataFolderState = "ready" | "empty" | "foreign" | "invalid-marker";

/** "empty" may be set up; "foreign" has files but no marker (probably the wrong folder). */
export async function inspectDataFolder(data: Folder): Promise<DataFolderState> {
  if (await data.hasFile(DATA_MARKER_FILE)) {
    try {
      return dataMarkerSchema.safeParse(JSON.parse(await data.readText(DATA_MARKER_FILE, 4096))).success
        ? "ready"
        : "invalid-marker";
    } catch {
      return "invalid-marker";
    }
  }
  const files = (await data.listFiles()).filter((f) => !f.name.startsWith("."));
  const folders = (await data.listFolders()).filter((f) => !f.startsWith("."));
  return files.length === 0 && folders.length === 0 ? "empty" : "foreign";
}

export async function initDataFolder(data: Folder, now: Date = new Date()): Promise<void> {
  const marker: DataMarker = { v: 1, app: "fitcore-studio", created: now.toISOString() };
  await data.writeText(DATA_MARKER_FILE, `${JSON.stringify(marker, null, 2)}\n`);
  await data.folder(HISTORY_DIR, true);
  await data.folder(PACKAGES_DIR, true);
}

export interface HistoryLoad {
  entries: HistoryEntry[];
  problems: { file: string; reason: string }[];
}

/** Why a history file is missing from the list, for people. */
function readProblem(error: unknown): string {
  if (error instanceof SyntaxError) return "Die Datei ist beschädigt (kein gültiges JSON).";
  if (error instanceof FileTooLargeError) return `Die Datei ist zu groß (${Math.ceil(error.size / 1024)} KB, erlaubt ${error.maxBytes / 1024} KB).`;
  const detail = error instanceof Error ? error.message : String(error);
  return `Die Datei ließ sich nicht öffnen. Ist sie gesperrt oder noch nicht aus OneDrive geladen? (${detail})`;
}

/** Reads historie/<yyyy>/*.json, newest first. Broken files are listed, not thrown. */
export async function loadHistory(data: Folder): Promise<HistoryLoad> {
  const result: HistoryLoad = { entries: [], problems: [] };
  const history = await data.folder(HISTORY_DIR, false);
  if (!history) return result;
  for (const year of await history.listFolders()) {
    if (!/^\d{4}$/.test(year)) continue;
    const dir = (await history.folder(year, false))!;
    for (const { name } of await dir.listFiles()) {
      if (!name.endsWith(".json")) continue;
      const file = `${HISTORY_DIR}/${year}/${name}`;
      try {
        const parsed = historyEntrySchema.safeParse(JSON.parse(await dir.readText(name, MAX_HISTORY_FILE_BYTES)));
        if (parsed.success) result.entries.push(parsed.data);
        else result.problems.push({ file, reason: `Der Inhalt ist kein gültiges FITCORE-Training (Feld: ${parsed.error.issues[0]?.path.join(".") || "ganze Datei"}).` });
      } catch (error) {
        result.problems.push({ file, reason: readProblem(error) });
      }
    }
  }
  result.entries.sort((a, b) => b.result.finished.localeCompare(a.result.finished));
  return result;
}

export type PackageCheck = { ok: true; pkg: Package } | { ok: false; reason: string };

export function checkPackageText(text: string): PackageCheck {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: "Kein gültiges JSON" };
  }
  const parsed = storedPackageSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    return { ok: false, reason: `Kein FITCORE-Paket (${path}${issue?.message ?? "Schema"})` };
  }
  return { ok: true, pkg: parsed.data };
}

/** Stores a package as pakete/<id>.json so results can be matched to their workout. */
export async function savePackage(data: Folder, pkg: Package): Promise<"saved" | "exists"> {
  const dir = (await data.folder(PACKAGES_DIR, true))!;
  const name = `${pkg.id}.json`;
  if (await dir.hasFile(name)) return "exists";
  await dir.writeText(name, `${JSON.stringify(pkg, null, 2)}\n`);
  return "saved";
}

export async function countPackages(data: Folder): Promise<number> {
  const dir = await data.folder(PACKAGES_DIR, false);
  return dir ? (await dir.listFiles()).filter((f) => f.name.endsWith(".json")).length : 0;
}

export { MAX_PACKAGE_FILE_BYTES };
