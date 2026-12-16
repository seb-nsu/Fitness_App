import { describe, expect, it } from "vitest";
import { resultSchema, type Block } from "@fitcore/shared";
import { completeSet, resultItems, shownItem, undoSet } from "../src/sets.ts";
import type { Session } from "../src/storage.ts";

const block: Block = {
  t: "strength",
  fmt: "sets",
  rounds: 3,
  x: [
    { n: "Goblet Squat", r: 10, kg: 16, alt: [{ n: "Kniebeuge", r: 15 }] },
    { n: "Rudern", r: 8, kg: 12 },
  ],
};

const base: Session = { packageId: "p", workoutId: "w", started: "2026-12-16T10:00:00Z", swaps: {}, timers: {}, rounds: 0 };

describe("Kraftsätze", () => {
  it("zählt Sätze, protokolliert Wdh. und kg und startet die Pause", () => {
    let s = completeSet(base, 1, block, [{ item: 0, reps: 10, kg: 16 }, { item: 1, reps: 8, kg: 12 }], 90, 1000);
    expect(s.sets).toEqual({ "1": 1 });
    expect(s.clock).toMatchObject({ key: "rest:1", kind: "rest", durationMs: 90_000, startedAt: 1000, label: "Pause vor Satz 2" });
    s = completeSet(s, 1, block, [{ item: 0, reps: 9, kg: 16 }, { item: 1, reps: 8, kg: 14 }], 90, 200_000);
    s = completeSet(s, 1, block, [{ item: 0, reps: 8, kg: 16 }, { item: 1, reps: 7, kg: 14 }], 90, 400_000);
    expect(s.sets).toEqual({ "1": 3 });
    expect(s.clock).toBeNull(); // after the last set no rest
    expect(s.log).toEqual({ "1.0": { kg: 16, reps: [10, 9, 8] }, "1.1": { kg: 14, reps: [8, 8, 7] } });
    // A fourth tap does not count past the plan.
    expect(completeSet(s, 1, block, [], 90, 500_000).sets).toEqual({ "1": 3 });
  });

  it("Rückgängig nimmt den letzten Satz und die laufende Pause zurück", () => {
    let s = completeSet(base, 1, block, [{ item: 0, reps: 10 }, { item: 1, reps: 8 }], 90, 0);
    s = undoSet(s, 1, block);
    expect(s.sets).toEqual({ "1": 0 });
    expect(s.log?.["1.0"]?.reps).toEqual([]);
    expect(s.clock).toBeNull();
    expect(undoSet(s, 1, block)).toBe(s);
  });

  it("zeigt die gewählte Alternative", () => {
    expect(shownItem(block, 1, 0, { "1.0": 0 }).n).toBe("Kniebeuge");
    expect(shownItem(block, 1, 0, {}).n).toBe("Goblet Squat");
  });

  it("Ergebnis enthält Tausch, kg und Wdh. und ist gültig", () => {
    let s: Session = { ...base, swaps: { "1.0": 0, "2.1": 1 } };
    s = completeSet(s, 1, block, [{ item: 0, reps: 15 }, { item: 1, reps: 8, kg: 12 }], 90, 0);
    const items = resultItems(s, { "2.0": 20 });
    expect(items).toEqual([
      { block: 1, item: 0, swappedTo: 0, reps: [15] },
      { block: 1, item: 1, kg: 12, reps: [8] },
      { block: 2, item: 0, kg: 20 },
      { block: 2, item: 1, swappedTo: 1 },
    ]);
    const result = {
      v: 1,
      id: "3f1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a6b",
      packageId: "3f1c2a9e-6b7d-4e2f-9a1b-0c2d3e4f5a6c",
      workoutId: "w",
      started: "2026-12-16T10:00:00Z",
      finished: "2026-12-16T10:40:00Z",
      items,
    };
    expect(resultSchema.safeParse(result).success).toBe(true);
  });
});
