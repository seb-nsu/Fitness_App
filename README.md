# FITCORE – persönliche Trainings-App

Rechner plant, Handy spielt ab.

- **Studio (Rechner, Windows):** lokale Web-App im Browser. Übungsdatenbank, Orte und Equipment, Generator, Historie, Statistik. Daten als JSON-Dateien in diesem Ordner (privates Git-Repo).
- **Player (iPhone):** eine statische Seite auf GitHub Pages. Empfängt ein Workout-Paket (6–12 Workouts für einen Ort und ein Zeitfenster) per Link oder QR-Code, läuft offline, gibt Ergebnisse als Datei über iCloud/OneDrive zurück.

## Ordner

| Pfad | Inhalt |
|---|---|
| `CLAUDE.md` | Regeln für Claude-Code-Sitzungen in diesem Projekt |
| `docs/Konzept-v3.md` | Maßgebliches Konzept (Architektur, Paket, Generator, Sicherheit, Roadmap) |
| `docs/Entscheidungen.md` | Getroffene Entscheidungen mit Begründung und verworfenen Alternativen |
| `docs/Datenformate.md` | Entwurf der Datenformate (Übung, Ort, Paket, Ergebnis) |
| `docs/Ergaenzungsliste.md` | Übungen, die in den Quellen fehlen und selbst gepflegt werden |
| `docs/Phase-0-Prompt.md` | Startprompt für die erste Claude-Code-Sitzung |
| `docs/abnahme-phase-0.md` | Abnahme des Players auf dem iPhone (zum Ankreuzen) |
| `docs/backlog.md` | Vorschläge, die noch nicht beauftragt sind |
| `shared/` | Typen und Zod-Schemata (Paket, Ergebnis), Paket-Kodierung, Tests |
| `player/` | iPhone-Player (Vite + React + TS), Service Worker, CSP |
| `tools/make-link.ts` | Link und QR-Code aus einer Paketdatei |
| `examples/` | Beispielpaket `paket-arbeit.json` (8 Workouts); `examples/out/` wird erzeugt |
| `docs/archiv/` | Ältere Konzeptstände inkl. Prüfbericht |
| `data/quellen/` | Unveränderte Kopien der Übungsdaten (Stand 16.12.2026) |
| `data/analyse/uebungen-orte.csv` | Alle 697 movekit-Übungen mit deutschem Namen, Muster, Equipment und Eignung für Zuhause/Arbeit (Excel-tauglich, `;`-getrennt) |
| `CREDITS.md` | Pflicht-Namensnennungen |

## Loslegen

1. Offene Punkte klären (`docs/Konzept-v3.md`, Kapitel 12): Browser, iCloud oder OneDrive, Gewichte.
2. Git initialisieren und privates Repo `seb-nsu/fitcore` anlegen (Name prüfen).
3. Claude Code in diesem Ordner starten und den Prompt aus `docs/Phase-0-Prompt.md` einfügen.
4. Player-Prototyp auf dem iPhone 13 Pro testen (Abnahmeschritte stehen im Prompt).

## Entwickeln

Voraussetzung: Node ≥ 22.18 und pnpm (`corepack enable`).

```
pnpm install
pnpm test            # Vitest in shared/ und player/
pnpm typecheck
pnpm dev:player      # Player lokal (ohne CSP und Service Worker)
pnpm build:player    # player/dist mit CSP und sw.js
pnpm make-link -- --base https://seb-nsu.github.io/<repo>/
```

## Stand

Phase 0 (Player-Prototyp) gebaut, Branch `phase-0`. Offen: Abnahme auf dem iPhone nach `docs/abnahme-phase-0.md`.
