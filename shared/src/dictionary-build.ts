import { z } from "./zod.ts";
import { EXERCISE_ID, type Exercise } from "./exercise.ts";
import { itemCue, itemName } from "./generator.ts";

// Builds data/uebungen/woerterbuch.json: the numbered exercise texts for the compact link format
// (compact.ts). The position in the list is the exercise number, so the list only ever grows:
// numbers are never reused, reordered or removed, otherwise old links would show other exercises.

export const DICTIONARY_FILE = "data/uebungen/woerterbuch.json";

/** [exercise id, name as in the package, standard cue as in the package] */
export type DictionaryEntry = [id: string, name: string, cue?: string];

export const dictionarySchema = z
  .object({
    v: z.literal(1),
    note: z.string().max(300),
    entries: z.array(z.tuple([z.string().max(80).regex(EXERCISE_ID), z.string().min(1).max(80)]).or(z.tuple([z.string().max(80).regex(EXERCISE_ID), z.string().min(1).max(80), z.string().min(1).max(200)]))).max(5000),
  })
  .refine((d) => new Set(d.entries.map((e) => e[0])).size === d.entries.length, { message: "Übungs-ID doppelt" });
export type Dictionary = { v: 1; note: string; entries: DictionaryEntry[] };

const NOTE =
  "Erzeugt mit pnpm build:uebungen. Die Position ist die Übungsnummer in Paket-Links: nie umsortieren oder löschen. Namen teils von MoveKit (https://movekit.com), CC BY 4.0.";

/** Updates texts, keeps every existing position (also of removed exercises) and appends new exercises. */
export function buildDictionary(exercises: readonly Exercise[], previous: Dictionary | null): Dictionary {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const entry = (ex: Exercise): DictionaryEntry => {
    const cue = itemCue(ex)?.trim();
    return cue ? [ex.id, itemName(ex), cue] : [ex.id, itemName(ex)];
  };
  const entries = (previous?.entries ?? []).map((old) => {
    const ex = byId.get(old[0]);
    return ex ? entry(ex) : old;
  });
  const known = new Set(entries.map((e) => e[0]));
  for (const ex of exercises) if (!known.has(ex.id)) entries.push(entry(ex));
  return { v: 1, note: NOTE, entries };
}

export function serializeDictionary(d: Dictionary): string {
  const lines = d.entries.map((e) => `    ${JSON.stringify(e)}`);
  return `{\n  "v": 1,\n  "note": ${JSON.stringify(d.note)},\n  "entries": [\n${lines.join(",\n")}\n  ]\n}\n`;
}
