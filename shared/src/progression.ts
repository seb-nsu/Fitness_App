import type { Performed } from "./stats.ts";

// Double progression (Konzept-v3 Kap. 6): keep the load until every set reaches the top of the rep range,
// then go to the next available weight and start at the bottom of the range. Only weights that exist.

export interface LastPerformance {
  exerciseId: string;
  finished: string;
  kg?: number;
  reps: number[];
  plannedReps?: number;
}

/** Latest performance per catalogue id (with a load or a set log). */
export function lastPerformances(performed: readonly Performed[]): Map<string, LastPerformance> {
  const out = new Map<string, LastPerformance>();
  for (const p of performed) {
    if (!p.exerciseId || (p.kg === undefined && !p.reps?.length)) continue;
    const prev = out.get(p.exerciseId);
    if (prev && prev.finished > p.finished) continue;
    out.set(p.exerciseId, {
      exerciseId: p.exerciseId,
      finished: p.finished,
      ...(p.kg !== undefined ? { kg: p.kg } : {}),
      reps: p.reps ?? [],
      ...(p.plannedReps !== undefined ? { plannedReps: p.plannedReps } : {}),
    });
  }
  return out;
}

export interface ProgressionStep {
  kg?: number;
  reps: number;
  note: string;
}

const MAX_REPS = 20;
const MIN_REPS = 5;

function nearest(weights: readonly number[], kg: number): number | undefined {
  if (weights.length === 0) return undefined;
  return weights.reduce((best, w) => (Math.abs(w - kg) < Math.abs(best - kg) ? w : best), weights[0]!);
}

const fmt = (n: number) => n.toLocaleString("de-DE");

/**
 * Next prescription from the last performance. `weights` are the loads available at the location (ascending),
 * `defaultReps` the generator's plan when nothing better is known.
 */
export function nextStep(last: LastPerformance, weights: readonly number[], defaultReps: number): ProgressionStep {
  const hi = Math.max(MIN_REPS, Math.min(MAX_REPS, last.plannedReps ?? defaultReps));
  const lo = Math.max(MIN_REPS, hi - 3);
  const current = last.kg !== undefined ? nearest(weights, last.kg) : undefined;
  const done = last.reps.length ? `${last.reps.join("/")} Wdh.${last.kg !== undefined ? ` mit ${fmt(last.kg)} kg` : ""}` : "";

  if (last.reps.length === 0) {
    return current !== undefined
      ? { kg: current, reps: defaultReps, note: `letztes Gewicht ${fmt(current)} kg übernommen` }
      : { reps: defaultReps, note: "kein Satzprotokoll, Plan wie vorgeschlagen" };
  }
  const min = Math.min(...last.reps);
  if (current === undefined) {
    // Bodyweight or unknown load: progress over reps.
    if (min >= hi) return { reps: Math.min(MAX_REPS, hi + 2), note: `letztes Mal ${done} → mehr Wdh.` };
    return { reps: hi, note: `letztes Mal ${done} → Ziel ${hi} Wdh. halten` };
  }
  if (min >= hi) {
    const heavier = weights.find((w) => w > current);
    if (heavier !== undefined) return { kg: heavier, reps: lo, note: `letztes Mal ${done}, alle Sätze geschafft → ${fmt(heavier)} kg × ${lo}` };
    return { kg: current, reps: Math.min(MAX_REPS, hi + 2), note: `letztes Mal ${done}, schwerstes Gewicht → mehr Wdh.` };
  }
  if (min < lo - 1) {
    const lighter = [...weights].reverse().find((w) => w < current);
    if (lighter !== undefined) return { kg: lighter, reps: hi, note: `letztes Mal ${done}, deutlich unter dem Ziel → ${fmt(lighter)} kg` };
  }
  return { kg: current, reps: hi, note: `letztes Mal ${done} → gleiches Gewicht, Ziel ${hi} Wdh. in allen Sätzen` };
}
