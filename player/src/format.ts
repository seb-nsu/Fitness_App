import type { Alternative, Block, Item, PackageWorkout } from "@fitcore/shared";
import type { TimerFormat } from "./timer.ts";

export const kindLabel: Record<PackageWorkout["kind"], { icon: string; label: string }> = {
  metcon: { icon: "🔥", label: "Metcon" },
  strength: { icon: "🏋️", label: "Kraft" },
  bodyweight: { icon: "💪", label: "Bodyweight" },
  hybrid: { icon: "⚡", label: "Hybrid" },
  easy: { icon: "🧘", label: "Locker" },
};

export const blockLabel: Record<Block["t"], string> = {
  warmup: "Warm-up",
  strength: "Kraft",
  metcon: "Metcon",
  cooldown: "Cool-down",
};

export const formatLabel: Record<NonNullable<Block["fmt"]>, string> = {
  amrap: "AMRAP",
  emom: "EMOM",
  fortime: "For Time",
  intervals: "Intervalle",
  sets: "Sätze",
  tabata: "Tabata",
};

export const loadLabel = ["", "leicht", "mittel", "hoch"] as const;

export function timedFormat(block: Block): TimerFormat | null {
  return block.fmt === "amrap" || block.fmt === "emom" || block.fmt === "fortime" ? block.fmt : null;
}

function seconds(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest ? `${m}:${String(rest).padStart(2, "0")} min` : `${m} min`;
}

export function prescription(item: Item | Alternative): string {
  const parts: string[] = [];
  if (item.r !== undefined) parts.push(`${item.r} Wdh`);
  if (item.s !== undefined) parts.push(seconds(item.s));
  if (item.m !== undefined) parts.push(`${item.m} m`);
  if ("cal" in item && item.cal !== undefined) parts.push(`${item.cal} kcal`);
  if (item.kg !== undefined) parts.push(`${String(item.kg).replace(".", ",")} kg`);
  return parts.join(" · ");
}

export function blockSummary(block: Block): string {
  // One light set of each strength exercise before the working sets.
  if (block.t === "warmup" && block.rounds === 1 && block.x.every((i) => i.kg !== undefined)) return "Aufwärmsätze";
  const parts = [blockLabel[block.t]];
  if (block.fmt && block.fmt !== "sets") parts.push(formatLabel[block.fmt]);
  if (block.cap) parts.push(`${block.cap} Min.`);
  if (block.rounds) parts.push(block.fmt === "sets" ? `${block.rounds} Sätze` : `${block.rounds} Runden`);
  return parts.join(" · ");
}

export function workoutSummary(w: PackageWorkout): string {
  const main = w.b.find((b) => b.t === "metcon" || b.t === "strength");
  const fmt = main?.fmt ? formatLabel[main.fmt] : kindLabel[w.kind].label;
  return `${fmt} · ${w.min}′`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}
