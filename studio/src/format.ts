import type { HistoryEntry, Result } from "@fitcore/shared";

const KIND_LABEL: Record<string, string> = {
  metcon: "Metcon",
  strength: "Kraft",
  bodyweight: "Bodyweight",
  hybrid: "Hybrid",
  easy: "Locker",
};

export function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind;
}

export function formatDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

export function formatScore(score: Result["score"]): string {
  if (!score) return "–";
  const parts: string[] = [];
  if (score.timeSec !== undefined) parts.push(formatDuration(score.timeSec));
  if (score.rounds !== undefined) parts.push(`${score.rounds} Runden`);
  if (score.reps !== undefined) parts.push(`${score.reps} Wdh.`);
  if (score.text) parts.push(score.text);
  return parts.length ? parts.join(" + ") : "–";
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function trainingMinutes(result: Result): number {
  return Math.round((Date.parse(result.finished) - Date.parse(result.started)) / 60000);
}

export function swapCount(entry: HistoryEntry): number {
  return entry.result.items.filter((i) => i.swappedTo !== undefined).length;
}
