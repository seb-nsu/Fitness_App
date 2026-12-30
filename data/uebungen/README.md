# Übungsdaten

`uebungen.json` ist der Übungskatalog für das Studio. Er wird erzeugt, nicht von Hand geändert:

```
pnpm build:uebungen              # neu erzeugen
pnpm build:uebungen -- --check   # nur prüfen, ob die Datei aktuell ist
```

`pnpm test` schlägt fehl, wenn die Datei nicht zu den Quellen und den drei Pflegedateien passt.

## Übungsnummern für die Links

`woerterbuch.json` wird im selben Lauf erzeugt. Es enthält je Übung ID, Name und Standard-Hinweis. Die Position in der Liste ist die Übungsnummer im Paket-Link (Format 2) und **bleibt für immer gleich**: neue Übungen kommen ans Ende, gelöschte behalten ihren Platz. Die Datei deshalb nie von Hand sortieren, kürzen oder neu anlegen. Der Player bringt sie mit; nach neuen Übungen muss er neu bereitgestellt und auf dem Handy einmal aktualisiert werden, sonst meldet er unbekannte Übungen.

## Was gepflegt wird

| Datei | Inhalt |
|---|---|
| `auswahl.json` | Welche movekit-Übungen übernommen werden: erlaubtes Equipment, Ausschlüsse mit Grund, Ausnahmen (`include`) |
| `eigene.json` | Eigene Übungen (`own-…`), z. B. Double Unders, Slider, Burpee-Varianten, Kettlebell-Varianten |
| `korrekturen.json` | Pro Übungs-ID Felder, die die Regelwerte überschreiben (z. B. `"floor": true`, `"cueDe": "…"`, `"reviewed": true`). `"fedb": false` lässt eine unpassende Anleitung der Free Exercise DB weg |

## Wie der Katalog entsteht

1. **Auswahl:** movekit-Übungen, deren Equipment vollständig in `auswahl.json` steht (seit 16.12.2026 alle movekit-Geräte, auch fürs Fitnessstudio), ohne die Ausschlüsse (Schwimmen, Messtests, Doppelte, Partnerübungen). Welche Übungen an einem Ort möglich sind, entscheidet später das Ortsprofil (Phase 3).
2. **Grunddaten aus movekit** (CC BY 4.0): deutscher Name und Beschreibung, Muster, Equipment, Stufe, einseitig, Muskeln, MET.
3. **Free Exercise DB** (Unlicense): englische Anleitung und Bildpfade, über den movekit-Crosswalk (Treffer „exact“, „alias“, „close“).
4. **Eigene Übungen** aus `eigene.json`.
5. **Zusatzfelder per Regel** (`shared/src/exercise-build.ts`): Belastung, Springen, Lärm, Platz, Boden, Messart, Sekunden je Wiederholung. Die Regeln sind bewusst einfach und lesen Muster, Equipment, Stufe und Wörter im Namen.
6. **Leichter, schwerer, Alternativen:** gleiches Hauptmuster und ähnliche Muskeln; leichter/schwerer eine Stufe daneben, Alternativen bevorzugt mit anderem Gerät.
7. **Korrekturen** aus `korrekturen.json` gehen zuletzt darüber.

`reviewed` steht auf `false`, bis ein Mensch die Zusatzfelder einer Übung angesehen hat. Im Studio unter „Übungen“ lässt sich nach „nur ungeprüfte“ filtern. Geprüft wird, indem man in `korrekturen.json` falsche Werte überschreibt und `"reviewed": true` setzt.

## Lizenz

movekit-Daten: „Exercise data by MoveKit (https://movekit.com), licensed under CC BY 4.0.“ Die Namensnennung steht in `CREDITS.md` und im Studio unter der Übungsliste. Bilder aus movekit (Wasserzeichen) und Medien aus ExerciseDB oder `hasaneyldrm/exercises-dataset` werden nicht verwendet, ebenso die Fotos der Free Exercise DB (Rechte ungeklärt, siehe `CREDITS.md`). Eigene Strichzeichnungen liegen in `data/zeichnungen/`.
