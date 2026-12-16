import { useState } from "react";
import type { PackageWorkout } from "@fitcore/shared";
import { prescription } from "./format.ts";

export function ItemRows(props: {
  block: number;
  items: PackageWorkout["b"][number]["x"];
  swaps: Record<string, number>;
  onSwap?: (key: string, alt: number | null) => void;
  /** Timed exercises outside AMRAP/EMOM/For Time get a countdown button. */
  onTimed?: (key: string, label: string, seconds: number) => void;
  activeClock?: string | undefined;
}) {
  return (
    <ul className="items">
      {props.items.map((item, i) => {
        const key = `${props.block}.${i}`;
        const chosen = props.swaps[key];
        const shown = chosen !== undefined && item.alt?.[chosen] ? item.alt[chosen] : item;
        return (
          <li key={key} className={chosen !== undefined ? "swapped" : ""}>
            <div className="item-main">
              <span className="item-name">{shown.n}</span>
              <span className="item-rx">{prescription(shown)}</span>
            </div>
            {chosen !== undefined && <div className="muted small">statt {item.n}</div>}
            {props.onTimed && shown.s !== undefined && (
              <button className={`chip timed ${props.activeClock === key ? "on" : ""}`} onClick={() => props.onTimed!(key, shown.n, shown.s!)}>
                ▶ {shown.s} s
              </button>
            )}
            {item.cue && chosen === undefined && <div className="cue">{item.cue}</div>}
            {item.alt && props.onSwap && (
              <div className="alts">
                <span className="muted small">Besetzt?</span>
                {item.alt.map((a, ai) => (
                  <button key={ai} className={`chip ${chosen === ai ? "on" : ""}`} onClick={() => props.onSwap!(key, chosen === ai ? null : ai)}>
                    {chosen === ai ? "✓ " : "→ "}
                    {a.n}
                  </button>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function useSwaps(initial: Record<string, number>) {
  const [swaps, setSwaps] = useState(initial);
  const onSwap = (key: string, alt: number | null) =>
    setSwaps((prev) => {
      const next = { ...prev };
      if (alt === null) delete next[key];
      else next[key] = alt;
      return next;
    });
  return [swaps, onSwap, setSwaps] as const;
}
