import type { Exercise } from "@fitcore/shared/exercise";
import {
  MAX_PACKAGE_DETAILS_BYTES,
  PACKAGE_DETAILS_DIR,
  historyFacts,
  packageDetailsSchema,
  type HistoryFact,
  type PackageDetails,
} from "@fitcore/shared/generator";
import { PACKAGES_DIR, type HistoryEntry, type Package } from "@fitcore/shared";
import { lastPerformances, type LastPerformance } from "@fitcore/shared/progression";
import { performedExercises } from "@fitcore/shared/stats";
import type { Folder } from "./folder.ts";
import { MAX_PACKAGE_FILE_BYTES, checkPackageText, savePackage } from "./data.ts";

// Generated packages: pakete/<id>.json (as in the link) plus pakete/details/<id>.json
// (exercise ids, patterns, reasons). The details stay in the data folder and never go to the phone.

export async function saveGenerated(data: Folder, pkg: Package, details: PackageDetails): Promise<void> {
  const parsed = packageDetailsSchema.parse(details);
  if (parsed.packageId !== pkg.id) throw new Error("Details gehören zu einem anderen Paket");
  const outcome = await savePackage(data, pkg);
  if (outcome === "exists") throw new Error("Ein Paket mit dieser ID gibt es schon");
  const dir = (await (await data.folder(PACKAGES_DIR, true))!.folder(PACKAGE_DETAILS_DIR, true))!;
  await dir.writeText(`${pkg.id}.json`, `${JSON.stringify(parsed, null, 2)}\n`);
}

/** Reads the details files of the given packages. Missing or broken files are skipped. */
export async function loadDetails(data: Folder, packageIds: Iterable<string>): Promise<Map<string, PackageDetails>> {
  const out = new Map<string, PackageDetails>();
  const dir = await (await data.folder(PACKAGES_DIR, false))?.folder(PACKAGE_DETAILS_DIR, false);
  if (!dir) return out;
  for (const id of new Set(packageIds)) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
    const name = `${id}.json`;
    if (!(await dir.hasFile(name))) continue;
    try {
      const parsed = packageDetailsSchema.safeParse(JSON.parse(await dir.readText(name, MAX_PACKAGE_DETAILS_BYTES)));
      if (parsed.success && parsed.data.packageId === id) out.set(id, parsed.data);
    } catch {
      // A broken details file only means less history for the generator.
    }
  }
  return out;
}

/** History facts for the generator: the entries of the last `days` days, with patterns from the details files. */
export async function loadFacts(data: Folder, entries: readonly HistoryEntry[], catalog: readonly Exercise[], days: number, now: Date): Promise<HistoryFact[]> {
  const since = now.getTime() - days * 86_400_000;
  const recent = entries.filter((e) => Date.parse(e.result.finished) >= since);
  const details = await loadDetails(data, recent.map((e) => e.result.packageId));
  return historyFacts(recent, details, new Map(catalog.map((e) => [e.id, e])));
}

/** Reads pakete/<id>.json for the given ids. Missing or broken files are skipped. */
export async function loadPackages(data: Folder, packageIds: Iterable<string>): Promise<Map<string, Package>> {
  const out = new Map<string, Package>();
  const dir = await data.folder(PACKAGES_DIR, false);
  if (!dir) return out;
  for (const id of new Set(packageIds)) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
    const name = `${id}.json`;
    if (!(await dir.hasFile(name))) continue;
    try {
      const check = checkPackageText(await dir.readText(name, MAX_PACKAGE_FILE_BYTES));
      if (check.ok && check.pkg.id === id) out.set(id, check.pkg);
    } catch {
      // skip
    }
  }
  return out;
}

/** History facts (for the generator) and last performance per exercise (for progression). */
export async function loadGeneratorHistory(
  data: Folder,
  entries: readonly HistoryEntry[],
  catalog: readonly Exercise[],
  days: number,
  now: Date,
): Promise<{ facts: HistoryFact[]; progression: Map<string, LastPerformance> }> {
  const facts = await loadFacts(data, entries, catalog, days, now);
  const recent = entries.filter((e) => Date.parse(e.result.finished) >= now.getTime() - 120 * 86_400_000);
  const ids = recent.map((e) => e.result.packageId);
  const [packages, details] = await Promise.all([loadPackages(data, ids), loadDetails(data, ids)]);
  const performed = performedExercises({ entries: recent, packages, details, catalog: new Map(catalog.map((e) => [e.id, e])) });
  return { facts, progression: lastPerformances(performed) };
}
