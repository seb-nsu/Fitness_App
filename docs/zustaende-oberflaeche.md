# Zustände der Oberfläche: Lückenliste

Geprüft am 29.12.2026: jede Liste und jedes Formular in Studio und Player in fünf Zuständen (lädt, leer, Fehler, gefüllt, Extremfall). Grundlage sind Code und ein Durchlauf im Browser (Chromium, Studio mit Testordnern, Player im iPhone-Format, nur erfundene Daten).

Ziele: Hinweis nach 15 Sekunden Laden, Eingaben bleiben bei Fehlern erhalten, Formularfehler erscheinen erst nach Verlassen des Feldes.

Vorbild: [nexu-io/opengame](https://github.com/nexu-io/opengame), `library/design/craft` (`state-coverage.md`, `form-validation.md`), Commit `8b497f8fa76efedcfa763bd20bb793b12366e5a9`, Apache-2.0. Nur gelesen, die Regeln hier sind neu formuliert.

## Übersicht vor den Änderungen

✓ in Ordnung · ✗ Lücke (Nummer unten) · – kommt nicht vor

| Stelle | lädt | leer | Fehler | gefüllt | Extremfall |
|---|:---:|:---:|:---:|:---:|:---:|
| Studio: Ordner und Start | ✗ 1 | ✓ | ✓ | ✓ | ✓ |
| Studio: Historie | ✗ 1 | ✗ 7 | ✗ 2 | ✓ | ✗ 8 |
| Studio: Eingang einlesen | ✗ 1 | ✓ | ✓ | ✓ | ✓ |
| Studio: Übungsliste | ✗ 1 | ✗ 7 | ✗ 3 | ✓ | ✓ |
| Studio: Paket (Formular und Liste) | ✗ 1 | ✓ | ✗ 2, 3, 4 | ✓ | ✓ |
| Studio: Workout-Editor | – | ✓ | ✗ 5 | ✓ | ✓ |
| Studio: KI-Brücke | – | ✓ | ✗ 13 | ✓ | ✓ |
| Studio: Orte | ✗ 1 | ✓ | ✗ 2, 5, 6 | ✓ | ✓ |
| Studio: Einstellungen | ✗ 1 | ✓ | ✗ 2, 5 | ✓ | ✓ |
| Studio: Statistik | ✗ 1 | ✓ | ✗ 2 | ✓ | ✗ 8 |
| Player: Paket einfügen | – | ✓ | ✗ 10 | ✓ | ✓ |
| Player: Paketliste und Workout | – | ✓ | ✓ | ✓ | ✗ 8 |
| Player: Kraftsätze | – | – | ✗ 9 | ✓ | ✗ 8 |
| Player: Ergebnisformular | – | ✓ | ✗ 9, 12 | ✓ | ✗ 8 |
| Player: Ergebnisliste | – | ✗ 7 | ✗ 14 | ✓ | ✗ 8 |

## Kleine Lücken

Alle zehn sind in diesem Zug behoben und im Browser nachgeprüft.

| Nr. | Lücke | Beobachtet | Stand |
|---|---|---|---|
| 1 | Laden ohne Ende und ohne Hinweis | Hängt eine Datei (z. B. OneDrive), steht dauerhaft „Lade …“. Beim Start steht in den Reitern sogar „Erst den Datenordner wählen“, obwohl er gewählt ist | behoben: „Lade Datenordner …“, nach 15 s Hinweis mit Ausweg (`studio/src/States.tsx`) |
| 2 | Lesefehler sieht wie „leer“ oder „lädt“ aus | Ist `historie/` nicht lesbar, sagt die Statistik „Noch keine Trainings“, Orte und Einstellungen laden für immer. Bei ungültiger `orte.json` sagt „Paket“, man solle Orte anlegen | behoben: eigene Fehlerkarte mit Grund und „Noch einmal versuchen“ |
| 3 | Fehlender Übungskatalog | „Übungen“ zeigt eine englische Browsermeldung ohne Ausweg, „Paket“ lädt für immer | behoben: Fehlerkarte mit Grund und „Seite neu laden“ |
| 4 | Feld „Seed“ lässt sich nicht leeren | Beim Löschen springt sofort ein neuer Zufallswert hinein | behoben: Zufallswert erst nach Verlassen des Feldes |
| 5 | Formularfehler zum falschen Zeitpunkt und auf Englisch | Orte und Workout-Editor melden schon beim Tippen „Too small: expected string to have >=1 characters“; Einstellungen melden falsche Zahlen erst beim Speichern und nicht am Feld | behoben: Meldung am Feld nach dem Verlassen, verschwindet beim Korrigieren, Texte deutsch |
| 6 | Falsche Gewichte gehen still verloren | „4 abc“ und „Speichern“ meldet „Orte gespeichert“, ohne die Gewichte. Der Fehler bleibt stehen, auch wenn der Text schon stimmt | behoben: Meldung sagt, dass das Feld nicht übernommen ist, und verschwindet beim Korrigieren. „Speichern“ sperrt sie nicht |
| 7 | Leere Listen ohne nächsten Schritt | Suche ohne Treffer zeigt nur die Tabellenköpfe; Historie und Ergebnisliste sagen nicht, wie etwas hineinkommt | behoben |
| 8 | Lange Wörter sprengen das Layout | Name ohne Leerzeichen läuft aus der Karte, im Player verschwindet dabei die Vorgabe (Wdh, kg); Historie 468 px zu breit | behoben: Umbruch, 0 px zu breit |
| 9 | Player verwirft falsche Eingaben still | Zeit „12.3“ oder Gewicht „12kg“: Ergebnis wird ohne diesen Wert gespeichert, ohne Meldung | behoben: Meldung am Feld, Speichern erst mit gültiger oder leerer Eingabe |
| 10 | Player meldet „gespeichert“, obwohl der Speicher voll ist | Paket wäre nach dem Schließen weg | behoben: Meldung, dass das Paket nicht gespeichert ist |

## Größere Lücken

Nr. 11, 12 und 14 sind seit dem 30.12.2026 behoben, Nr. 13 ist nur ein Vorschlag.

| Nr. | Lücke | Warum nicht klein | Stand |
|---|---|---|---|
| 11 | Studio: Beim Wechsel des Reiters gehen ungespeicherte Änderungen verloren (Orte, Einstellungen, erzeugtes Paket) | Entwürfe müssten über die Ansichten hinweg gehalten werden | behoben: Reiter werden nur ausgeblendet (`studio/src/drafts.tsx`). Ein Neuladen der Seite verwirft Entwürfe weiterhin |
| 12 | Player: „Zurück zum Training“ oder ein Neuladen leert das Ergebnisformular | Der Entwurf müsste in die gespeicherte Sitzung (Datenformat); enthält auch Gesundheitsangaben | behoben: Entwurf liegt in der Sitzung und verschwindet mit ihr (`docs/OFFENE-FRAGEN.md` Nr. 2) |
| 13 | KI-Brücke: Verbietet der Browser die Zwischenablage, gibt es keinen anderen Weg an den Prompt | Braucht eine eigene Textanzeige | offen |
| 14 | Player: Ein einziges beschädigtes Ergebnis im Speicher lässt die ganze Liste leer erscheinen; das nächste Ergebnis überschreibt sie | Einzeln lesen und Beschädigtes sichern braucht eine Entscheidung zum Umgang damit | behoben: die übrigen erscheinen, Beschädigtes bleibt gespeichert und wird gemeldet (`docs/OFFENE-FRAGEN.md` Nr. 1) |
