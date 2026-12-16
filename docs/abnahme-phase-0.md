# Abnahme Phase 0 – Player auf dem iPhone

Gerät: iPhone 13 Pro, iOS ≥ 18.4 · Datum: ________ · iOS-Version: ________

Ziel: Klären, ob der Player auf dem echten iPhone so funktioniert wie geplant. Am Rechner ist alles getestet, was ohne iPhone geht (Tests, Headless-Chrome). Die Punkte unten lassen sich nur auf dem Gerät prüfen.

## Vorbereitung (am Rechner)

1. Repo auf GitHub anlegen und `phase-0` nach `main` bringen. Unter *Settings → Pages → Source* „GitHub Actions“ wählen. Die Action „Player auf GitHub Pages“ läuft dann beim nächsten Push oder von Hand (*Actions → Run workflow*).
   - Hinweis: Pages aus einem **privaten** Repo braucht GitHub Pro (oder höher). Ohne Pro den Player in ein eigenes öffentliches Repo legen (siehe Konzept-v3 8.3).
2. Link und QR-Code mit der echten Adresse erzeugen:
   `pnpm make-link -- --base https://seb-nsu.github.io/<repo>/`
   Ergebnis: `examples/out/paket-arbeit.link.txt` und `examples/out/paket-arbeit.qr-L.png`.
3. Den Link aufs iPhone bringen (Notiz in iCloud, Mail an dich selbst oder Nachricht).

Ankreuzen: ✅ klappt · ⚠️ klappt mit Einschränkung (Notiz) · ❌ klappt nicht

## Schritte

| Nr. | Schritt | Worauf achten | Ergebnis | Notiz |
|---|---|---|:---:|---|
| 1 | **Link öffnen** in Safari | Grüne Meldung „Paket ‚Arbeit‘ mit 8 Workouts gespeichert“, Liste mit 8 Workouts | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 1a | QR-Code (`qr-L.png`) vom Rechnerbildschirm mit der Kamera scannen | Erkennt die Kamera den Code (Version 34)? Wie lange dauert es? | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 2 | **Zum Home-Bildschirm**: Teilen → „Zum Home-Bildschirm“ → App vom Home-Bildschirm öffnen | Startet ohne Safari-Leiste. **Ist das Paket in der App schon da?** (Safari und Home-Bildschirm-App haben unter iOS ggf. getrennten Speicher.) Falls nicht: Link kopieren, in der App *Einstellungen und Status → Paket-Link einfügen* | ☐ ✅ ☐ ⚠️ ☐ ❌ | Paket direkt da: ja / nein |
| 2a | In der App unter *Einstellungen und Status* nachsehen | „Als Home-Bildschirm-App: ja“, „Offline bereit: ja“ | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 3 | **Flugmodus** an, App komplett schließen (App-Umschalter, hochwischen), neu öffnen | App startet, Liste ist da | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 4 | **Workout starten**: „Row & Swing“ → bei „Rudern“ eine Alternative wählen → „Training starten“ → „AMRAP starten“ | 10 s Vorlauf, Sprachansage „Achtung“, Pieptöne bei 3-2-1, „Los“ | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 5 | **Bildschirm bleibt an?** Handy 2–3 Minuten nicht berühren (Auto-Sperre z. B. 30 s) | Bildschirm geht nicht aus. Oben grün „☀︎ Bildschirm bleibt an“ | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 6a | **Ton, Stummschalter aus** (Klingeln an) | Pieptöne und Sprache hörbar | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 6b | **Ton, Stummschalter an**, Einstellung „Töne auch bei Stummschalter“ **an** (Standard) | Pieptöne trotzdem hörbar? Sprache hörbar? | ☐ ✅ ☐ ⚠️ ☐ ❌ | Töne: ja / nein · Sprache: ja / nein |
| 6c | Stummschalter an, Einstellung **aus** | Pieptöne still (erwartet) | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 6d | Musik aus einer anderen App läuft (z. B. Spotify), Timer läuft | Wird die Musik leiser, unterbrochen oder gemischt? | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 7 | **App wechseln und zurück**: während AMRAP läuft, 1–2 Min. in eine andere App, dann zurück | Restzeit stimmt mit der Uhr überein (vorher Uhrzeit merken). Bildschirm wieder wach gehalten (grünes Zeichen). Töne kommen wieder | ☐ ✅ ☐ ⚠️ ☐ ❌ | Abweichung: ___ s |
| 7a | Bildschirm sperren (Seitentaste), 1 Min. warten, entsperren | Restzeit stimmt, kein Nachholen alter Pieptöne | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 7b | Während das Training läuft, App im App-Umschalter schließen und neu öffnen | „Laufendes Training fortsetzen“, Timer läuft mit richtiger Zeit weiter | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 8 | „+1“ ein paar Runden zählen → „Training beenden“ → Werte eintragen → „Ergebnis speichern“ | Ergebnisliste zeigt „⏳ noch nicht gesendet“ | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 9 | **Ergebnis teilen in iCloud/OneDrive**: „Ergebnis teilen“ → „In Dateien sichern“ → Ordner `FITCORE-Eingang` | Teilen-Menü erscheint mit Datei `fitcore-ergebnis-….json` (nicht als Text). Datei landet im Ordner, Ergebnis zeigt „✓ gesendet“ | ☐ ✅ ☐ ⚠️ ☐ ❌ | iCloud / OneDrive |
| 9a | (Flugmodus noch an) Teilen in Dateien | Datei wird lokal abgelegt und später hochgeladen? | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 9b | Am Rechner die Datei öffnen | JSON lesbar, Inhalt passt (Runden, RPE, getauschte Übung) | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 10 | Weitere Timer kurz anspielen: „Bodyweight EMOM“ (Ansage „Minute 2“), „Lunch Chipper“ (For Time, „Fertig!“) | Ansagen pünktlich, Zeit wird ins Ergebnis übernommen | ☐ ✅ ☐ ⚠️ ☐ ❌ | |
| 11 | Neues Paket: Link erneut öffnen, während die Home-Bildschirm-App installiert ist | Öffnet iOS Safari statt der App? Dann „Paket-Link einfügen“ in der App testen | ☐ ✅ ☐ ⚠️ ☐ ❌ | öffnet in: Safari / App |

## Fragen, die die Abnahme beantworten soll

- Kommt ein neues Paket bequem in die Home-Bildschirm-App (Schritt 2 und 11)? Falls nur über Einfügen: Ist das im Alltag akzeptabel?
- Reicht der QR-Code mit dem vollen Paket (Version 34), oder brauchen wir das kompakte QR-Format mit Übungs-IDs (Konzept-v3 3.3)?
- Reichen Töne bei Stummschalter, oder braucht es Alternativen (größerer Bildschirm-Blitz)?

## Ergebnis

☐ Phase 0 bestanden, Studio kann gebaut werden
☐ Nacharbeit nötig: ______________________________________________
