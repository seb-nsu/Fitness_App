# FITCORE – Konzept v3 (Rechner plant, Handy spielt ab)

Stand: 16.12.2026 · ersetzt Konzept v2

---

## 0. Was sich gegenüber v2 ändert

| Thema | v2 | v3 |
|---|---|---|
| Hauptgerät | iPhone mit vollständiger lokaler Datenbank | **Rechner** mit Datenbank, Generator, Historie, Statistik |
| Handy | Komplette PWA | **Player**: eine kleine Seite mit Timer und Ergebniseingabe, ohne eigene Datenbank |
| Spontanes Training | Generator auf dem Handy | **Workout-Paket**: 6–12 Workouts für einen vorab gewählten Ort und ein Zeitfenster |
| Datenhaltung | IndexedDB auf dem iPhone | Dateien (JSON) in einem privaten Git-Repo auf dem Rechner |
| Hosting | Eigene Domain zwingend (Daten hängen am Ursprung) | Player öffentlich auf GitHub Pages möglich, weil er keine Daten enthält |
| Ergebnisse | Lokal auf dem Handy | Datei über iCloud/OneDrive zurück an den Rechner |

Weiterhin gültig aus v2: Übungsquellen (inkl. Recherche in Anhang A), Equipment-Profile, Generatorlogik und Sicherheitsregeln, iPhone-Einschränkungen im Trainingsmodus, KI-Brücke (jetzt nur auf dem Rechner).

---

## 1. Ziel und Rahmen

Am Rechner plane ich: Ort und ungefähres Zeitfenster wählen, ein Paket mit 6–12 passenden Workouts erzeugen und aufs Handy schicken. Auf dem Handy wähle ich nur noch eins davon aus, trainiere und gebe das Ergebnis zurück.

| Rahmenbedingung | Festlegung |
|---|---|
| Rechner | Windows (x64), läuft meist abends |
| Handy | iPhone 13 Pro, iOS ≥ 18.4 |
| Nutzer | Nur Sebastian |
| Server | Keiner. Statisches Hosting nur für den Player |
| Datenverlust | Einzelne Trainings dürfen verloren gehen |
| KI | Optional, anbieterunabhängig, nur am Rechner |
| Nicht im Umfang | Garmin, Ernährung, Mehrbenutzer, Community, Synchronisation in Echtzeit, App-Store-App |

---

## 2. Architektur

```text
💻 RECHNER – „Studio“                         📱 HANDY – „Player“
────────────────────────────                  ─────────────────────────────
Lokale Web-App im Browser                     Eine statische Seite
• Übungsdatenbank                             • Paket-Liste (6–12 Workouts)
• Orte & Equipment                            • Trainingsmodus + Timer
• Generator → Workout-Paket                   • Alternativen bei besetztem Gerät
• Historie, Rekorde, Statistik                • Ergebniseingabe
• Pläne, KI-Brücke                            • Paket + offene Ergebnisse lokal
Daten: JSON-Dateien im privaten Git-Repo

        ① Paket ──── Link oder QR-Code ─────────────►
        ◄──── ② Ergebnisdatei über iCloud/OneDrive ───
```

| Aufgabe | Rechner | Handy |
|---|:---:|:---:|
| Übungen pflegen, Equipment, Präferenzen | ✅ | – |
| Workouts generieren, bearbeiten, Paket zusammenstellen | ✅ | – |
| Workout auswählen, durchführen, Timer | – | ✅ |
| Gerät besetzt → Alternative wählen | vorbereitet | ✅ |
| Ergebnis erfassen | – | ✅ |
| Ergebnisse speichern, Historie, Rekorde, Diagramme | ✅ | – |
| Progression (Gewichte für das nächste Paket) | ✅ | – |

---

## 3. Workout-Paket

### 3.1 Am Rechner erstellen
1. **Ort wählen** (Zuhause, Arbeit, Studio, Outdoor). Equipment und vorhandene Gewichte kommen aus dem Ortsprofil.
2. **Zeitfenster wählen**: 30–45 Min. oder 45–60 Min. (weitere frei definierbar).
3. **Paketgröße**: 6–12 Workouts, Standard 8.
4. **Generieren.** Der Generator sorgt für Vielfalt innerhalb des Pakets:
   - verschiedene Schwerpunkte, z. B. 3× Metcon/CrossFit, 2× Kraft, 2× Bodyweight/Hybrid, 1× locker/Mobility
   - verschiedene Formate (AMRAP, EMOM, For Time, Intervalle, Sätze)
   - Bewegungsmuster so verteilt, dass für jede Tagesform etwas dabei ist
   - Historie der letzten Tage berücksichtigt (z. B. nach schwerem Beintag weniger Beinlast)
