// Builds data/uebungen/uebungen.json from data/quellen/ and the hand-maintained files in data/uebungen/.
//
//   pnpm build:uebungen            # write the file
//   pnpm build:uebungen -- --check # only check that the file is up to date (exit code 1 otherwise)
//
// Runs with Node ≥ 22.18 (TypeScript is stripped natively, no build step).

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { SOURCES, buildCatalog, readBuildInput, serializeCatalog } from "../shared/src/exercise-build.ts";
import { EXERCISE_CATALOG_FILE } from "../shared/src/exercise.ts";

const root = resolve(import.meta.dirname, "..");
const check = process.argv.includes("--check");
const target = resolve(root, EXERCISE_CATALOG_FILE);

const catalog = buildCatalog(await readBuildInput(root), SOURCES);
const text = serializeCatalog(catalog);

const count = (dataset: string) => catalog.exercises.filter((e) => e.source[0]?.dataset === dataset).length;
const withFedb = catalog.exercises.filter((e) => e.source.some((s) => s.dataset === "free-exercise-db")).length;
const reviewed = catalog.exercises.filter((e) => e.reviewed).length;
console.log(
  `${catalog.exercises.length} Übungen: ${count("movekit")} aus movekit, ${count("own")} eigene; ` +
    `${withFedb} mit Anleitung aus der Free Exercise DB; ${reviewed} geprüft.`,
);

if (check) {
  let current = "";
  try {
    current = readFileSync(target, "utf8");
  } catch {}
  if (current !== text) {
    console.error(`${EXERCISE_CATALOG_FILE} ist nicht aktuell. Bitte \`pnpm build:uebungen\` ausführen.`);
    process.exit(1);
  }
  console.log(`${EXERCISE_CATALOG_FILE} ist aktuell.`);
} else {
  writeFileSync(target, text);
  console.log(`Geschrieben: ${EXERCISE_CATALOG_FILE} (${Math.round(text.length / 1024)} KB)`);
}
