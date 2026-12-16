# Backlog (Vorschläge, nicht beauftragt)

Neue Ideen landen hier und werden erst nach Zustimmung umgesetzt.

| Nr. | Vorschlag | Anlass |
|---|---|---|
| 1 | Kompaktes QR-Format (Übungs-IDs statt Texte, Wörterbuch im Player) | Volles 8er-Paket braucht QR-Version 34 (L) bzw. 39 (M); vom Bildschirm schwer scanbar |
| 2 | Kurze Workout-IDs im Paket (`w1`…`w12`, eindeutig zusammen mit der Paket-UUID) | UUIDs kosten ca. 275 Zeichen Link (2.067 → 1.792) und drei QR-Versionen |
| 3 | `zod/mini` im Player statt voller Zod-Version | Player-JS 341 KB (104 KB gzip), Zod ist neben React ein großer Teil |
| 4 | Dependabot für npm und GitHub Actions | Konzept-v3 8.4 nennt es, war nicht Teil von Phase 0 |
| 5 | Eigene Subdomain oder Cloudflare Pages für den Player | Alle Pages-Projekte unter `seb-nsu.github.io` teilen Speicher und Service-Worker-Ursprung; außerdem kein `frame-ancestors` per `<meta>` möglich |
| 6 | Bilder der Free Exercise DB lokal ins Studio holen (nur die ~80 zugeordneten, Unlicense) | Studio-CSP erlaubt nur eigene Bilder; Pfade stehen schon in `imagesFedb` |
| 7 | Prüfen der Übungen direkt im Studio (Werte ändern, „geprüft“ setzen, schreibt `korrekturen.json`) | Phase 2 prüft über die JSON-Datei; 700 Übungen von Hand sind mühsam |
| 8 | KI-Prüfprompt für die Zusatzfelder (Liste exportieren, Antwort als `korrekturen.json` zurück) | Konzept nennt „KI-vorbefüllt, geprüft“; per Copy & Paste wie in Kap. 9 |
