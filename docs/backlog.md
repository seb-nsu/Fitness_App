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
| 15 | ~~Vorsichtiges Startgewicht~~ → umgesetzt (Entscheidung 26) | – |
| 16 | ~~Warm-up und Cool-down passend zum Hauptteil~~ → umgesetzt (Entscheidung 27) | – |
| 17 | ~~Dehnübungen ohne Gerät~~ → umgesetzt, acht Übungen in `eigene.json` | – |
| 18 | ~~Aufwärmsatz bei Kraft mit Gewicht~~ → umgesetzt (Entscheidung 28) | – |
| 19 | ~~Muskel-Filter und Muskelkarte~~ → umgesetzt in den Reitern „Übungen“ und „Statistik“ | – |
| 20 | ~~Fortschritt auch ohne Gewicht~~ → umgesetzt, dazu neue Bestleistungen beim Einlesen | – |
| 21 | ~~1RM bei einer Wiederholung~~ → umgesetzt | – |
| 22 | ~~Automatischer Oberflächentest~~ → umgesetzt in `e2e/` (`pnpm test:e2e`, auch im Pull Request) | – |
