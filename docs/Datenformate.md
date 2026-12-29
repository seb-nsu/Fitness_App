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
  imagesFedb?: string[];      // Bildpfade in der Free Exercise DB; die Fotos werden nicht verwendet (Entscheidung 25)
  reviewed: boolean;          // true, wenn ein Mensch die Zusatzfelder geprüft hat
  source: { dataset: string; id: string; license: string; url?: string }[];
};
```

Nicht im Katalog: `mastered` und `preference`. Das sind persönliche Angaben und gehören in den Datenordner (Phase 3, Entscheidung 18).

## Orte und Vorlieben (Datenordner, seit Phase 3)

Persönlich, deshalb im Datenordner und nicht im Repo (Entscheidung 18). Schemata und Regeln in `shared/src/profile.ts`. Bearbeitet im Studio unter „Orte“ bzw. in der Übungs-Detailansicht.

```ts
// orte.json
type LocationsFile = { v: 1; locations: Location[] };   // 1–12 Orte
type Location = {
  id: string;                 // Kurzname, z. B. "zuhause", "arbeit" (keine UUID, damit lesbar)
  name: string;               // Zuhause, Arbeit, Studio, Outdoor
  equipment: {
    key: EquipmentKey;        // wie im Übungskatalog, ohne "bodyweight" (immer dabei)
    weightsKg?: number[];     // vorhandene Lasten, aufsteigend; leer = noch offen
    pairs?: boolean;          // Kurzhantel/Kettlebell je Gewicht doppelt vorhanden
    preference?: "favorite" | "dislike";   // fehlt = normal
  }[];
  options: { quiet?: boolean; smallSpace?: boolean; noFloor?: boolean; noJumping?: boolean };
  note?: string;
};

// vorlieben.json – nur Abweichungen von „normal“
type PreferencesFile = {
  v: 1;
  exercises: Record<ExerciseId, { preference?: "favorite" | "dislike" | "excluded"; mastered?: boolean }>;
};
```

**Regel „Übung geht an diesem Ort“** (`checkExercise`): jedes Equipment der Übung ist am Ort vorhanden (Körpergewicht immer); Übungen mit zwei Geräten (`implements: 2`) brauchen `pairs: true`; „leise“ schließt lauten Lärm aus, „kein Springen“ Sprünge, „keine Bodenübungen“ Boden, „wenig Platz“ großen Platzbedarf; „ausgeschlossen“ schließt aus. Gewicht für die Auswahl im Generator: Favorit 2, normal 1, ungern 0,3, multipliziert über Übung und Geräte.

## Workout-Paket (Rechner → Handy)

Kompakt halten, damit der Link kurz bleibt. Zwei Link-Formate, der Player liest beide:

| Format | Link | Kodierung |
|---|---|---|
| 1 (bis Dezember 2026) | `https://<player>/#p=<daten>` | JSON → deflate-raw → base64url |
| 2 (wird geschrieben) | `https://<player>/#p=2.<daten>` | Bytes mit Übungsnummern → deflate-raw → base64url |

Der Punkt kommt in base64url nicht vor, deshalb sind die Formate eindeutig zu unterscheiden. Format 2 (`shared/src/compact.ts`) ist verlustfrei: Name und Standard-Hinweis einer Übung werden zur Nummer aus `data/uebungen/woerterbuch.json`, häufige Wendungen des Generators („AMRAP “, „Kniebeuge“ …) zu einem Zeichen, alles andere bleibt Text. Nummern und Wendungen dürfen nur hinten ergänzt werden. Nach dem Lesen gilt für beide Formate dieselbe Zod-Prüfung und die Grenze von 64 KB als JSON. Im Datenordner (`pakete/<id>.json`) steht weiter das volle JSON mit Texten.

Workout-IDs neuer Pakete heißen `w1` bis `w12` und sind zusammen mit der Paket-ID eindeutig; ältere Pakete haben UUIDs.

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
  items: { block: number; item: number; swappedTo?: number; kg?: number; reps?: number[]; note?: string }[];  // seit Phase 5: kg = benutzte Last, reps = Wdh. je Satz (Kraftblöcke)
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
  orte.json                   Orte mit Equipment, Gewichten, Bedingungen (seit Phase 3)
  vorlieben.json              Vorliebe und „beherrscht“ je Übung (seit Phase 3)
  einstellungen.json          Generator, Design, Player-Adresse (seit Phase 4)
  pakete/details/<paketId>.json  Was der Generator zum Paket wusste (seit Phase 4)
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

## Einstellungen (Datenordner, seit Phase 4)

Schema in `shared/src/settings.ts`, bearbeitet im Studio unter „Einstellungen“. Fehlt die Datei, gelten die Vorschläge aus dem Konzept (`defaultSettings()`).

```ts
// einstellungen.json
type SettingsFile = {
  v: 1;
  generator: {
    packageSize: number;                 // 6–12, Standard 8
    mix: Record<Kind, number>;           // Anteile je Art, Standard metcon 3, strength 2, bodyweight 2, hybrid 0, easy 1
    targetMix: Record<Kind, number>;     // Prozent über historyDays, Standard 40 Kraft / 35 Metcon / 15 Bodyweight / 10 Locker
    balanceWithHistory: boolean;         // Paket Richtung Ziel-Mix verschieben
    progression?: boolean;               // seit v1.1, fehlt = an: Last/Wdh. aus dem letzten Ergebnis
    maxShift: number;                    // höchstens so viele Plätze (Standard 2)
    historyDays: number;                 // Standard 14
    windows: [number, number][];         // Zeitfenster in Minuten, Standard [30,45], [45,60]
    formats: ("amrap" | "emom" | "fortime")[];
    safety: {
      maxJumpExercises: number;          // je Workout im Hauptteil, Standard 2
      maxLoadedHinges: number;           // Standard 2
      maxOverhead: number;               // Standard 2
      maxHingeRepsAfterHeavy: number;    // Standard 10
      heavyDayRecoveryDays: number;      // Standard 2
      advancedOnlyIfMastered: boolean;   // Standard true
      complaintDays: number;             // Standard 7
    };
  };
  design: { theme: "dark" | "light"; accent: "orange" | "red" | "green" | "blue" };   // nur Studio
  playerUrl: string;                     // https, Standard https://seb-nsu.github.io/Fitness_App/
};

// pakete/details/<paketId>.json – nur im Datenordner, nie im Paket
type PackageDetails = {
  v: 1; packageId: string; seed: string; locationId: string; window: [number, number];
  workouts: { id: string; kind: Kind; load: 1 | 2 | 3; patterns: Pattern[];
              items: { block: number; item: number; id: ExerciseId; alt: ExerciseId[] }[];
              reasons: string[] }[];      // Begründung, kann Beschwerden nennen
};
```

Die Details-Datei verbindet Ergebnisse über `packageId` + `workoutId` mit Übungs-IDs und Bewegungsmustern. Daraus liest der Generator die Historie (Muster, Beintage). Ältere Pakete ohne Details zählen nur mit ihrer Art.
