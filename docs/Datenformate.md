# Datenformate (Entwurf)

Grundlage für `shared/` (TypeScript-Typen + Zod-Schemata). Jede Datei bzw. jedes Paket trägt `schemaVersion`. Alle IDs sind UUIDs, außer Übungs-IDs (Slug aus movekit oder `own-<slug>`).

## Übung (`data/uebungen/uebungen.json`, nur Studio)

Seit Phase 2. Schema in `shared/src/exercise.ts`, Aufbau in `shared/src/exercise-build.ts`. Die Datei wird erzeugt (`pnpm build:uebungen`) und nicht von Hand geändert; ein Test prüft, dass sie zum Stand der Quellen passt. Gepflegt werden drei Dateien daneben, siehe `data/uebungen/README.md`.

```ts
type ExerciseCatalog = {
  v: 1;
  note: string;
  sources: { dataset: "movekit" | "free-exercise-db" | "own"; name: string; url: string; license: string; retrieved: string; attribution?: string }[];
  exercises: Exercise[];      // nach id sortiert
};

type Exercise = {
  id: string;                 // movekit-Slug oder "own-<slug>"
  nameDe: string; nameEn: string; aliases: string[];
  patterns: Pattern[];        // Squat | Hinge | Push | Pull | Lunge | Core | Carry | Cardio | Plyometric | Rotation | Mobility | Stretch | Isolation | HipAbduction
  equipment: EquipmentKey[];  // z. B. "dumbbell", "kettlebell", "band", "slider", "rower"; "bodyweight" nur allein
  implements?: 1 | 2;         // 2 = ein Paar (zwei Kurzhanteln)
  difficulty: "beginner" | "intermediate" | "advanced";
  unilateral: boolean;
  primaryMuscles: Muscle[]; secondaryMuscles: Muscle[];   // movekit-Muskelnamen, deutsche Labels in shared
  met?: number;
  // per Regel vorbefüllt, in korrekturen.json überschreibbar:
  load: "low" | "medium" | "high";
  impact: boolean;            // Springen
  noise: "low" | "medium" | "high";
  space: "small" | "medium" | "large";
  floor: boolean;             // Bodenkontakt nötig
  secondsPerRep?: number;
  measure: ("reps" | "time" | "distance" | "calories" | "weight")[];   // erste = Standard
  easier: string[]; harder: string[]; alternatives: string[];        // IDs im Katalog
  cueDe?: string;             // eine Zeile Ausführungshinweis, geht später ins Paket
  descriptionDe?: string;     // movekit-Beschreibung (deutsch)
  instructionsEn?: string[];  // Free Exercise DB
  imagesFedb?: string[];      // Bildpfade in der Free Exercise DB, nicht mitgeliefert
  reviewed: boolean;          // true, wenn ein Mensch die Zusatzfelder geprüft hat
  source: { dataset: string; id: string; license: string; url?: string }[];
};
```

Nicht im Katalog: `mastered` und `preference`. Das sind persönliche Angaben und gehören in den Datenordner (Phase 3, Entscheidung 18).

## Ort (`data/orte.json`)

```ts
type Location = {
  id: string; name: string;   // Zuhause, Arbeit, Studio, Outdoor
  equipment: { key: string; weightsKg?: number[]; pairs?: boolean; preference?: "favorite"|"normal"|"dislike" }[];
  options: { quiet?: boolean; smallSpace?: boolean; noFloor?: boolean; noJumping?: boolean };
};
```

## Workout-Paket (Rechner → Handy)

Kompakt halten, damit der Link kurz bleibt. Kodierung: JSON → deflate-raw → base64url → `https://<player>/#p=<daten>`.

```ts
type Package = {
  v: 1;                       // schemaVersion
  id: string;                 // UUID
  created: string;            // ISO-Datum
  loc: string;                // Ortsname
  win: [number, number];      // Zeitfenster in Minuten, z. B. [30, 45]
  w: PackageWorkout[];        // 6–12
};
type PackageWorkout = {
  id: string; name: string;
  kind: "metcon" | "strength" | "bodyweight" | "hybrid" | "easy";
  min: number;                // geschätzte Dauer
  load: 1 | 2 | 3;
  best?: string;              // bisheriger Bestwert als Text
  b: Block[];                 // Warm-up, Hauptteil, Cool-down
};
type Block = {
  t: "warmup" | "strength" | "metcon" | "cooldown";
  fmt?: "amrap" | "emom" | "fortime" | "intervals" | "sets" | "tabata";
  cap?: number;               // Minuten
  rounds?: number;
  x: Item[];
};
type Item = {
  n: string;                  // Anzeigename deutsch
  r?: number; s?: number; m?: number; cal?: number;   // Wdh, Sekunden, Meter, Kalorien
  kg?: number;
  cue?: string;
  alt?: { n: string; r?: number; s?: number; m?: number; kg?: number }[]; // 1–2 Alternativen
};
```

Nie im Paket: Beschwerden, Gesundheitsangaben, Historie außer `best`.

## Ergebnis (Handy → Rechner)

Datei `fitcore-ergebnis-<yyyy-mm-dd>-<kurzid>.json`:

```ts
type Result = {
  v: 1;
  id: string;                 // UUID des Ergebnisses
  packageId: string; workoutId: string;
  started: string; finished: string;  // ISO
  score?: { rounds?: number; reps?: number; timeSec?: number; text?: string };
  items: { block: number; item: number; swappedTo?: number; kg?: number; reps?: number[]; note?: string }[];
  rpe?: number;               // 1–10
  complaint?: { area: string; note?: string };  // wird nur in die Historie übernommen
  note?: string;
};
```

Import am Rechner: Schema prüfen → Duplikat über `id` erkennen → in `historie/<jahr>/<id>.json` im Datenordner ablegen → Datei im Eingangsordner nach `erledigt/` verschieben. Ungültige Dateien (kein JSON, falsches Schema, größer als 256 KB, Ende vor Start) wandern nach `fehlerhaft/`. Andere Dateien und Unterordner im Eingang werden ignoriert. `<jahr>` ist das Jahr von `finished`.

## Datenordner des Studios (seit Phase 1)

Eigener Ordner, getrennt vom öffentlichen Code-Repo (Entscheidung 18). Schemata in `shared/src/studio.ts`.

```text
<Datenordner>/
  fitcore-daten.json          { v: 1, app: "fitcore-studio", created }  – Kennung, dass der Ordner richtig ist
  pakete/<paketId>.json       Paket wie im Link (Package), zum Zuordnen der Ergebnisse
  historie/<jahr>/<id>.json   HistoryEntry, ein Training pro Datei
```

```ts
type HistoryEntry = {
  v: 1;
  importedAt: string;         // ISO
  sourceFile: string;         // Dateiname im Eingang
  workout?: { name: string; kind: PackageWorkout["kind"]; loc: string };  // aus dem Paket, falls vorhanden
  result: Result;             // unverändert
};
```

Grenzen beim Lesen: Ergebnis 256 KB, Paket 512 KB, Historien-Datei 512 KB.
