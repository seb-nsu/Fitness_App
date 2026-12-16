# Startprompt Phase 0 – Player-Prototyp

Ungeprüft: Präfix des Slash-Befehls (`/workflow-plugin:team-entwicklung`) und ob das Workflow-Plugin in diesem Ordner geladen ist. Falls nicht, Prompt ohne erste Zeile verwenden.

```
/workflow-plugin:team-entwicklung   (Präfix prüfen)
Ziel: Klären, ob der iPhone-Player wie geplant funktioniert (Paket per Link, offline, Wake Lock, Ton, Ergebnis teilen), bevor das Studio gebaut wird. Grundlage: CLAUDE.md, docs/Konzept-v3.md Kap. 3, 7, 8.2; docs/Datenformate.md.
1. Gerüst: pnpm-Workspace mit shared/ (Typen + Zod für Package und Result) und player/ (Vite + React + TS). Nicht: studio/, Übungsdaten, Bilder.
2. Paket-Kodierung in shared/: encode/decode (JSON → deflate-raw → base64url), Größenlimit 64 KB, Zod-Prüfung. Mit Tests, inkl. Beispielpaket mit 8 Workouts und gemessener Linklänge.
3. Player: Paket aus #p= lesen und lokal speichern; Liste; Workout-Ansicht mit Alternativen; Timer für AMRAP, EMOM, For Time aus Zeitstempeln; Wake Lock; Countdown-Ton nach Antippen; Sprachansage; Ergebnis als Datei über navigator.share (Fallback: Download). Service Worker für offline. Strikte CSP. Nicht: Vibration, Statistik.
4. Skript tools/make-link: erzeugt aus examples/paket-arbeit.json Link und QR-Code (PNG). Messen: Linklänge, QR-Version.
5. GitHub Action: Build und Deploy von player/ auf GitHub Pages. Nur anlegen, nicht auslösen.
6. Abnahme durch Sebastian (iPhone 13 Pro, iOS ≥ 18.4), Schritte in docs/abnahme-phase-0.md: Link öffnen → Zum Home-Bildschirm → Flugmodus → Workout starten → Bildschirm bleibt an? → Ton mit Stummschalter an/aus? → App wechseln und zurück, Timer korrekt? → Ergebnis teilen in iCloud/OneDrive. Ergebnis je Schritt ankreuzen.
Abschluss: git init falls nötig, Branch phase-0, Commits lokal, kein Push. Zusammenfassung: Linklänge, QR-Version, Testergebnisse, Annahmen, was nur auf dem echten iPhone prüfbar ist.
```
