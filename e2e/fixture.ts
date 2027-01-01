import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { exerciseCatalogSchema } from "../shared/src/exercise.ts";
import { generatePackage, toDetails, toPackage } from "../shared/src/generator.ts";
import { defaultLocations } from "../shared/src/profile.ts";
import type { Result } from "../shared/src/index.ts";
import { defaultSettings } from "../shared/src/settings.ts";

// A real package from the generator, as the studio would save it. No personal data.

const catalog = exerciseCatalogSchema.parse(JSON.parse(readFileSync(new URL("../data/uebungen/uebungen.json", import.meta.url), "utf8"))).exercises;
const location = structuredClone(defaultLocations().locations[0]!);
location.equipment = [
  { key: "dumbbell", weightsKg: [4, 6, 8, 10, 12, 16, 20] },
  { key: "kettlebell", weightsKg: [8, 12, 16] },
];
const generated = generatePackage({
  catalog, location, prefs: {}, window: [30, 45], size: 8, settings: defaultSettings().generator, history: [], now: new Date("2027-01-01T12:00:00Z"), seed: "e2e",
});
export const pkg = toPackage(generated, { id: "6f1f0a9e-3a64-4f0a-9d7b-1d7a2a0c9b11", created: "2027-01-01", locationName: "Testort", workoutId: (i) => `w${i + 1}` });
export const details = toDetails(generated, pkg);

export const strength = pkg.w.find((w) => w.kind === "strength")!;
const block = strength.b.findIndex((b) => b.t === "strength");
export const firstItem = strength.b[block]!.x[0]!;

/** A strength training with the same reps in all sets. `daysAgo` keeps it inside the period of the statistics. */
export function result(no: number, daysAgo: number, reps: number): Result {
  const end = Date.now() - daysAgo * 86_400_000;
  return {
    v: 1,
    id: `3f1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a${String(no).padStart(2, "0")}`,
    packageId: pkg.id,
    workoutId: strength.id,
    started: new Date(end - 40 * 60_000).toISOString(),
    finished: new Date(end).toISOString(),
    rpe: 7,
    items: strength.b[block]!.x.map((x, item) => ({ block, item, ...(x.kg !== undefined ? { kg: x.kg } : {}), reps: [reps, reps, reps] })),
  };
}

/** No sideways scrolling and no accessibility problem that axe rates as serious or critical. */
export async function checkPage(page: Page, where: string): Promise<void> {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide, `${where}: scrollt seitlich`).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`), `${where}: Barrierefreiheit`).toEqual([]);
}

/** Collects script errors and blocked resources (Content Security Policy). */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} (${m.location().url})`));
  return errors;
}
