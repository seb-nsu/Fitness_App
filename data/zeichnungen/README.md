# Strichzeichnungen

Eigene bewegte Zeichnungen für Übungen, angezeigt im Studio unter „Übungen“ (Filter „mit Zeichnung“) und im Reiter „Paket“ per Klick auf den Übungsnamen. Stand 01.01.2027: alle 718 Übungen.

- `<Übungs-ID>.svg` ist die Bewegung, `<Übungs-ID>.standbild.svg` zeigt zwei Haltungen nebeneinander. Das Standbild erscheint, wenn in Windows Animationen ausgeschaltet sind oder man „Anhalten“ klickt.
- Dateien nicht von Hand ändern, sondern `tools/strichzeichnungen.ts` anpassen und `node tools/strichzeichnungen.ts` ausführen. Das Werkzeug bricht mit einer Meldung ab, wenn ein Arm oder Bein zu lang wird, etwas im Boden steckt oder die Schleife springt. `--check` prüft nur, ob die Dateien aktuell sind.
- Die Bewegung steckt als SMIL in der Datei, ohne Skript.
- Ob die Technik fachlich richtig aussieht, hat noch kein Trainer beurteilt.
- Grenzen: jede Übung nur aus einer Richtung (seitliche Bewegungen von vorn, alle anderen von der Seite). Manche Übungen sehen deshalb gleich aus, zum Beispiel Latzug eng und breit oder Curls im Ober- und Untergriff: Griff und Handstellung sind in der Zeichnung nicht zu erkennen. Geräte sind vereinfacht, echte Maschinen sehen je nach Hersteller anders aus.
- `hinweise.json` nennt für Übungen mit gleicher Zeichnung, was dort nicht zu sehen ist (Griff, Gerät, Tempo). Das Studio zeigt den Hinweis unter dem Bild. Kommt eine neue gleich aussehende Zeichnung dazu, schlägt der Test fehl, bis sie einen Hinweis hat.

Lizenz: wie der eigene Code (MIT). Stilvorbild siehe `CREDITS.md`.
