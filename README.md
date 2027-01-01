# FITCORE – persönliche Trainings-App

Rechner plant, Handy spielt ab.

- **Studio (Rechner, Windows, Microsoft Edge):** lokale Web-App im Browser. Übungsdatenbank, Orte und Equipment, Generator, Historie, Statistik. Daten als JSON-Dateien in einem eigenen Datenordner (nicht in diesem öffentlichen Repo; später privates Git-Repo).
- **Player (iPhone):** eine statische Seite auf GitHub Pages. Empfängt ein Workout-Paket (6–12 Workouts für einen Ort und ein Zeitfenster) per Link oder QR-Code, läuft offline, gibt Ergebnisse als Datei über OneDrive zurück.

## Ordner

| Pfad | Inhalt |
|---|---|
| `CLAUDE.md` | Regeln für Claude-Code-Sitzungen in diesem Projekt |
| `docs/Konzept-v3.md` | Maßgebliches Konzept (Architektur, Paket, Generator, Sicherheit, Roadmap) |
| `docs/Entscheidungen.md` | Getroffene Entscheidungen mit Begründung und verworfenen Alternativen |
| `docs/Datenformate.md` | Datenformate (Übung, Orte und Vorlieben, Paket, Ergebnis, Datenordner) |
| `docs/Ergaenzungsliste.md` | Übungen, die in den Quellen fehlen und selbst gepflegt werden |
| `docs/Phase-0-Prompt.md` | Startprompt für die erste Claude-Code-Sitzung |
| `docs/abnahme-phase-0.md` | Abnahme des Players auf dem iPhone (zum Ankreuzen) |
| `docs/backlog.md` | Vorschläge, die noch nicht beauftragt sind |
| `docs/OFFENE-FRAGEN.md` | Getroffene Annahmen, die noch zu bestätigen sind |
| `shared/` | Typen und Zod-Schemata (Paket, Ergebnis, Studio-Dateien), Paket-Kodierung, Tests |
| `player/` | iPhone-Player (Vite + React + TS), Service Worker, CSP |
| `studio/` | Studio am Rechner (Vite + React + TS), Ordnerzugriff, Ergebnis-Import, Tests |
| `tools/make-link.ts` | Link und QR-Code aus einer Paketdatei |
| `examples/` | Beispielpaket `paket-arbeit.json` (8 Workouts); `examples/out/` wird erzeugt |
| `docs/archiv/` | Ältere Konzeptstände inkl. Prüfbericht |
| `data/quellen/` | Unveränderte Kopien der Übungsdaten (Stand 16.12.2026) |
| `data/uebungen/` | Übungskatalog `uebungen.json` (erzeugt) und die Pflegedateien Auswahl, eigene Übungen, Korrekturen; siehe `data/uebungen/README.md` |
| `tools/build-exercises.ts` | Erzeugt den Übungskatalog (`pnpm build:uebungen`) |
| `data/analyse/uebungen-orte.csv` | Alle 697 movekit-Übungen mit deutschem Namen, Muster, Equipment und Eignung für Zuhause/Arbeit (Excel-tauglich, `;`-getrennt) |
| `CREDITS.md` | Pflicht-Namensnennungen |

## Loslegen

1. Repo klonen: `git clone https://github.com/seb-nsu/Fitness_App.git`
2. Studio einrichten, siehe „Studio einrichten (einmalig)“ unten. Was noch einzutragen ist (Gewichte, Studioausstattung, beherrschte Skills), steht in `docs/Konzept-v3.md`, Kapitel 12.
3. Player auf dem iPhone testen: `docs/abnahme-phase-0.md`.

## Entwickeln

Voraussetzung: Node ≥ 22.18 und pnpm (`corepack enable`).

```
pnpm install
pnpm test            # Vitest in shared/, player/ und studio/
pnpm test:e2e        # baut beides und prüft die Oberfläche im Browser (Playwright, axe)
pnpm typecheck
pnpm dev:player      # Player lokal (ohne CSP und Service Worker)
pnpm build:player    # player/dist mit CSP und sw.js
pnpm studio          # Studio bauen und unter http://localhost:5180 starten (in Edge öffnen; bequemer: "Studio starten.cmd")
pnpm dev:studio      # Studio im Entwicklungsmodus, gleiche Adresse
pnpm build:uebungen  # Übungskatalog aus data/quellen und den Pflegedateien neu erzeugen
pnpm make-link -- --base https://seb-nsu.github.io/<repo>/
```

## Studio einrichten (einmalig)

