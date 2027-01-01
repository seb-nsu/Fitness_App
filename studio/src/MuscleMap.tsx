import { muscleLabels, type Muscle } from "@fitcore/shared/exercise";

// Own simple drawing: one figure from the front, one from the back. Only the left half of each muscle is
// drawn, the right half is its mirror image. The colour is one hue from "none" to "most".

const BODY = [
  "M50 6c-6.500 0-10.500 4.500-10.500 11s4 12.500 10.500 12.500z",
  "M50 27h-5.500v8.500l-13 4.500c-6 2-9.500 6.500-10 13l-1.500 22-5.500 27c-.5 3 0 8 2.500 9s4.500-2 5-5l5.500-27 3.500-16 3 17-2.500 24-1.500 21 3 30 1 22-1.500 30c0 3-2 5-4 7.500h13l1.500-5 2.500-31-.5-24 4-36z",
];

const FRONT: [Muscle, string][] = [
  ["Neck", "M49.500 29.500h-4v6l4 3.500z"],
  ["Shoulders", "M34 40.500c-7 1-11.500 5.500-11.500 14l6.500-1.500 5-7z"],
  ["Chest", "M49.300 42.500l-13.800-1.500-5 11.500c1 8 6 11 11.500 11 4 0 6.500-1.500 7.300-4z"],
  ["Biceps", "M22 57l6.500-2c1.500 6 .5 12.500-3 17.500l-5-1.500z"],
  ["Forearms", "M20 73.500l5 1.500c-.5 9-3.500 17-7 24l-3-1c.5-9 2-17 5-24.500z"],
  ["Core", "M49.300 63.500c-3 3-8 3.500-14 .5l1.500 15-2 13.500c4 6 9 10.500 14.500 13.500z"],
  ["Adductors", "M48.500 110l-8-5.500c.5 12 2.500 24 5 32l2-7z"],
  ["Quadriceps", "M33.500 98c-3 15-3 31 .5 46.500l8.500 1.500 2-7c-4-12-6-24-6-35.500z"],
  ["Tibialis", "M34.500 156c-1.500 11 0 24 3 34l3.500-.5c1.500-12 1.500-24-.5-33.500z"],
];

const BACK: [Muscle, string][] = [
  ["Trapezius", "M49.300 30h-4v7l-12 4.500 10 4.500 6 21z"],
  ["Shoulders", "M32 41.500c-6 1.500-9.500 6-9.500 13.500l7-2 8-7z"],
  ["Back", "M42 47.500l-11.500 7c.5 9 2.500 17 5.500 24l12-2.500 1.300-6z"],
  ["Triceps", "M22 57.500l7-2c1.500 6 .5 12.500-3 17.500l-5.500-1.500z"],
  ["Forearms", "M20 74l5.500 1.500c-.5 9-3.500 17-7.500 23.500l-3-1c.5-9 2-17 5-24z"],
  ["Lower Back", "M49.300 78.500l-13 2.500-1 11c5 .5 10 1.500 14 4z"],
  ["Glutes", "M49.300 98.500c-5-3-10-4-15-4-3.500 7-3.500 14-1 19.500 5.500 3 11.500 2.500 15 .5z"],
  ["Hamstrings", "M33 117c-1 11-.5 21 1.500 29l9.500.5c2-9 3.500-19 4-29.500-4.500 1.500-10 1.500-15 0z"],
  ["Calves", "M34.500 151c-3 10-2 22 2 32l4.500-.5c3-10 3.500-22 1.500-31.500z"],
];

export const sets = (n: number) => `${n.toLocaleString("de-DE")} ${n === 1 ? "Satz" : "Sätze"}`;

function Figure(props: { x: number; label: string; shapes: [Muscle, string][]; volume: ReadonlyMap<Muscle, number>; max: number; onMuscle: (m: Muscle) => void }) {
  return (
    <g transform={`translate(${props.x} 0)`}>
      {BODY.map((d) => (
        <g key={d} className="map-body">
          <path d={d} />
          <path d={d} transform="translate(100 0) scale(-1 1)" />
        </g>
      ))}
      {props.shapes.map(([muscle, d]) => {
        const n = props.volume.get(muscle) ?? 0;
        // From 25 % upwards, so that even a little work differs from none.
        const share = n > 0 ? 25 + (75 * n) / props.max : 0;
        return (
          <g key={muscle} className="map-muscle" style={{ fill: `color-mix(in srgb, var(--accent) ${share}%, var(--line))` }} onClick={() => props.onMuscle(muscle)}>
            <title>{`${muscleLabels[muscle]}: ${n > 0 ? sets(n) : "nicht trainiert"}`}</title>
            <path d={d} />
            <path d={d} transform="translate(100 0) scale(-1 1)" />
          </g>
        );
      })}
      <text x={50} y={223} textAnchor="middle">
        {props.label}
      </text>
    </g>
  );
}

/** Volume per muscle on a front and a back view. The bars next to it hold the same numbers as text. */
export function MuscleMap(props: { volume: readonly { muscle: Muscle; sets: number }[]; onMuscle: (m: Muscle) => void }) {
  const volume = new Map(props.volume.map((v) => [v.muscle, v.sets]));
  const max = Math.max(1, ...volume.values());
  return (
    <figure className="muscle-map">
      <svg viewBox="0 0 210 228" role="img" aria-label="Muskelkarte von vorn und hinten, Zahlen stehen in den Balken daneben">
        <Figure x={0} label="vorn" shapes={FRONT} volume={volume} max={max} onMuscle={props.onMuscle} />
        <Figure x={110} label="hinten" shapes={BACK} volume={volume} max={max} onMuscle={props.onMuscle} />
      </svg>
      <figcaption className="muted small">
        <span className="map-scale" aria-hidden="true" /> wenig bis viel ({sets(max)})
      </figcaption>
    </figure>
  );
}
