# Backlog (Vorschläge, nicht beauftragt)

Neue Ideen landen hier und werden erst nach Zustimmung umgesetzt.

| Nr. | Vorschlag | Anlass |
|---|---|---|
| 1 | ~~Kompaktes QR-Format~~ → umgesetzt (Entscheidung 23) | – |
| 2 | ~~Kurze Workout-IDs~~ → umgesetzt (Entscheidung 24) | – |
| 3 | `zod/mini` im Player statt voller Zod-Version | Player-JS 341 KB (104 KB gzip), Zod ist neben React ein großer Teil |
| 4 | ~~Dependabot für npm und GitHub Actions~~ → umgesetzt in `.github/dependabot.yml` | – |
| 4a | ~~Typprüfung und Tests auch für Pull Requests in GitHub Actions~~ → umgesetzt in `.github/workflows/tests.yml` | – |
| 5 | Eigene Subdomain oder Cloudflare Pages für den Player | Alle Pages-Projekte unter `seb-nsu.github.io` teilen Speicher und Service-Worker-Ursprung; außerdem kein `frame-ancestors` per `<meta>` möglich |
| 6 | ~~Bilder der Free Exercise DB ins Studio holen~~ → verworfen, Rechte an den Fotos ungeklärt; stattdessen eigene Zeichnungen (Entscheidung 25) | – |
| 7 | Prüfen der Übungen direkt im Studio (Werte ändern, „geprüft“ setzen, schreibt `korrekturen.json`) | Phase 2 prüft über die JSON-Datei; 700 Übungen von Hand sind mühsam |
| 8 | KI-Prüfprompt für die Zusatzfelder (Liste exportieren, Antwort als `korrekturen.json` zurück) | Konzept nennt „KI-vorbefüllt, geprüft“; per Copy & Paste wie in Kap. 9 |
| 9 | ~~Doppelprogression~~ → in v1.1 umgesetzt (Entscheidung 22) | – |
| 10 | Ausführungshinweise im Paket kürzen oder für Warm-up/Cool-down weglassen | Generiertes 8er-Paket ergibt ca. 3.300–4.100 Zeichen Link (Phase-0-Beispiel 2.104); für QR (Phase 5) zu groß |
| 11 | Design-Einstellung auch im Player (Akzentfarbe im Paket oder eigene Einstellung) | Phase 4 wendet Design nur im Studio an |
| 12 | Workout-Arten Hybrid und Intervalle/Tabata mit eigenem Timer im Player | Hybrid steht im Mix auf 0; Player zeitet bisher AMRAP, EMOM, For Time |
| 13 | QR-Grenze (Version 25) als Einstellung | Seit Entscheidung 23 passen auch 12 Workouts meist (Version 21–25); nur noch für Pakete mit vielen freien Texten interessant |
| 14 | WOD-Archiv und NexoWOD-Import (eigene/archivierte WODs speichern und ins Paket holen) | Roadmap v1.1, auf Sebastians Wunsch (16.12.2026) zunächst nur Editor, Progression, KI-Brücke |
| 15 | **Vorsichtiges Startgewicht**: Gibt es für eine Kraftübung noch kein Ergebnis, nicht das schwerste vorhandene Gewicht vorschlagen, sondern ein leichtes bis mittleres mit Hinweis „Gewicht herantasten“. Ab dem ersten Ergebnis übernimmt die Progression | Fällt zuhause kaum auf, im Fitnessstudio schon: In einer Probe mit Langhantel bis 100 kg und Kurzhanteln bis 40 kg bekamen 110 von 146 Kraftübungen das schwerste Gewicht, z. B. Bankdrücken 6 × 100 kg beim ersten Mal (`pickKg(…, 1)` in `strengthMain`). Idee: Startgewichte bei thegymguide.github.io. Körpergewicht nicht abfragen, keine fremden Krafttabellen übernehmen |
| 16 | **Warm-up und Cool-down passend zum Hauptteil**: Übungen bevorzugen, die die Hauptmuskeln des Workouts treffen | Auswahl ist bisher unabhängig vom Hauptteil. Probe über je 175 Workouts pro Ort: Bei 25–33 % trifft das Cool-down keinen Hauptmuskel, beim Warm-up bei 22–27 %. Idee: feste Zuordnung je Muskel bei thegymguide.github.io |
| 17 | **Dehnübungen ohne Gerät ergänzen** (ca. 8–10): Wade an der Wand, Quadrizeps im Stehen, Beinrückseite, Gesäß, Hüftbeuger, Brust im Türrahmen, Trizeps, Kindhaltung. Mit eigenem deutschem Text und Zeichnung | Nur 20 Übungen tragen das Muster „Dehnung“; eine Wadendehnung fehlt, Beinrückseite gibt es nur mit Schlingentrainer. Voraussetzung, damit Nr. 16 voll wirkt. Textgrundlage: Free Exercise DB (schon im Repo) |
| 18 | **Aufwärmsatz bei Kraft mit Gewicht**: vor Satz 1 ein leichter Satz mit etwa halbem Gewicht, ohne Wertung | Idee: thegymguide.github.io („one easy set of your first exercise“). Achtung: Der Player merkt sich je Übung nur ein Gewicht für alle Sätze, der Aufwärmsatz darf also nicht ins Protokoll |
| 19 | **Muskel-Filter und Muskelkarte**: Filter „Muskel“ im Reiter „Übungen“, dazu eine einfache Vorder- und Rückansicht, die das Volumen je Muskel einfärbt | Der Filter fehlt, die Karte steht im Konzept (Kap. 10), ist aber nur als Balken umgesetzt. Beide geprüften Projekte filtern nach Muskel. Eigene SVG-Zeichnung statt 3D-Modell |
| 20 | **Fortschritt auch ohne Gewicht**: Verlauf der besten Wiederholungen je Übung, dazu „neue Bestleistung“ beim Einlesen eines Ergebnisses | `exerciseProgress` lässt Übungen ohne Gewicht weg; Liegestütze oder Klimmzüge haben deshalb keinen Verlauf |
| 21 | **1RM bei einer Wiederholung** nicht hochrechnen | `estimated1rm(100, 1)` ergibt 103,3 statt 100 kg (Epley gilt erst ab 2 Wdh.) |
| 22 | **Automatischer Oberflächentest** für Studio und Player (Playwright: Seite lädt, kein seitliches Scrollen, Barrierefreiheit mit axe) | Idee: workout-guide. Bisher prüfen die Tests nur Logik. Nur sinnvoll, wenn an der Oberfläche weitergebaut wird |
