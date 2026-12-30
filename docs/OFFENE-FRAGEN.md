# Offene Fragen

Annahmen, die ohne Vorgabe getroffen wurden. Passt eine nicht, hier vermerken und ändern.

| Nr. | Frage | Annahme bis dahin | Stelle |
|---|---|---|---|
| 1 | Was soll mit einem beschädigten Ergebnis im Speicher des Players geschehen? | Es bleibt unverändert auf dem Handy und wird unter „Ergebnisse“ gemeldet. Löschen oder Herausgeben gibt es nicht, die Meldung bleibt also stehen | `player/src/storage.ts` |
| 2 | Dürfen angefangene Eingaben im Ergebnisformular (auch Beschwerden) auf dem Handy zwischengespeichert werden? | Ja, zusammen mit dem laufenden Training. Nach „Ergebnis speichern“ oder „Abbrechen ohne Ergebnis“ sind sie weg. Fertige Ergebnisse mit denselben Angaben liegen dort schon heute | `player/src/storage.ts` |
| 3 | Was geschieht mit ungespeicherten Änderungen im Studio, wenn ein anderer Datenordner gewählt wird? | Sie werden verworfen, weil sie zum alten Ordner gehören | `studio/src/App.tsx` |
