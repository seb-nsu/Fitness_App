import { useState } from "react";

// Form errors appear when a field is left, and disappear as soon as the input is right again.

/** Errors to show: known when the field was last left and still true now. */
export function stillWrong(shown: readonly string[], current: readonly string[]): string[] {
  return current.filter((e) => shown.includes(e));
}

/** `reveal` belongs into onBlur (and onto the save button). */
export function useErrorsAfterLeaving(current: readonly string[]): { errors: string[]; reveal: () => void } {
  const [shown, setShown] = useState<readonly string[]>([]);
  return { errors: stillWrong(shown, current), reveal: () => setShown(current) };
}

/** Error for a whole number between min and max. An empty number field arrives as NaN. */
export function numberError(value: number, min: number, max: number): string | null {
  if (!Number.isFinite(value)) return `Bitte eine Zahl von ${min} bis ${max} eingeben`;
  if (value < min || value > max) return `Erlaubt sind ${min} bis ${max}`;
  if (!Number.isInteger(value)) return "Bitte eine ganze Zahl eingeben";
  return null;
}
