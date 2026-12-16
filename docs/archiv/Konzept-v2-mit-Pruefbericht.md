# FITCORE – Konzept v2 (geprüft und konsolidiert)

Stand: 16.12.2026 · Arbeitstitel FITCORE · ersetzt den bisherigen Chatverlauf als maßgebliches Konzept

---

## 0. Prüfbericht – Was am alten Konzept geändert wurde

Das bisherige Konzept ist über viele Runden gewachsen. Die Richtung stimmt (local-first, regelbasierter Generator, KI nur optional), aber das Dokument enthält noch Teile aus verworfenen Architekturen und einige technische Aussagen, die für eine iPhone-PWA nicht stimmen.

### 0.1 Fachliche Fehler (korrigiert)

| Aussage im alten Konzept | Befund | Korrektur in v2 |
|---|---|---|
| „Vibrationssignale“ im Trainingsmodus | Safari/WebKit hat die Vibration API nie ausgeliefert, auch nicht in anderen iOS-Browsern | Gestrichen. Ersatz: Ton, Sprachansage, Bildschirm-Blitz |
| „Screenshot-Texterkennung mit Apple Vision“ offline | Apple Vision ist nur für native Apps verfügbar, nicht für eine PWA | Ersatz: iOS Live Text (Text im Screenshot markieren → in App einfügen), optional Tesseract.js |
| „Bildschirm eingeschaltet lassen“ | Funktioniert, aber erst ab iOS 18.4 in Homescreen-Web-Apps (vorher Bug) | Bleibt, Mindestversion iOS 18.4 festgelegt |
| Timer „im Hintergrund“ / bei gesperrtem Bildschirm | iOS pausiert bzw. drosselt Web-Apps im Hintergrund | Timer rechnet mit Zeitstempeln statt Ticks; nach Rückkehr wird korrekt weitergezählt. Signale nur bei offenem Bildschirm |
| Übungsbilder via „Muscles Illustration“-Link `letalvoj/react-body-highlighter` | Repository-Pfad stimmt nicht, das Paket liegt unter `giavinh79/react-body-highlighter` (MIT) | Link korrigiert |
| ExerciseDB als Datenquelle | Kommerzielle Nutzungsbedingungen mit Speicherverbot; nicht für eine Offline-Datenbank geeignet | Gestrichen |
| „Garage WOD als Basis“ | Existiert (MIT), aber sehr klein (3 Sterne, 33 Commits) und speichert nur in localStorage | Nur noch als **Ideenquelle** (Timer-Logik, Features), nicht als Codebasis |
| GitHub Pages als kostenloses Hosting | Im kostenlosen GitHub-Plan nur für öffentliche Repos; außerdem teilen sich alle Seiten unter `seb-nsu.github.io` denselben Ursprung (siehe Sicherheit) | Hosting-Empfehlung geändert (Kap. 7) |

### 0.2 Widersprüche / Altlasten (entfernt)

- Garmin-Kapitel, FIT-Import, Version 1.2 „Garmin“ → gestrichen (Entscheidung: kein Garmin)
- PostgreSQL, FastAPI, Docker, Tailscale, Server-Hardware, Hostingkosten → gestrichen (Entscheidung: Rechner läuft nur abends, App lokal)
- Backup-Konzept mit drei Ebenen, Capacitor/SQLite → gestrichen (Entscheidung: keine Backups, PWA)
- Aufwandsschätzung 175–356 Std. bezog sich auf die Serverarchitektur → neu geschätzt (Kap. 11)
- Equipment-Tabelle Arbeit war doppelt und widersprüchlich → eine Tabelle (Kap. 3)

### 0.3 Blinde Flecken (neu aufgenommen)

