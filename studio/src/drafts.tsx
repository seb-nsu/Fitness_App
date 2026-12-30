import { useCallback, useState, type ReactNode, type SetStateAction } from "react";

// Unsaved input survives switching tabs, a second read of the data folder and a failed save.

export interface DraftState<T> {
  /** Content of the saved version this draft started from. */
  base: string;
  draft: T;
}

/** A saved version with new content replaces the draft. The same content read again leaves the draft alone. */
export function adoptSaved<T>(state: DraftState<T>, saved: T): DraftState<T> {
  const base = JSON.stringify(saved);
  return base === state.base ? state : { base, draft: saved };
}

/** useState for a form whose starting values come from a file. */
export function useDraft<T extends object>(saved: T): [T, (next: SetStateAction<T>) => void] {
  const [state, setState] = useState<DraftState<T>>(() => ({ base: JSON.stringify(saved), draft: saved }));
  const current = adoptSaved(state, saved);
  if (current !== state) setState(current);
  const setDraft = useCallback(
    (next: SetStateAction<T>) => setState((s) => ({ ...s, draft: typeof next === "function" ? next(s.draft) : next })),
    [],
  );
  return [current.draft, setDraft];
}

/** Content of a tab. Built on the first visit, afterwards only hidden, so its inputs stay. */
export function KeptView(props: { active: boolean; visited: boolean; children: ReactNode }) {
  if (!props.active && !props.visited) return null;
  return (
    <div className="stack" hidden={!props.active}>
      {props.children}
    </div>
  );
}
