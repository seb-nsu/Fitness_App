# Entscheidungen

Stand 16.12.2026 (Nr. 16–18 aus Phase 1, Nr. 19–20 aus Phase 4, Nr. 21–22 aus v1.1, Nr. 23–24 vom 29.12.2026). Neue Entscheidungen unten anhängen, alte nicht löschen, sondern als „ersetzt durch Nr. X“ markieren.

| Nr. | Entscheidung | Begründung | Verworfen |
|---|---|---|---|
| 1 | Eigene App statt Abos (Freeletics, NexoWOD, SugarWOD) | Unabhängigkeit, eigene Daten | – |
| 2 | Keine Garmin-Anbindung | Nicht benötigt | FIT-Import, Garmin Connect API |
| 3 | Keine Ernährung, keine Mehrbenutzer, keine Community | Fokus Training | – |
| 4 | Generator regelbasiert, ohne KI | Offline, nachvollziehbar, kostenlos | KI als Pflichtbestandteil |
| 5 | KI optional, anbieterunabhängig, per Copy & Paste (Claude-Abo) | Abo enthält keine API; keine laufenden Kosten | API-Anbindung (später möglich) |
| 6 | **Rechner plant, Handy spielt ab** (ersetzt PWA mit voller Datenbank auf dem iPhone) | Handy-Teil so klein wie möglich; Rechner läuft abends | Vollständige iPhone-PWA, Capacitor/SQLite, eigener Server, Docker, PostgreSQL |
| 7 | Workout-Paket: 6–12 Workouts für **einen** vorab gewählten Ort und **ein** Zeitfenster (z. B. 30–45 oder 45–60 Min.) | Ort und Zeit sind meist vorher bekannt | Paket für alle Orte |
| 8 | Paket im `#`-Teil der URL, Übertragung per Link oder QR-Code | Wird nicht an Server gesendet; Player braucht keine Daten | Cloud-Sync, Server-API |
| 9 | Ergebnisse als Datei über iCloud/OneDrive zurück | Kein Server, kein Token auf dem Handy | GitHub API vom Handy (Token-Risiko) |
| 10 | Keine Backups auf dem Handy; einzelne verlorene Trainings sind akzeptiert | Einfachheit | Mehrstufiges Backup |
| 11 | Studio-Daten als JSON-Dateien im privaten Git-Repo | Git dient als Historie und Sicherung | IndexedDB auf dem Rechner |
| 12 | Player auf GitHub Pages, Bereitstellung per GitHub Action | Enthält keine Daten, öffentlich unkritisch | Private Pages (nur Enterprise Cloud) |
| 13 | Statistik unterwegs nur bei Bedarf über Cloudflare Pages + Access | Kostenlos bis 50 Nutzer, aber eigene Domain nötig | – |
| 14 | Übungsdaten: movekit als Stamm, Free Exercise DB für Bilder/Anleitungen, Rest selbst | Lizenz und Bewegungsmuster | ExerciseDB (Speicherverbot), Gym-visual-Medien |
| 15 | Rechner: Windows (x64) | Bestand | – |
| 16 | Studio läuft in **Microsoft Edge**; sonst nutzt Sebastian Firefox | Firefox kann die File System Access API nicht; Edge ist unter Windows vorhanden | Firefox mit Upload/Download, lokaler Node-Server |
| 17 | Rückweg der Ergebnisse über **OneDrive** (Ordner `FITCORE-Eingang`); ersetzt die Wahl in Nr. 9 | Am PC schon eingebaut; am iPhone über die OneDrive-App im Teilen-Menü | iCloud Drive |
| 18 | Studio-Daten in einem **eigenen Datenordner**, getrennt vom öffentlichen Code-Repo (später privates Git-Repo, Nr. 11) | Code-Repo `seb-nsu/Fitness_App` ist öffentlich; Historie und Beschwerden gehören nicht hinein | Daten im Code-Repo |
| 19 | Standard-Mix (3 Metcon, 2 Kraft, 2 Bodyweight, 1 locker), Ziel-Mix (40/35/15/10 über 14 Tage), Sicherheitsgrenzen und Design wie im Konzept vorgeschlagen, aber alles im Studio unter „Einstellungen“ änderbar (`einstellungen.json` im Datenordner); Sebastian, 16.12.2026 | Startwerte ohne lange Abstimmung, später nach Erfahrung anpassen | Feste Werte im Code |
| 20 | Begründung und Übungs-IDs eines generierten Pakets stehen in `pakete/details/` im Datenordner, nicht im Paket | Link bleibt kürzer; Begründung kann Beschwerden nennen (nie aufs Handy) | Begründung im Paket |
| 21 | KI-Brücke: Prompt enthält Ort, Equipment, Gewichte, Regeln, Übungsliste und Anzahl der letzten Trainings je Art, aber keine Beschwerden, Notizen oder RPE; Antworten werden wie unsichere Eingaben geprüft (Größe, Zod, Übung im Katalog und am Ort möglich, Gewicht auf vorhandene gerundet, Sicherheitsgrenzen) | Prompt geht an einen externen Dienst; Gesundheitsangaben bleiben im Datenordner | Freie Übernahme der KI-Antwort |
| 22 | Progression als Doppelprogression je Übung aus dem letzten Ergebnis (Bereich Plan−3 bis Plan, mindestens 5 Wdh.), nur vorhandene Gewichte, abschaltbar | Konzept Kap. 6; kein Maximaltest | Prozent vom 1RM |
| 23 | Paket-Link in **Format 2**: Übungsnummern statt Texte, der Player bringt dafür ein Wörterbuch (nur Name und Hinweis je Übung) mit; Format 1 bleibt lesbar. Backlog 1, freigegeben von Sebastian am 29.12.2026 | 8 Workouts passen damit in einen QR-Code (Version 18–22 statt gar nicht). Das Wörterbuch ist keine Übungsdatenbank im Sinne von Nr. 6: keine Suche, keine Muster, keine Bilder | Nur kürzere Texte (Backlog 10), höhere QR-Grenze (Backlog 13) |
| 24 | Kurze Workout-IDs `w1`–`w12`, eindeutig zusammen mit der Paket-ID. Backlog 2, freigegeben von Sebastian am 29.12.2026 | Rund 340 Zeichen Link | UUID je Workout |
| 25 | Bilder im Studio nur als **eigene Strichzeichnungen** (`data/zeichnungen/`), keine Fotos der Free Exercise DB; ergänzt Nr. 14. Der Player bleibt ohne Bilder. Entschieden von Sebastian am 29.12.2026 | Die freie Lizenz der Free Exercise DB gilt laut deren README nicht für die Fotos, und dieses Repo ist öffentlich | Fotos im Repo, Fotos nur lokal auf dem PC |
| 26 | **Vorsichtiges Startgewicht**: Ohne Vorergebnis das schwerste vorhandene Gewicht bis zu einer Grenze (Langhantel 40 kg für Beine/Hüfte, sonst 20; Kurzhantel/Kettlebell 16 für Beine/Hüfte, 12 Oberkörper, 8 Überkopf/Isolation; bei Hantelpaaren für die Beine 10), 8 Wdh., Hinweis zur Gewichtswahl. Ab dem ersten Ergebnis gilt Nr. 22. Backlog 15, freigegeben von Sebastian am 01.01.2027 | Im Fitnessstudio hätte der Generator sonst z. B. 100 kg Bankdrücken beim ersten Mal vorgeschlagen | Körpergewicht abfragen, fremde Krafttabellen |
| 27 | Warm-up und Cool-down bevorzugen die Hauptmuskeln des Workouts, das Cool-down zusätzlich echte Dehnungen; die zweite Dehnung nimmt einen anderen Muskel. Nur eine Gewichtung, kein Zwang. Backlog 16, freigegeben von Sebastian am 01.01.2027 | Vorher traf etwa jedes vierte Warm-up und Cool-down keinen Hauptmuskel | Feste Zuordnung je Muskel |
| 28 | **Aufwärmsatz** als eigener Block vor den Kraftsätzen (`t: "warmup"`, `rounds: 1`, 8 Wdh. mit höchstens 65 % des Gewichts), nur wenn ein leichteres Gewicht da ist. Backlog 18, freigegeben von Sebastian am 01.01.2027 | Paketformat bleibt gleich; Statistik und Progression überspringen Warm-up-Blöcke, der leichte Satz verfälscht also nichts | Eigenes Feld je Satz im Paket |