1. **Domain ist Teil der Datenbank.** Die Daten einer PWA hängen am Ursprung (Domain). Wer später die Adresse wechselt, verliert alle Trainingsdaten auf dem iPhone. Domain muss vor dem ersten echten Training feststehen.
2. **Geteilter Ursprung bei GitHub Pages.** Alle Projektseiten unter `seb-nsu.github.io/...` teilen sich Speicher. Jede andere Seite dort könnte die Fitnessdaten lesen oder überschreiben.
3. **Schema-Migrationen.** Die lokale Datenbank wird sich ändern. Ohne versionierte Migrationen gehen Daten bei Updates kaputt.
4. **App-Updates.** Ein Service Worker kann eine alte Version festhalten. Es braucht eine sichtbare Update-Meldung.
5. **KI-Antworten sind unsichere Eingaben.** Importiertes JSON muss validiert werden (Struktur, Größe, keine HTML-Ausführung, plausible Werte).
6. **Trainingssicherheit im Generator.** Ein Zufallsgenerator kann sinnlose oder riskante Kombinationen erzeugen (z. B. 100 Box Jumps nach schweren Deadlifts). Es braucht feste Belastungsgrenzen.
7. **„Alles“ als Ziel.** Muskelaufbau, Fettabbau, Kraft und Ausdauer gleichzeitig ist möglich, aber der Generator braucht eine Gewichtung, sonst wird jedes Training mittelmäßig.
8. **Gewichte fehlen.** Kurzhantelgewichte zuhause und auf der Arbeit sowie das Kettlebell-Gewicht auf der Arbeit sind unbekannt. Ohne sie kann der Generator keine Lasten vorschlagen.
9. **Lizenzpflichten.** wger-Übungsdaten stehen unter Creative-Commons-Lizenzen (Namensnennung, teils Share-Alike). Bei öffentlichem Repo muss eine Quellen-/Lizenzdatei mitgeliefert werden.
10. **NexoWOD-Inhalte.** Die WODs gehören der Box bzw. den Coaches. Private Archivierung für das eigene Training ist unkritisch, Veröffentlichung oder automatisiertes Auslesen mit Login-Daten nicht (Nutzungsbedingungen, Kontorisiko).

### 0.4 Verifiziert / nicht verifiziert

| Punkt | Status |
|---|---|
| Homescreen-Web-Apps funktionieren in der EU weiter (Apple hat die geplante Abschaltung 2024 zurückgenommen) | ✅ verifiziert |
| Homescreen-Web-Apps sind von der 7-Tage-Löschung von Safari ausgenommen, solange sie genutzt werden | ✅ verifiziert (WebKit-Aussagen) |
| Wake Lock in Homescreen-Web-Apps ab iOS 18.4 | ✅ verifiziert (Safari 18.4 Release Notes) |
| Keine Vibration API auf iOS | ✅ verifiziert |
| Free Exercise DB: Unlicense/Public Domain, 800+ Übungen, Felder inkl. equipment/level/mechanic | ✅ verifiziert |
| wger: Code AGPL, Übungsdaten Creative Commons je Eintrag | ✅ verifiziert |
| Claude-Abo enthält keine API-Nutzung | ✅ korrekt (separat abgerechnet) |
| NexoWOD-Exportfunktion | ❌ nicht verifizierbar (nur mit Account) |
| The WOD Generator „15.000 Workouts“ | ⚪ nur Herstellerangabe |
| Ton bei Stummschalter (Web Audio) | ⚪ im Prototyp auf dem iPhone 13 Pro testen |

---

## 1. Ziel und Rahmen

Eine persönliche Trainings-App auf dem iPhone, die vor allem **spontanes Training** unterstützt: App öffnen, Ort und Zeit wählen, passendes Training bekommen, durchführen, Ergebnis speichern.

| Rahmenbedingung | Festlegung |
|---|---|
| Gerät | iPhone 13 Pro, iOS ≥ 18.4 |
| Nutzer | Nur Sebastian |
| Betrieb | Vollständig offline auf dem iPhone |
| Server | Keiner (nur statisches Hosting für die App-Dateien) |
| Smartwatch | Keine Integration |
| Ernährung | Nein |
| Backups | Nein (Datenverlust akzeptiert), aber manueller Export |
| KI | Optional, anbieterunabhängig, per Copy & Paste über das Abo |
| Sprache / Einheit | Deutsch / kg |
| Trainingsrhythmus | Unregelmäßig, spontan |
| Ziele | Kraft, Muskelaufbau, Ausdauer, Fettabbau (gewichtet, s. Kap. 5.4) |