5. **Kuratieren**: Workouts tauschen, sperren, bearbeiten oder eigene/archivierte WODs (z. B. aus NexoWOD) hinzufügen.
6. **Senden**: Link oder QR-Code.

### 3.2 Inhalt eines Workouts im Paket
- Kurzname, Typ, geschätzte Dauer, Belastung (leicht/mittel/hoch)
- Blöcke: Warm-up, Hauptteil (Kraft und/oder Metcon), Cool-down
- Pro Übung: Name, Vorgabe (Wdh/Zeit/Distanz), vorgeschlagenes Gewicht aus den vorhandenen Gewichten, 1–2 Alternativen mit gleichem Bewegungsmuster
- Kurzer Ausführungshinweis (eine Zeile); Bilder in v1 nicht nötig
- Bisheriger Bestwert, falls das Workout schon einmal gemacht wurde

### 3.3 Übertragung
- **Link (Standard):** Das Paket wird komprimiert in den Teil hinter `#` geschrieben. Dieser Teil wird nicht an den Server geschickt. Den Link schicke ich mir selbst (z. B. Notiz, Mail, Nachricht) oder öffne ihn über iCloud.
- **QR-Code (Komfort):** Für kleine Pakete. Kompaktes Format mit Übungs-IDs statt Texten, damit der Code am Bildschirm gut scanbar bleibt. Wird das Paket zu groß, zeigt der Rechner automatisch nur den Link an.
- Beim Öffnen speichert der Player das Paket auf dem Handy. Danach geht alles offline.
- Ein neues Paket ersetzt das alte. Offene, noch nicht übertragene Ergebnisse bleiben erhalten.

### 3.4 Auf dem Handy
```text
┌──────────────────────────────────┐
│  ARBEIT · 30–45 MIN · 8 Workouts │
│  Paket vom 16.12.                │
│                                  │
│  🔥 Row & Swing      AMRAP · 35′ │
│  🔥 Lunch Chipper    For Time    │
│  🏋️ KB Strength      5×5 + Finisher│
│  💪 Bodyweight EMOM  EMOM · 30′  │
│  ⚡ Ruder-Intervalle  8×500 m     │
│  …                               │
│                                  │
│  ⏳ 1 Ergebnis noch nicht gesendet│
└──────────────────────────────────┘
```
Workout antippen → Vorschau mit Alternativen („Rudergerät besetzt? → Burpees über Linie“) → Start.

### 3.5 Rückweg der Ergebnisse
- Nach dem Training: Ergebnis (Runden/Zeit/Gewichte), getauschte Übungen, Anstrengung (RPE 1–10), Beschwerden, Notiz.
- „Ergebnis teilen“ → iOS-Teilen-Menü → Datei `fitcore-ergebnis-<datum>-<id>.json` in einem iCloud- oder OneDrive-Ordner („FITCORE-Eingang“).
- Der Rechner liest den Ordner beim Start ein, ordnet das Ergebnis dem Workout zu (Paket-ID + Workout-ID), verhindert Doppelimporte und verschiebt die Datei nach „erledigt“.
- Der Player markiert gesendete Ergebnisse. Nicht gesendete bleiben bis zum Senden gespeichert.

---

## 4. Orte und Equipment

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

- Gewichte als konkrete Liste (z. B. `Kettlebell: [8]`), damit der Generator nur vorhandene Lasten vorschlägt und sonst über Wiederholungen, Tempo oder einarmige Varianten skaliert.
- Präferenzen pro Gerät/Übung: ⭐ Favorit · 🟢 Normal · 🟡 Ungern · 🔴 Ausgeschlossen.
- Ortsoptionen: leise, wenig Platz, keine Bodenübungen, kein Springen.

---

## 5. Übungsdatenbank

