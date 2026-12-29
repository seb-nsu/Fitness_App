# Strichzeichnungen

Eigene bewegte Zeichnungen für Übungen, angezeigt im Studio unter „Übungen“ (Filter „mit Zeichnung“). Stand 29.12.2026: 262 von 710 Übungen. Weitere erst nach Sebastians Urteil zu diesen.

- `<Übungs-ID>.svg` ist die Bewegung, `<Übungs-ID>.standbild.svg` zeigt zwei Haltungen nebeneinander. Das Standbild erscheint, wenn in Windows Animationen ausgeschaltet sind oder man „Anhalten“ klickt.
- Dateien nicht von Hand ändern, sondern `tools/strichzeichnungen.ts` anpassen und `node tools/strichzeichnungen.ts` ausführen. Das Werkzeug bricht mit einer Meldung ab, wenn ein Arm oder Bein zu lang wird, etwas im Boden steckt oder die Schleife springt. `--check` prüft nur, ob die Dateien aktuell sind.
- Die Bewegung steckt als SMIL in der Datei, ohne Skript.
- Ob die Technik fachlich richtig aussieht, hat noch kein Trainer beurteilt.
- Grenzen: jede Übung nur aus einer Richtung (seitliche Bewegungen von vorn, alle anderen von der Seite), bisher nur Kettlebell, Kurzhantel, Langhantel, Klimmzugstange, Barren, Kabelzug, Landmine, gängige Studio-Maschinen, Laufband, Rudergerät, Widerstandsband, Stuhl, Box, Hantelbank und Springseil als Geräte.

Lizenz: wie der eigene Code (MIT). Stilvorbild siehe `CREDITS.md`.
