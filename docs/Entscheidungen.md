# Entscheidungen

Stand 16.12.2026. Neue Entscheidungen unten anhängen, alte nicht löschen, sondern als „ersetzt durch Nr. X“ markieren.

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