| Quelle | Umfang | Lizenz | Verwendung |
|---|---:|---|---|
| [movekit exercise-database](https://github.com/movekit-dev/exercise-database) | 697 | CC BY 4.0 | Stamm: Bewegungsmuster, Schwierigkeit, einseitig, MET, Aliase, deutsche Namen |
| [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) | 873 | Unlicense | Bilder und Anleitungen (für die Rechner-Ansicht) |
| [kinetic-place/exercises-json](https://github.com/kinetic-place/exercises-json) | 908 | MIT | Ausführungshinweise, typische Fehler |
| [wger](https://github.com/wger-project/wger) | ~800 | Daten CC je Eintrag | Ergänzende deutsche Beschreibungen |
| [RepDB Free](https://github.com/RepDB/exercise-dataset) | 708 | Namensnennung, keine Weitergabe als Datensatz | Optional, nur im privaten Repo |
| Eigene Ergänzungen | ~30–60 | eigen | CrossFit-Bewegungen, Slider, Ruderer-Bausteine, Skalierungen |

Zusätzlich je Übung (selbst gepflegt, KI-vorbefüllt): Belastung, Springen ja/nein, Lärm, Platz, Bodenkontakt, Sekunden pro Wiederholung, leichtere/schwerere Variante, Alternativen. Start mit 150–250 Übungen, die zu den eigenen Orten passen (laut Auswertung passen bei movekit 258 zu Zuhause, 230 zur Arbeit).

Die Datenbank liegt nur auf dem Rechner. Ins Paket kommen nur die Angaben der enthaltenen Übungen.

---

## 6. Generator (Rechner)

Regelbasiert, ohne KI, nachvollziehbar.

```text
Ortsprofil (Equipment + Gewichte + Präferenzen)
  → passende Übungen filtern
  → Historie der letzten 7–14 Tage (Muster, Muskeln, Volumen, Beschwerden)
  → Paketplan: Schwerpunkte und Formate auf 6–12 Plätze verteilen
  → je Workout: Format, Muster ausbalancieren, Wdh/Last aus vorhandenen Gewichten
  → Dauer schätzen und an Zeitfenster anpassen
  → Sicherheitsregeln prüfen
  → Alternativen je Übung (gleiches Muster, anderes Gerät)
  → Begründung je Workout
```

**Sicherheitsregeln:** Obergrenzen für Sprünge, Hinge unter Last und Überkopf pro Workout; keine Hochwiederholungs-Hinges nach schwerem Krafttag; anspruchsvolle Technik nur, wenn als „beherrscht“ markiert; gemeldete Beschwerden werten betroffene Muster für einige Tage ab; kein automatisches 1RM-Testen.

**Ziel-Mix für „Alles“:** rollierende Zielverteilung über 14 Tage (z. B. 40 % Kraft, 35 % Metcon, 15 % Bodyweight/Hypertrophie, 10 % Mobility). Das Paket betont, was im Verhältnis fehlt.

**Progression:** Doppelprogression bei Kraftübungen; nächstes Paket übernimmt das passende Gewicht aus dem letzten Ergebnis.

**Übernahme aus Garage WOD (MIT):** reproduzierbarer Zufall (Seed, damit ein gutes Paket wiederherstellbar ist), stärkere Gewichtung vernachlässigter Muster, Begründungstext.

---

## 7. Player (Handy)

| Funktion | Umsetzung |
|---|---|
| Bildschirm an | Screen Wake Lock (ab iOS 18.4 auch als Homescreen-App), nach jeder Rückkehr neu anfordern |
| Countdown-Töne | Web Audio, beim Start durch Tippen freischalten; Verhalten mit Stummschalter testen |
| Sprachansagen | Speech Synthesis, deutsch |
| Vibration | Nicht möglich auf iOS → Bildschirm-Blitz, große Farben |
| Timer bei Sperre / App-Wechsel | Zeit aus Startzeitpunkt berechnen; keine Signale, solange gesperrt |
| Absturzsicherheit | Laufendes Training alle paar Sekunden zwischenspeichern |
| Speicher | Nur Paket + offene Ergebnisse (wenige KB) im lokalen Speicher |
| Installation | Über Safari „Zum Home-Bildschirm“, danach offline nutzbar |

Umfang bewusst klein: keine Datenbank, keine Bilder in v1, keine Statistik, keine Einstellungen außer Ton/Sprache.

---

## 8. Technik, Hosting, Sicherheit

### 8.1 Rechner („Studio“)
| Bereich | Technologie |
|---|---|
| App | React + TypeScript + Vite, läuft lokal im Browser |
| Datenzugriff | File System Access API (Chrome/Edge): App arbeitet direkt im Repo-Ordner und im „FITCORE-Eingang“, kein eigener Server nötig |
| Daten | JSON-Dateien mit `schemaVersion`; Historie als eine Datei pro Training |
| Versionierung | Privates GitHub-Repo; Commit per Knopf oder Skript (dient zugleich als Sicherung) |
| Diagramme | Recharts |
| Tests | Vitest (Generator-Regeln, Paket-Kodierung) |
| Alternative | Später Tauri als Desktop-App, falls der Browser stört |

### 8.2 Player
| Bereich | Technologie |
|---|---|
| App | Eine statische Seite (Vite-Build), Service Worker für Offline |
| Paketformat | JSON → komprimiert (deflate) → base64url im `#`-Teil des Links |
| Validierung | Zod-Schema beim Öffnen eines Pakets |
| QR-Code | Erzeugung am Rechner; Scan mit der iPhone-Kamera |

### 8.3 Hosting
| Teil | Wo | Warum |
|---|---|---|
| Player | GitHub Pages, Bereitstellung per GitHub Action | Enthält keine persönlichen Daten; öffentlich unkritisch |
| Studio | Nur lokal | Daten bleiben auf dem Rechner und im privaten Repo |
| Optional: Statistik unterwegs | Cloudflare Pages + Cloudflare Access (kostenlos bis 50 Nutzer, Login per E-Mail-Code) | GitHub Pages kann privat nur mit Enterprise Cloud; erst bauen, wenn wirklich gebraucht |

Der Player liegt in einem eigenen öffentlichen Repo (oder öffentlichem Ordner), das Studio und die Daten im privaten Repo. Hinweis: Alle Pages-Projekte unter `seb-nsu.github.io` teilen sich den Browserspeicher. Für den Player ist das nur relevant, weil er Paket und offene Ergebnisse speichert. Eine eigene Subdomain oder Cloudflare Pages vermeidet das; sonst Speicher-Schlüssel mit eindeutigem Präfix.

### 8.4 Sicherheit
| Risiko | Maßnahme |
|---|---|
| Persönliche Daten im Netz | Player ohne Daten; Paket nur im `#`-Teil des Links, wird nicht an den Server gesendet |
| Link gerät in fremde Hände | Enthält nur Workouts, keine Historie oder Gesundheitsangaben; Beschwerden werden nie ins Paket geschrieben |
| Manipulierte Pakete oder Ergebnisdateien | Schema-Prüfung auf beiden Seiten, Größenlimit, kein HTML aus Daten rendern |
| Schadcode | Strikte Content Security Policy im Player, wenige Abhängigkeiten, Lockfile, Dependabot |
| Daten an KI | Nur am Rechner, nur ausgewählte Inhalte, Vorschau vor dem Kopieren |
| Datenverlust | Rechner: Git-Repo als Sicherung. Handy: nur offene Ergebnisse gefährdet (akzeptiert) |

---

## 9. KI-Brücke (Rechner)
Prompt aus Ziel, Equipment, Gewichten, Präferenzen und Historie erzeugen → in Claude/ChatGPT/Gemini einfügen → Antwort zurückkopieren → Schema-Prüfung, Übungszuordnung, Sicherheitsregeln → als Workout, Plan oder Paket übernehmen.

---

## 10. Statistik (Rechner)
Trainingskalender, Häufigkeit und Dauer, Verteilung nach Art und Ort, Ziel-Mix Ist vs. Soll, Gewichtsverlauf pro Übung, geschätztes 1RM, Volumen pro Muskelgruppe, Benchmark- und AMRAP/For-Time-Verlauf, genutzte Alternativen (zeigt, welche Geräte oft besetzt sind), Muskelkarte.

---

## 11. Roadmap und Aufwand (neu geschätzt)

| Phase | Inhalt | Aufwand (grob) |
|---|---|---:|
| 0 | Player-Prototyp auf dem iPhone: Link mit Paket öffnen, offline, Wake Lock, Ton, Teilen einer Datei; GitHub Action für Pages | 6–10 Std. |
| 1 | Studio-Gerüst, Datenformat, File System Access, Ergebnis-Import aus dem Eingangsordner | 8–14 Std. |
| 2 | Übungsdaten zusammenführen (movekit + Free Exercise DB), 150–250 Übungen, Zusatzfelder | 15–30 Std. |
| 3 | Orte, Equipment, Gewichte, Präferenzen | 5–8 Std. |
| 4 | Generator + Paketzusammenstellung + Sicherheitsregeln + Tests | 20–35 Std. |
| 5 | Paket-Export (Link, QR) und Player-Trainingsmodus vollständig | 12–20 Std. |
| 6 | Historie, Rekorde, Statistik | 10–18 Std. |
| **v1.0** | | **≈ 76–135 Std.** |
| v1.1 | Workout-Editor, WOD-Archiv/NexoWOD-Import, Progression, KI-Brücke | 20–35 Std. |
| v1.2 (optional) | Statistik unterwegs über Cloudflare Access; Bilder im Player | 8–15 Std. |

Phase 0 zuerst: Sie prüft die riskanten iPhone-Punkte mit wenig Aufwand, bevor am Rechner viel gebaut wird.

---

## 12. Offene Punkte

| Nr. | Frage | Wofür |
|---|---|---|
| 1 | ~~Browser am Rechner~~ → geklärt: Edge (Entscheidung 16) | File System Access API |
| 2 | ~~iCloud Drive oder OneDrive~~ → geklärt: OneDrive (Entscheidung 17) | Eingangsordner am Rechner |
| 3 | Kurzhantelgewichte zuhause und Arbeit, Kettlebell-Gewicht Arbeit → im Studio unter „Orte“ eintragen (seit Phase 3) | Lastberechnung |
| 4 | Studioausstattung (ab Januar 2027) → im Studio unter „Orte“ eintragen | Studioprofil |
| 5 | ~~Standard-Mix im Paket~~ → Vorschlag übernommen (3 Metcon, 2 Kraft, 2 Bodyweight, 1 locker), im Studio unter „Einstellungen“ änderbar (Entscheidung 19) | Paketplan |
| 6 | Beherrschte Skills (Double Unders, Pull-ups, Thruster …) → im Studio je Übung „beherrscht“ ankreuzen | Generator-Startwerte |
| 7 | ~~Design~~ → Vorschlag übernommen (dunkel, Akzent Orange), im Studio unter „Einstellungen“ änderbar; Player folgt in Phase 5 (Entscheidung 19) | Player und Studio |

---

## Anhang A – Recherche Übungsdatenbanken und Generatoren (16.12.2026)

### A.1 Übungsdaten (heruntergeladen und ausgewertet)

| Datensatz | Übungen | Bewegungsmuster | Deutsch | Bilder nutzbar | Passend zu Zuhause* |
|---|---:|:---:|:---:|:---:|---:|
| movekit | 697 | ✅ 14 Muster | ✅ Namen + Kurztext | ❌ (Wasserzeichen) | 258 |
| Free Exercise DB | 873 | ❌ | ❌ | ✅ | – |
| kinetic-place | 908 | ❌ | ❌ | ❌ | – |
| RepDB Free | 708 | ❌ | ✅ vollständig | ✅ mit Auflagen | – |

\* Nur Körpergewicht, Kurzhantel, Kettlebell, Band, Slider, Stuhl, Wand, Handtuch. Arbeit (ohne Band/Slider): 230.

Nicht verwenden: ExerciseDB (kommerziell, Speicherverbot), Medien aus `hasaneyldrm/exercises-dataset` (© Gym visual), `zohar-ui/open-exercise-db` noch im Aufbau (beobachten).

CrossFit-Abdeckung überall dünn: Double Unders, Slider-Übungen, Ruderer als Metcon-Baustein fehlen weitgehend → eigene Ergänzung.

### A.2 Generatoren

| Projekt | Lizenz | Bewertung |
|---|---|---|
| Garage WOD / GRGWOD | MIT | ~30 fest codierte Bewegungen, Equipment-Parameter ungenutzt; Ideen übernehmen (Seed, Lücken-Gewichtung, Begründung) |
| workout.cool | MIT | Große Plattform, serverbasiert; Vorbild für Builder-UI und Datenmodell |
| mkirchner/cfb, gaizkadc/amrap-wod-generator, AlexFourgs/WOD_Generator | – / MIT | Zu klein oder veraltet |
| dgurkaynak/wod-generator, 92bondstreet/wod | keine / fremde Inhalte | Nicht verwenden |
| The WOD Generator, SmartWOD, Muscle WOD | proprietär | Funktionsvorbild |

Fazit: Kein offener Generator berücksichtigt Equipment, Gewichte und Historie gemeinsam → Eigenentwicklung.

---

## Quellen
- GitHub Docs: privat veröffentlichte Pages nur mit Enterprise Cloud – https://docs.github.com/en/enterprise-cloud@latest/organizations/managing-organization-settings/managing-the-publication-of-github-pages-sites-for-your-organization
- Cloudflare Zero Trust Pläne – https://www.cloudflare.com/plans/sase-zero-trust.md
- Safari 18.4 Release Notes (Wake Lock) – https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes
- W3C Vibration API Implementation Report – https://w3c.github.io/vibration/reports/implementation.html
- GitHub Pages localStorage (geteilter Ursprung) – https://tomashubelbauer.github.io/github-pages-local-storage
- movekit exercise-database – https://github.com/movekit-dev/exercise-database
- Free Exercise DB – https://github.com/yuhonas/free-exercise-db
- kinetic-place/exercises-json – https://github.com/kinetic-place/exercises-json
- RepDB exercise-dataset – https://github.com/RepDB/exercise-dataset
- wger – https://github.com/wger-project/wger
- Garage WOD – https://github.com/tribett/garage-wod
- workout.cool – https://github.com/Snouzy/workout-cool