### Nicht im Umfang
Garmin/Apple Health, Ernährung, Mehrbenutzer, Community/Leaderboards, Server-Datenbank, automatische Cloud-Synchronisation (v1), Android-App, native iOS-App, Push-Benachrichtigungen.

---

## 2. Module (v1)

| Modul | Inhalt |
|---|---|
| 🏠 Start / Schnellstart | Ort → Zeit → Trainingsart → Generieren |
| 📚 Übungsdatenbank | Übungen, Bilder, Anleitung, Muskeln, Bewegungsmuster, Alternativen, Skalierung |
| 🧰 Orte & Equipment | Profile Zuhause, Arbeit, Studio, Outdoor; Gewichte; Präferenzen |
| 🎲 Generator | WOD, Krafttraining, Bodyweight, komplette Einheit |
| 🛠️ Workout-Editor | Eigene Workouts und Vorlagen |
| 🔥 WOD-Archiv | Benchmarks, eigene, generierte, NexoWOD-Archiv |
| ⏱️ Trainingsmodus | Timer, Runden, Sätze, Gewichte, Ergebnis |
| 📈 Verlauf & Statistik | Historie, Rekorde, Diagramme, Muskelbelastung |
| 🤖 KI-Brücke | Prompt erzeugen, Antwort validiert importieren |
| ⚙️ Daten | JSON-/CSV-Export und -Import, Speicheranzeige |

Trainingspläne über mehrere Wochen kommen in v1.1 (Kap. 11), weil der Schwerpunkt auf spontanem Training liegt.

---

## 3. Orte und Equipment

| Equipment | 🏠 Zuhause | 🏢 Arbeit | 🏋️ Studio | 🌳 Outdoor |
|---|:---:|:---:|:---:|:---:|
| Körpergewicht | ✅ | ✅ | ✅ | ✅ |
| Kurzhanteln | ✅ (Gewichte offen) | ✅ (Gewichte offen) | ❓ | – |
| Kettlebell | ✅ 8 kg | ✅ (Gewicht offen) | ❓ | – |
| Widerstandsbänder | ✅ | – | ❓ | – |
| Slide Pads | ✅ | – | ❓ | – |
| Rudergerät | – | ✅ | ❓ | – |
| Laufband | – | 🟡 ungern | ❓ | – |
| Langhantel, Maschinen, Kabelzug | – | – | ❓ | – |

❓ = wird beim ersten Studiobesuch in der App gepflegt.

**Gewichte als konkrete Liste, nicht als Gerätetyp.** Beispiel: `Kettlebell: [8]`, `Kurzhanteln: [5, 7.5, 10]` (Paare oder einzeln). Der Generator wählt nur Lasten, die es wirklich gibt, und skaliert sonst über Wiederholungen, Tempo oder einarmige Varianten.

**Präferenzen pro Gerät und Übung:** ⭐ Favorit · 🟢 Normal · 🟡 Ungern · 🔴 Ausgeschlossen. Zusätzlich beim Generieren: Geräte kurzfristig deaktivieren („Rudergerät besetzt“).

**Ortsoptionen:** Arbeit z. B. „leise“, „wenig Platz“, „keine Bodenübungen“, „kein Springen“.

---

## 4. Übungsdatenbank

### 4.1 Quellen

Geprüft am 16.12.2026 (Daten heruntergeladen und ausgewertet, siehe Anhang A).