1. **OneDrive am iPhone:** OneDrive-App installieren und anmelden. In OneDrive den Ordner `FITCORE-Eingang` anlegen.
2. **Ergebnis senden:** Im Player „Ergebnis teilen“ → „In Dateien sichern“ → OneDrive → `FITCORE-Eingang`. iOS merkt sich den Ordner.
3. **Datenordner am PC:** einen leeren Ordner anlegen, z. B. `E:\Claude\Fitcore-Daten`. Nicht im Code-Repo, nicht im OneDrive-Eingang.
4. Studio starten: Doppelklick auf `Studio starten.cmd` im Repo-Ordner. Der Starter findet pnpm, beendet ein noch laufendes Studio, baut neu und öffnet `http://localhost:5180` in **Edge**. Das schwarze Fenster offen lassen. Einmalig eine Desktop-Verknüpfung anlegen: `powershell -ExecutionPolicy Bypass -File tools\studio-starten.ps1 -Verknuepfung`. (Von Hand geht weiter `pnpm studio`.)
5. Datenordner wählen → „Als FITCORE-Datenordner einrichten“. Eingangsordner wählen: `OneDrive\FITCORE-Eingang`.
6. Unter „Orte“ einmal „Orte aus Vorlage anlegen“ und die Gewichte eintragen (Kurzhanteln zuhause und Arbeit, Kettlebell Arbeit). Speichern nicht vergessen.
7. Unter „Einstellungen“ stehen Paket-Mix, Ziel-Mix, Zeitfenster, Formate, Sicherheitsregeln, Design und Player-Adresse. Startwerte sind die Vorschläge aus dem Konzept; „Speichern“ legt `einstellungen.json` an.
8. Edge fragt beim ersten Mal, ob der Zugriff dauerhaft gelten soll: „Bei jedem Besuch zulassen“ wählen, sonst kommt nach jedem Neustart der Knopf „Zugriff erlauben“.

Beim Start liest das Studio den Eingang automatisch ein. Übernommene Dateien landen in `FITCORE-Eingang\erledigt`, ungültige in `FITCORE-Eingang\fehlerhaft`. Damit Ergebnisse einem Workout-Namen zugeordnet werden, die Paketdatei (z. B. `examples/paket-arbeit.json`) einmal über „Paketdatei hinzufügen“ übernehmen; seit Phase 4 legt das Studio generierte Pakete selbst dort ab.

## Stand

Phase 0 (Player) abgeschlossen und auf GitHub Pages. Phase 1 (Studio-Gerüst, Datenordner, Ergebnis-Import aus OneDrive) gebaut. Phase 2 (Übungskatalog, 718 Übungen, Reiter „Übungen“) gemergt. Phase 3 (Orte, Equipment, Gewichte, Vorlieben, Reiter „Orte“) gemergt. Phase 4 (Generator, Reiter „Paket“ und „Einstellungen“) gemergt. Phase 5 (QR-Code im Studio, Player: Kraftsätze mit Pausen-Timer, Zeit-Übungen mit Countdown, kg und Wdh. im Ergebnis) gebaut. Phase 6 (Reiter „Statistik“: Kalender, Ziel-Mix Ist/Soll, Gewichtsverlauf mit geschätztem 1RM, Rekorde, Volumen je Muskel, genutzte Alternativen; Bestwert im Paket) gebaut. v1.1 (Workout-Editor, Doppelprogression, KI-Brücke im Reiter „Paket“) gebaut. Seit 01.01.2027: vorsichtiges Startgewicht, Aufwärmsatz, passendes Warm-up und Cool-down, Muskel-Filter und Muskelkarte, Verlauf ohne Gewicht, neue Bestleistungen, Oberflächentest.

### v1.1 im Reiter „Paket“

- **Bearbeiten** je Workout: Name, Art, Dauer, Blöcke, Formate, Mengen, kg aus den vorhandenen Gewichten; Übungen ersetzen oder hinzufügen (nur was am Ort geht). „+ Eigenes Workout“ baut eins von Hand, „✕“ nimmt eins aus dem Paket.
- **Progression:** Kraftübungen übernehmen Gewicht und Wdh. aus dem letzten Ergebnis (alle Sätze geschafft → nächstes Gewicht). Unter „Einstellungen“ abschaltbar.
- **KI-Brücke:** „Prompt kopieren“, in Claude/ChatGPT/Gemini einfügen, Antwort zurück einfügen, „Antwort prüfen“. Übernommen wird nur, was Format, Ort, Gewichte und Sicherheitsregeln erfüllt. Beschwerden und Notizen kommen nie in den Prompt.

### Paket erzeugen (seit Phase 4)

Reiter „Paket“: Ort, Zeitfenster und Anzahl wählen → „Generieren“. Einzelne Workouts „Sperren“ oder „Tauschen“, „Neu würfeln“ behält gesperrte. „Paket speichern und Link kopieren“ legt `pakete/<id>.json` und `pakete/details/<id>.json` im Datenordner ab und kopiert den Player-Link. Gleicher Seed und gleiche Eingaben ergeben dasselbe Paket. Die Begründung je Workout bleibt im Studio.

## Lizenz

Der eigene Code steht unter der [MIT-Lizenz](LICENSE). Sie gilt nicht für die übernommenen Übungsdaten in `data/`: MoveKit steht unter CC BY 4.0, Free Exercise DB unter der Unlicense. Quellen und Namensnennung stehen in [CREDITS.md](CREDITS.md).
