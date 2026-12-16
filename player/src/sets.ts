import type { Block, Result } from "@fitcore/shared";
import type { Session } from "./storage.ts";
import { startClock } from "./timer.ts";

// Strength sets: log load and reps per set, start the rest countdown. Pure functions, tested.

export type ItemLog = NonNullable<Session["log"]>[string];

export const itemKey = (block: number, item: number) => `${block}.${item}`;

/** The item as currently shown (an alternative if one was chosen). */
export function shownItem(block: Block, blockIndex: number, item: number, swaps: Session["swaps"]) {
  const x = block.x[item]!;
  const alt = swaps[itemKey(blockIndex, item)];
  return alt !== undefined && x.alt?.[alt] ? x.alt[alt] : x;
}

export function setsDone(session: Session, blockIndex: number): number {
  return session.sets?.[String(blockIndex)] ?? 0;
}

/**
 * Records one finished set of a strength block: per item the reps done (and the load used).
 * Starts the rest countdown unless it was the last set.
 */
export function completeSet(
  session: Session,
  blockIndex: number,
  block: Block,
  entries: { item: number; reps?: number; kg?: number }[],
  restSec: number,
  now: number,
): Session {
  const total = block.rounds ?? 1;
  const done = Math.min(total, setsDone(session, blockIndex) + 1);
  const log = { ...(session.log ?? {}) };
  for (const e of entries) {
    const key = itemKey(blockIndex, e.item);
    const prev = log[key] ?? {};
    const next: ItemLog = { ...prev };
    if (e.reps !== undefined) next.reps = [...(prev.reps ?? []), e.reps].slice(0, 50);
    if (e.kg !== undefined) next.kg = e.kg;
    log[key] = next;
  }
  const clock = done < total ? startClock(`rest:${blockIndex}`, `Pause vor Satz ${done + 1}`, "rest", restSec * 1000, now) : null;
  return { ...session, sets: { ...(session.sets ?? {}), [String(blockIndex)]: done }, log, clock };
}

/** Undo the last set (mis-tap). */
export function undoSet(session: Session, blockIndex: number, block: Block): Session {
  const done = setsDone(session, blockIndex);
  if (done === 0) return session;
  const log = { ...(session.log ?? {}) };
  block.x.forEach((_, i) => {
    const key = itemKey(blockIndex, i);
    const prev = log[key];
    if (prev?.reps?.length) log[key] = { ...prev, reps: prev.reps.slice(0, -1) };
  });
  const clock = session.clock?.key === `rest:${blockIndex}` ? null : session.clock;
  return { ...session, sets: { ...(session.sets ?? {}), [String(blockIndex)]: done - 1 }, log, clock };
}

/** Result items: swaps plus logged loads and reps, sorted by block and item. */
export function resultItems(session: Session, kgOverrides: Record<string, number> = {}): Result["items"] {
  const keys = new Set([...Object.keys(session.swaps), ...Object.keys(session.log ?? {}), ...Object.keys(kgOverrides)]);
  return [...keys]
    .map((key) => {
      const [block, item] = key.split(".").map(Number) as [number, number];
      const log = session.log?.[key];
      const kg = kgOverrides[key] ?? log?.kg;
      return {
        block,
        item,
        ...(session.swaps[key] !== undefined ? { swappedTo: session.swaps[key] } : {}),
        ...(kg !== undefined ? { kg } : {}),
        ...(log?.reps?.length ? { reps: log.reps } : {}),
      };
    })
    .filter((x) => Number.isInteger(x.block) && Number.isInteger(x.item) && Object.keys(x).length > 2)
    .sort((a, b) => a.block - b.block || a.item - b.item);
}
