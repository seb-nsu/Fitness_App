import { useState } from "react";
import type { Drawing } from "./drawings.ts";

/** Line drawing of an exercise. Who prefers reduced motion starts with the still picture. */
export function DrawingView({ drawing, name }: { drawing: Drawing; name: string }) {
  const [moving, setMoving] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  return (
    <figure className="drawing">
      <img src={moving ? drawing.moving : drawing.still} alt={`Strichzeichnung: ${name}`} />
      <figcaption>
        {drawing.hint && <p>Nicht zu sehen: {drawing.hint}</p>}
        <button className="link" onClick={() => setMoving(!moving)}>
          {moving ? "Anhalten" : "Bewegung zeigen"}
        </button>
      </figcaption>
    </figure>
  );
}
