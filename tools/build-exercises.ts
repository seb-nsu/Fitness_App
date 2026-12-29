// Builds data/uebungen/uebungen.json from data/quellen/ and the hand-maintained files in data/uebungen/,
// and data/uebungen/woerterbuch.json (exercise numbers for the links) from the result.
//
//   pnpm build:uebungen            # write the file
//   pnpm build:uebungen -- --check # only check that the file is up to date (exit code 1 otherwise)
//
// Runs with Node ≥ 22.18 (TypeScript is stripped natively, no build step).

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { SOURCES, buildCatalog, readBuildInput, serializeCatalog } from "../shared/src/exercise-build.ts";
import { DICTIONARY_FILE, buildDictionary, dictionarySchema, serializeDictionary, type Dictionary } from "../shared/src/dictionary-build.ts";
import { EXERCISE_CATALOG_FILE } from "../shared/src/exercise.ts";

const root = resolve(import.meta.dirname, "..");
const check = process.argv.includes("--check");

const catalog = buildCatalog(await readBuildInput(root), SOURCES);
const text = serializeCatalog(catalog);

const count = (dataset: string) => catalog.exercises.filter((e) => e.source[0]?.dataset === dataset).length;
const withFedb = catalog.exercises.filter((e) => e.source.some((s) => s.dataset === "free-exercise-db")).length;
const reviewed = catalog.exercises.filter((e) => e.reviewed).length;
console.log(
  `${catalog.exercises.length} Übungen: ${count("movekit")} aus movekit, ${count("own")} eigene; ` +
    `${withFedb} mit Anleitung aus der Free Exercise DB; ${reviewed} geprüft.`,
);

function current(file: string): string | null {
  try {
    return readFileSync(resolve(root, file), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

// The dictionary continues the existing one, so a broken file must stop the build and never be replaced.
const before = current(DICTIONARY_FILE);
const previous = before === null ? null : (dictionarySchema.parse(JSON.parse(before)) as Dictionary);
const dictionary = buildDictionary(catalog.exercises, previous);

for (const [file, wanted] of [
  [EXERCISE_CATALOG_FILE, text],
  [DICTIONARY_FILE, serializeDictionary(dictionary)],
] as const) {
  if (!check) {
    writeFileSync(resolve(root, file), wanted);
    console.log(`Geschrieben: ${file} (${Math.round(wanted.length / 1024)} KB)`);
  } else if (current(file) === wanted) {
    console.log(`${file} ist aktuell.`);
  } else {
    console.error(`${file} ist nicht aktuell. Bitte \`pnpm build:uebungen\` ausführen.`);
    process.exitCode = 1;
  }
}