| Quelle | Umfang | Lizenz | Verwendung |
|---|---:|---|---|
| [movekit exercise-database](https://github.com/movekit-dev/exercise-database) | 697 | CC BY 4.0 (Daten) | **Hauptquelle für den Generator**: hat bereits `movementPattern`, `difficulty`, `isUnilateral`, MET, Aliase und deutsche Namen/Kurzbeschreibungen. Namensnennung in den Credits. Vorschauvideos nicht verwenden (Wasserzeichen, nur zur Bewertung) |
| [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) | 873 | Unlicense (Public Domain) | Bilder (Start/Endposition) und englische Schritt-für-Schritt-Anleitungen |
| [kinetic-place/exercises-json](https://github.com/kinetic-place/exercises-json) | 908 | MIT | Ausführungshinweise, typische Fehler (Guides für 814 Übungen); Bestand entspricht weitgehend Free Exercise DB |
| [wger](https://github.com/wger-project/wger) | ~800 | Daten CC je Eintrag, Code AGPL | Ergänzende deutsche Beschreibungen; nur Daten, kein Code |
| [RepDB Free Tier](https://github.com/RepDB/exercise-dataset) | 708 | Eigene Lizenz: Namensnennung, **keine Weitergabe als Datensatz**, keine KI-Bearbeitung der Bilder | Optional: beste deutsche Anleitungen und einheitliche Illustrationen. Nur nutzbar, wenn der Datensatz nicht in einem öffentlichen Repo liegt |
| Eigene Ergänzungen | ~30–60 | eigen | Fehlende CrossFit-Bewegungen (Double Unders, Devil Press, Slider-Varianten, Ruderer-Intervalle …), Skalierungen, Belastungswerte |
| [react-body-highlighter](https://github.com/giavinh79/react-body-highlighter) | – | MIT | Muskelkarte |

**Nicht verwenden:** ExerciseDB (kommerziell, Speicherverbot), Medien aus `hasaneyldrm/exercises-dataset` (GIFs © Gym visual, Weitergabe nur mit eigener Lizenz; die Textdaten wären MIT), `zohar-ui/open-exercise-db` (vielversprechend, CC BY-SA, aber noch im Aufbau; beobachten).

**Zusammenführung:** movekit als Stamm (IDs, Muster, Deutsch) → per Name/Alias mit Free Exercise DB verknüpfen für Bilder und Anleitungen → Rest selbst ergänzen. Lizenz und Quelle je Übung mitspeichern, Datei `CREDITS.md` mit Namensnennungen.

### 4.2 Datenfelder (Generator-relevant fett)

`id`, `name_de`, `name_en`, `aliase`, **`bewegungsmuster`** (Squat, Hinge, Push horizontal/vertikal, Pull horizontal/vertikal, Lunge, Core, Carry, Monostruktural), **`equipment[]`**, **`primär_muskeln[]`**, `sekundär_muskeln[]`, **`level`**, **`belastung`** (gering/mittel/hoch), **`impact`** (Springen ja/nein), **`platz`**, **`lautstärke`**, **`boden`** (ja/nein), **`messart`** (Wdh, Zeit, Distanz, Kalorien, Gewicht), **`sekunden_pro_wdh`** (für Zeitschätzung), **`skalierung_leichter[]` / `schwerer[]`**, **`alternativen[]`**, `anleitung`, `sicherheitshinweise`, `medien[]`, `quelle`, `lizenz`.

Die fett markierten Felder gibt es in keiner freien Quelle vollständig. **Das ist der größte Einzelaufwand des Projekts** und lässt sich gut mit KI vorbefüllen und dann von Hand prüfen. Empfehlung: Mit einem kuratierten Kern von 150–250 Übungen starten statt mit 800+.

### 4.3 Bilder
Nicht alle Bilder bei der Installation laden. Bilder erst beim ersten Ansehen cachen, Favoriten und Übungen der eigenen Orte im Hintergrund vorladen. Vorschaubilder als WebP.

---

## 5. Trainingsgenerator (regelbasiert, offline)

### 5.1 Eingaben
Ort · Zeit (5–90 Min.) · Trainingsart (Überrasch mich, CrossFit, Kraft, Bodyweight, Mobility) · optional: Schwerpunkt, Intensität, Tagesform (1–5), Ausschlüsse, „kein Springen“.

### 5.2 Ablauf
```text
Equipment + Gewichte des Ortes
  → Übungen filtern (Präferenzen, Ausschlüsse, Ortsoptionen)
  → Historie der letzten 7 Tage auswerten (Muskeln, Muster, Volumen)
  → Format wählen (AMRAP, EMOM, For Time, Tabata, Chipper, Ladder, Strength + Metcon …)
  → Bewegungsmuster ausbalancieren (max. 1× pro Muster im Metcon, Push/Pull gemischt)
  → Wiederholungen + Last aus verfügbaren Gewichten berechnen
  → Zeit schätzen (sekunden_pro_wdh) und an Zeitbudget anpassen
  → Sicherheitsregeln prüfen (5.3)
  → Warm-up + Cool-down passend zu den Mustern
  → Training mit Begründung („heute Zug + Core, weil gestern Beine“)
```
Jede Übung ist einzeln austauschbar; „Neu generieren“ behält gesperrte Übungen.

### 5.3 Sicherheitsregeln (neu)
- Obergrenzen pro Einheit für Sprünge, Hinge unter Last und Überkopfbewegungen
- Keine Hochwiederholungs-Hinges nach schwerem Krafttraining am selben Tag
- Technisch anspruchsvolle Übungen nur, wenn als „beherrscht“ markiert
- Tagesform 1–2 → automatisch geringere Intensität bzw. Mobility-Vorschlag
- „Schmerz/Beschwerde melden“ beim Ergebnis → betroffene Muster für X Tage abwerten
- Kein automatisch erzeugtes 1RM-Testen
- Kurzer Hinweis beim ersten Start: Die App ersetzt keine Trainer- oder ärztliche Beratung

### 5.4 Ziel-Gewichtung für „Alles“
Statt vier gleichrangiger Ziele ein rollierender Mix aus der Historie, z. B. Zielverteilung pro 14 Tage: 40 % Kraft, 35 % Metcon/Ausdauer, 15 % Bodyweight/Hypertrophie, 10 % Mobility. Der Generator schlägt vor, was im Verhältnis fehlt. Verteilung in den Einstellungen änderbar.

### 5.5 Progression (einfach)
- Kraft: Doppelprogression (Wiederholungsbereich erreicht → nächstes verfügbares Gewicht; kein schwereres vorhanden → mehr Sätze, Tempo, einarmig)
- Metcon: Vergleich mit letztem Ergebnis gleicher Vorlage
- Geschätztes 1RM nur als Kennzahl (Epley-Formel), nicht als Trainingsvorgabe

---

## 6. Trainingsmodus (iPhone-Realität berücksichtigt)

| Funktion | Umsetzung in der PWA |
|---|---|
| Bildschirm an lassen | Screen Wake Lock API (iOS ≥ 18.4), nach jeder Rückkehr neu anfordern |
| Countdown-Töne | Web Audio, beim Start durch Tippen freischalten; Verhalten mit Stummschalter testen |
| Sprachansagen | Speech Synthesis (deutsche Stimme) |
| Vibration | ❌ nicht möglich → stattdessen Bildschirm-Blitz und große Farben |
| Timer bei Sperre/App-Wechsel | Zeit aus Startzeitpunkt berechnen; nach Rückkehr korrekt; keine Signale während gesperrt |
| Absturzsicherheit | Laufendes Training alle paar Sekunden zwischenspeichern, nach Neustart fortsetzen |
| Bedienung | Große Buttons, Runden-Tap, Gewichtseingabe mit Schnellwerten der vorhandenen Gewichte |

---

## 7. Technik, Hosting und Sicherheit

### 7.1 Stack

| Bereich | Technologie |
|---|---|
| UI | React + TypeScript + Vite |
| Design | Tailwind CSS, Dark/Light automatisch |
| Lokale Datenbank | IndexedDB über Dexie.js (versionierte Schemata) |
| Offline | Service Worker (vite-plugin-pwa / Workbox) |
| Validierung | Zod-Schemata für Import, Export und KI-Antworten |
| Diagramme | Recharts |
| Tests | Vitest (Generator-Regeln), Playwright (Kernabläufe) |
| OCR (optional) | iOS Live Text, später Tesseract.js |

### 7.2 Hosting – Entscheidung vor dem ersten Training

| Option | Bewertung |
|---|---|
| GitHub Pages unter `seb-nsu.github.io/fitcore` | ❌ geteilter Speicher mit allen anderen Pages-Projekten; Repo muss im Gratis-Plan öffentlich sein |
| GitHub Pages mit eigener Subdomain (z. B. `fit.deinedomain.de`) | ✅ eigener Ursprung; Repo öffentlich oder GitHub Pro |
| Cloudflare Pages (`fitcore.pages.dev`) | ✅ eigener Ursprung, privates Repo möglich, kostenlos |

**Empfehlung:** Cloudflare Pages oder eigene Subdomain. Die gewählte Adresse danach nie mehr ändern, sonst sind die lokalen Daten weg.

### 7.3 Sicherheit auf dem Handy

| Risiko | Einschätzung | Maßnahme |
|---|---|---|
| Fremder Zugriff auf Daten | Daten liegen im App-Sandbox-Speicher des iPhones und sind mit der iOS-Gerätesperre verschlüsselt | Gerätecode aktiv lassen; keine Zusatzverschlüsselung nötig |
| Andere Webseiten lesen Daten | Nur bei geteiltem Ursprung | Eigene Domain (7.2) |
| Schadcode über Importe/KI-Antworten (XSS) | Realistischstes Risiko | Zod-Validierung, Größenlimit, nie `dangerouslySetInnerHTML`, Markdown nur als Text |
| Content Security Policy | Fehlt bisher | Strikte CSP: nur eigene Skripte, keine externen Requests außer Bildern der eigenen Domain |
| Kompromittierte npm-Pakete | Lieferkettenrisiko | Wenige Abhängigkeiten, Lockfile, Dependabot, keine CDN-Skripte |
| Datenabfluss an KI | Nur was aktiv kopiert wird | Prompt-Vorschau mit Checkboxen; keine Namen/Gesundheitsangaben standardmäßig |
| Datenverlust | Akzeptiert | `navigator.storage.persist()` anfragen; Erinnerung „letzter Export vor X Tagen“ (abschaltbar); Speicherplatz anzeigen |
| App löscht sich nicht von selbst | Homescreen-Apps sind von Safaris 7-Tage-Regel ausgenommen | App über das Homescreen-Symbol nutzen, nicht im Safari-Tab |

### 7.4 Datenmodell (Kern)
`Exercise`, `Location` (+ `EquipmentItem` mit Gewichten), `Preference`, `WorkoutTemplate` (Blöcke → Übungen → Vorgaben), `Session` (durchgeführtes Training mit Ergebnissen pro Block/Satz), `PersonalRecord` (abgeleitet), `Settings`.

Regeln: UUIDs statt fortlaufender IDs, `createdAt`/`updatedAt` auf jedem Datensatz, Löschungen als Markierung (`deletedAt`). Das kostet jetzt fast nichts und macht spätere Synchronisation und Zusammenführen beim Import möglich. Vorlage und durchgeführtes Training bleiben getrennt.

---

## 8. Import / Export

| Format | Inhalt |
|---|---|
| `fitcore-export.json` | Alle persönlichen Daten mit `schemaVersion` und `exportedAt` |
| `workouts.json` / `plans.json` | Teilmengen zum Austausch, auch für KI |
| `history.csv` | Trainingshistorie für Excel |
| `ai-request.txt` | Generierter Prompt inkl. Antwortformat |

Speichern und Laden über das iOS-Teilen-Menü bzw. die Dateiauswahl → iCloud Drive, OneDrive, Google Drive funktionieren ohne API-Anbindung.

Import: Vorschau („12 neue Workouts, 3 Duplikate“), Modus Ergänzen/Ersetzen, Abbruch bei Schemafehler ohne Teiländerung.

**NexoWOD:** Kein automatisches Auslesen mit Login. Weg: WOD in der NexoWOD-App öffnen → Text kopieren (oder Screenshot → Live Text) → in FITCORE „Aus Zwischenablage“ → Parser erkennt Format, Übungen, Wiederholungen → Bestätigung. Nur privat archivieren.

---

## 9. KI-Brücke (anbieterunabhängig)

1. Anfrage wählen: Alternativübung, Workout anpassen, Trainingsplan
2. Kontext per Checkbox: Ziele, Equipment + Gewichte, Präferenzen, Historie (Zeitraum), Freitext
3. App erzeugt Prompt mit festem JSON-Antwortschema → kopieren → in Claude/ChatGPT/Gemini einfügen
4. Antwort zurück kopieren → Validierung → Übungszuordnung (exakter Name, Alias, Ähnlichkeit, sonst Nachfrage) → Sicherheitsregeln aus 5.3 laufen auch hier → Vorschau → Übernehmen

KI-Ergebnisse werden wie jede andere fremde Eingabe behandelt. Eine automatische API-Anbindung bleibt optional für später (eigener API-Schlüssel, verbrauchsabhängig).

---

## 10. Statistik

Trainingskalender (Heatmap), Häufigkeit, Dauer, Verteilung nach Art und Ort, Ziel-Mix-Ist vs. Soll (5.4), Gewichtsverlauf pro Übung, geschätztes 1RM, Volumen pro Muskelgruppe, Benchmark-Vergleiche, AMRAP/For-Time-Verlauf, Muskelkarte der letzten 7 Tage. Alles lokal berechnet.

---

## 11. Roadmap und Aufwand (neu geschätzt)

| Phase | Inhalt | Aufwand (grob) |
|---|---|---:|
| 0 | Hosting/Domain festlegen, Projektgerüst, PWA-Installation auf dem iPhone testen (Wake Lock, Ton, Speicher) | 4–8 Std. |
| 1 | Datenmodell, Dexie-Migrationen, Export/Import mit Validierung | 10–16 Std. |
| 2 | Übungs-Kern (150–250) mit Generator-Feldern, deutsche Texte, Lizenzdatei | 20–40 Std. |
| 3 | Orte, Equipment, Gewichte, Präferenzen | 6–10 Std. |
| 4 | Trainingsmodus + Timer + Ergebniserfassung | 15–25 Std. |
| 5 | Generator inkl. Sicherheitsregeln und Tests | 20–35 Std. |
| 6 | Workout-Editor, WOD-Archiv, Zwischenablage-Parser | 12–20 Std. |
| 7 | Statistik + Rekorde | 10–18 Std. |
| **v1.0** | | **≈ 97–172 Std.** |
| v1.1 | Mehrwochenpläne, Progression, KI-Brücke, Muskelkarte | 25–45 Std. |
| v1.2 (optional) | Cloud-Sync per OneDrive/Google-API, Tesseract-OCR | 20–40 Std. |

Mit Claude Code als Entwicklungsunterstützung ist eher das untere Ende realistisch; die Datenpflege in Phase 2 lässt sich kaum abkürzen.

**Empfohlene Reihenfolge:** Phase 0 zuerst als Machbarkeitstest auf dem echten iPhone, bevor Daten erfasst werden.

---

## 12. Offene Punkte

| Nr. | Frage | Wofür |
|---|---|---|
| 1 | Hosting: Cloudflare Pages oder eigene Domain vorhanden? | Muss vor dem ersten echten Training feststehen |
| 2 | Kurzhantelgewichte zuhause und Arbeit, Kettlebell-Gewicht Arbeit | Lastberechnung |
| 3 | Studioausstattung | Studioprofil (kann in der App nachgepflegt werden) |
| 4 | Design: A sportlich, B modern, C minimalistisch, D CrossFit | UI |
| 5 | Repo öffentlich oder privat? | Hosting-Option, Lizenzhinweise |
| 6 | Welche Übungen „beherrscht“ (z. B. Double Unders, Pull-ups, Thruster)? | Generator-Startwerte |
| 7 | Einschränkungen/Beschwerden, die der Generator meiden soll? | Ausschlüsse (nur lokal gespeichert) |

---

## Anhang A – Recherche Übungsdatenbanken und Generatoren (16.12.2026)

### A.1 Auswertung der Übungsdaten

| Datensatz | Übungen | Bewegungsmuster | Deutsch | Bilder nutzbar | Passend zu Zuhause* |
|---|---:|:---:|:---:|:---:|---:|
| movekit | 697 | ✅ 14 Muster | ✅ Namen + Kurztext | ❌ (Wasserzeichen) | 258 |
| Free Exercise DB | 873 | ❌ (nur force/mechanic) | ❌ | ✅ | – |
| kinetic-place | 908 | ❌ | ❌ | ❌ | – |
| RepDB Free | 708 | ❌ | ✅ vollständig | ✅ mit Auflagen | – |

\* Übungen, die nur Körpergewicht, Kurzhantel, Kettlebell, Band, Slider, Stuhl, Wand oder Handtuch brauchen. Für die Arbeit (ohne Band/Slider) sind es 230.

movekit-Muster: Isolation 166, Push 121, Pull 118, Hinge 66, Core 56, Squat 48, Mobility 45, Lunge 44, Cardio 41, Plyometric 23, Stretch 20, Rotation 18, Hip Abduction 8, Carry 5.

CrossFit-Abdeckung ist überall dünn: Wall Ball, Thruster, Burpee, Box Jump, Toes-to-Bar, Snatch/Clean sind vorhanden; Double Unders, Devil Press (nur movekit), Ruderer als Metcon-Baustein und Slider-Übungen fehlen weitgehend → eigene Ergänzung.

### A.2 Workout-/WOD-Generatoren

| Projekt | Art | Lizenz | Bewertung |
|---|---|---|---|
| Garage WOD / GRGWOD (`tribett/garage-wod`) | TypeScript-Funktion, ~30 fest codierte Bewegungen in 8 Kategorien, Lückenanalyse der Historie, reproduzierbarer Zufall (Seed) | MIT | Equipment-Parameter ist vorhanden, wird aber nicht ausgewertet. **Ideen übernehmen:** Seed, Lücken-Gewichtung, Begründungstext |
| `mkirchner/cfb` | WOD-Builder-SPA (For Time, AMRAP, EMOM, Chipper) | – | Nur als UI-Inspiration |
| `gaizkadc/amrap-wod-generator` | Zufalls-AMRAP + Bild + Tweet | MIT | Zu simpel |
| `AlexFourgs/WOD_Generator` | Zufallsgenerator | MIT | Inaktiv seit 2023 |
| `dgurkaynak/wod-generator` | Neuronales Netz (LSTM) | keine | Nicht verwendbar |
| `92bondstreet/wod` (npm) | Zieht aus 5.071 WODs von THEWODSHOP | – | Fremde Inhalte, nicht verwenden |
| workout.cool (`Snouzy/workout-cool`) | Komplette Trainingsplattform (Next.js, PostgreSQL), Workout-Builder nach Muskeln/Equipment | MIT | Aktiv, groß, aber serverbasiert; nur als Vorbild für Builder-UI und Datenmodell |
| The WOD Generator, SmartWOD, Muscle WOD | Kommerzielle Apps | proprietär | Funktionsvorbild (Equipment-, Skill- und Verletzungsfilter, Historie) |

**Fazit:** Es gibt keinen offenen, anpassbaren Generator, der Equipment, Gewichte und Historie zusammen berücksichtigt. Der Generator bleibt Eigenentwicklung (Kap. 5); Garage WOD liefert ein kleines Gerüst, movekit die nötigen Musterdaten.

## Quellen

- WebKit: Updates to Storage Policy – https://webkit.org/?p=14403
- Safari 18.4 Release Notes (Wake Lock in Homescreen-Web-Apps) – https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes
- W3C Vibration API Implementation Report – https://w3c.github.io/vibration/reports/implementation.html
- MacRumors: Apple behält Homescreen-Web-Apps in der EU – https://www.macrumors.com/2024/03/01/apple-walks-back-decision-to-disable-eu-web-apps/
- GitHub Pages localStorage (geteilter Ursprung) – https://tomashubelbauer.github.io/github-pages-local-storage
- wger README (Lizenzen) – https://github.com/wger-project/wger
- Free Exercise DB – https://github.com/yuhonas/free-exercise-db
- ExerciseDB Nutzungsbedingungen – https://exercisedb.notion.site/ExerciseDB-API-Terms-of-Use-226983b728ca8090bf7be79564e4b356
- Garage WOD – https://github.com/tribett/garage-wod
- react-body-highlighter – https://github.com/giavinh79/react-body-highlighter
