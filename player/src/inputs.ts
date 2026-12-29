// Text inputs of the training and result forms. A wrong entry is reported, never dropped silently.

/** Load or reps as typed, e.g. "12,5". undefined: empty or not a number from 0 to 1000. */
export const numberOrUndefined = (s: string): number | undefined => {
  const t = s.trim().replace(",", ".");
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : undefined;
};

export const wholeOrUndefined = (s: string): number | undefined => (/^\d{1,5}$/.test(s.trim()) ? Number(s.trim()) : undefined);

/** "12:34" → seconds */
export const parseTime = (s: string): number | undefined => {
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(s.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};

export type InputKind = "kg" | "reps" | "whole" | "time";

/** Message for a wrong entry. Empty is always allowed. */
export function inputError(kind: InputKind, text: string): string | null {
  if (!text.trim()) return null;
  switch (kind) {
    case "kg":
      return numberOrUndefined(text) === undefined ? "Nur eine Zahl bis 1000, z. B. 12,5" : null;
    case "reps": {
      const n = wholeOrUndefined(text);
      return n === undefined || n > 1000 ? "Nur eine ganze Zahl bis 1000" : null;
    }
    case "whole":
      return wholeOrUndefined(text) === undefined ? "Nur eine ganze Zahl" : null;
    case "time":
      return parseTime(text) === undefined ? "Bitte als Minuten:Sekunden, z. B. 12:34" : null;
  }
}
