import { readFileSync } from "node:fs";
import type { Package, Result } from "@fitcore/shared";

export const examplePackage: Package = JSON.parse(
  readFileSync(new URL("../../examples/paket-arbeit.json", import.meta.url), "utf8"),
);

export function makeResult(overrides: Partial<Result> = {}): Result {
  return {
    v: 1,
    id: "3f1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a6b",
    packageId: examplePackage.id,
    workoutId: examplePackage.w[0]!.id,
    started: "2026-12-15T12:05:00+01:00",
    finished: "2026-12-15T12:41:30+01:00",
    score: { rounds: 5, reps: 12 },
    items: [{ block: 1, item: 0, swappedTo: 0 }, { block: 1, item: 1, kg: 16 }],
    rpe: 7,
    note: "gut",
    ...overrides,
  };
}
