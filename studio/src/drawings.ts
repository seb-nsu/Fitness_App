// Own line drawings for some exercises, see data/zeichnungen/README.md. Vite lists the files at build time,
// so a new drawing shows up without any further entry.

import hints from "../../data/zeichnungen/hinweise.json";

const files = import.meta.glob<string>("../../data/zeichnungen/*.svg", { query: "?url", import: "default", eager: true });

export interface Drawing {
  /** Animated. */
  moving: string;
  /** Start and end position side by side. */
  still: string;
  /** What the drawing cannot show, for exercises that share the same picture. */
  hint?: string;
}

const byId = new Map<string, Drawing>();
for (const [path, url] of Object.entries(files)) {
  const name = path.slice(path.lastIndexOf("/") + 1, -".svg".length);
  if (name.endsWith(".standbild")) continue;
  const still = files[path.replace(/\.svg$/, ".standbild.svg")];
  if (still) byId.set(name, { moving: url, still, hint: (hints as Record<string, string>)[name] });
}

export const drawingOf = (exerciseId: string): Drawing | undefined => byId.get(exerciseId);
export const drawnIds = (): string[] => [...byId.keys()];
