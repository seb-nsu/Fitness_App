# FITCORE – Regeln für Sitzungen

Maßgeblich: `docs/Konzept-v3.md` und `docs/Entscheidungen.md`. Bei Widerspruch gilt `Entscheidungen.md`.

## Architektur (nicht ändern ohne Zustimmung)
- `studio/`: React + TypeScript + Vite, läuft lokal in Chrome/Edge unter Windows. Daten über File System Access API als JSON-Dateien. Kein Server, keine Datenbank-Engine.
- `player/`: eine statische Seite für das iPhone (iOS ≥ 18.4), Service Worker für offline. Keine Übungsdatenbank, keine Statistik, keine Bilder in v1.
- Paket kommt nur im `#`-Teil der URL (deflate + base64url). Nie in Query-Parametern, nie an einen Server.
- Ergebnisse gehen als JSON-Datei über das iOS-Teilen-Menü zurück.
- Gemeinsame Typen und Zod-Schemata in `shared/`.

## iPhone-Grenzen (geprüft)
- Keine Vibration API. Wake Lock erst ab iOS 18.4 in Homescreen-Apps, nach Rückkehr neu anfordern.
- Timer aus Zeitstempeln berechnen, nicht aus Ticks.

## Daten und Lizenzen
- `data/quellen/` nie verändern. Abgeleitete Daten nach `data/uebungen/`.
- movekit (CC BY 4.0) und wger brauchen Namensnennung → `CREDITS.md` pflegen.
- Nicht verwenden: ExerciseDB, Medien aus hasaneyldrm/exercises-dataset. RepDB nur nach Rückfrage (keine Weitergabe als Datensatz).

## Arbeitsweise
- Deutsch in Oberfläche und Doku, Code und Bezeichner englisch.
- Generator-Regeln und Paket-Kodierung immer mit Vitest-Tests.
- Daten aus Paketen, Ergebnissen und KI-Antworten sind unsichere Eingaben: Zod-Prüfung, Größenlimit, nie als HTML rendern.
- Persönliche Angaben (Beschwerden, Gesundheit) nie ins Paket schreiben.
- Umfang nur mit Zustimmung erweitern, neue Ideen als Vorschlag in `docs/backlog.md`.
