# Backlog (Vorschläge, nicht beauftragt)

Neue Ideen landen hier und werden erst nach Zustimmung umgesetzt.

| Nr. | Vorschlag | Anlass |
|---|---|---|
| 1 | Kompaktes QR-Format (Übungs-IDs statt Texte, Wörterbuch im Player) | Volles 8er-Paket braucht QR-Version 34 (L) bzw. 39 (M); vom Bildschirm schwer scanbar |
| 2 | Kurze Workout-IDs im Paket (`w1`…`w12`, eindeutig zusammen mit der Paket-UUID) | UUIDs kosten ca. 275 Zeichen Link (2.067 → 1.792) und drei QR-Versionen |
| 3 | `zod/mini` im Player statt voller Zod-Version | Player-JS 341 KB (104 KB gzip), Zod ist neben React ein großer Teil |
| 4 | ~~Dependabot für npm und GitHub Actions~~ → umgesetzt in `.github/dependabot.yml` | – |
| 4a | Typprüfung und Tests auch für Pull Requests in GitHub Actions | Sie laufen bisher nur nach dem Merge auf `main`; Dependabot-PRs kommen sonst ungetestet an |
| 5 | Eigene Subdomain oder Cloudflare Pages für den Player | Alle Pages-Projekte unter `seb-nsu.github.io` teilen Speicher und Service-Worker-Ursprung; außerdem kein `frame-ancestors` per `<meta>` möglich |
| 6 | Bilder der Free Exercise DB lokal ins Studio holen (nur die ~80 zugeordneten, Unlicense) | Studio-CSP erlaubt nur eigene Bilder; Pfade stehen schon in `imagesFedb` |
| 7 | Prüfen der Übungen direkt im Studio (Werte ändern, „geprüft“ setzen, schreibt `korrekturen.json`) | Phase 2 prüft über die JSON-Datei; 700 Übungen von Hand sind mühsam |
| 8 | KI-Prüfprompt für die Zusatzfelder (Liste exportieren, Antwort als `korrekturen.json` zurück) | Konzept nennt „KI-vorbefüllt, geprüft“; per Copy & Paste wie in Kap. 9 |
| 9 | ~~Doppelprogression~~ → in v1.1 umgesetzt (Entscheidung 22) | – |
| 10 | Ausführungshinweise im Paket kürzen oder für Warm-up/Cool-down weglassen | Generiertes 8er-Paket ergibt ca. 3.300–4.100 Zeichen Link (Phase-0-Beispiel 2.104); für QR (Phase 5) zu groß |
| 11 | Design-Einstellung auch im Player (Akzentfarbe im Paket oder eigene Einstellung) | Phase 4 wendet Design nur im Studio an |
| 12 | Workout-Arten Hybrid und Intervalle/Tabata mit eigenem Timer im Player | Hybrid steht im Mix auf 0; Player zeitet bisher AMRAP, EMOM, For Time |
| 13 | QR-Grenze (Version 25) als Einstellung | Generierte 8er-Pakete liegen bei Version 39–40 oder passen gar nicht; das Studio zeigt dann nur den Link |
| 14 | WOD-Archiv und NexoWOD-Import (eigene/archivierte WODs speichern und ins Paket holen) | Roadmap v1.1, auf Sebastians Wunsch (16.12.2026) zunächst nur Editor, Progression, KI-Brücke |
