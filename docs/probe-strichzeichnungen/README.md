# Probe: Übungen als bewegte Strichzeichnung

Stand 29.12.2026. Nur eine Probe mit drei Übungen, in Studio und Player **nicht eingebaut**. Weitere erst nach Sebastians Urteil.

| Übung | Datei | Größe | gzip |
|---|---|---:|---:|
| Kniebeuge | [kniebeuge.svg](kniebeuge.svg) | 8,3 KB | 2,4 KB |
| Liegestütz | [liegestuetz.svg](liegestuetz.svg) | 8,7 KB | 2,2 KB |
| Kettlebell-Swing | [kettlebell-swing.svg](kettlebell-swing.svg) | 9,3 KB | 2,7 KB |

![Einzelbilder der drei Bewegungen](einzelbilder.png)

- Erzeugt mit `node tools/strichzeichnungen.ts`. Jede Übung ist dort eine kurze Beschreibung der Haltung über die Zeit, die Gelenke werden berechnet.
- Die Bewegung steckt als SMIL in der Datei. Sie läuft als `<img>` ohne Skript und mit der strengen Inhaltsrichtlinie des Players (in Chromium geprüft, auf dem iPhone nicht).
- Offen: Die Bewegung hält bei „Bewegung reduzieren“ nicht von selbst an; beim Einbau bräuchte es dafür ein Standbild. Ob die Technik fachlich richtig aussieht, hat noch kein Trainer beurteilt.
- Hochgerechnet (Annahme: gleiche Größe): 100 Übungen etwa 0,9 MB, gepackt etwa 250 KB.

Vorbild für den Stil: [JDhruv14/line-art-animation](https://github.com/JDhruv14/line-art-animation), Commit `f9be468823ce9efa763be038dca1a90077d2404e`, MIT. Der Code hier ist neu geschrieben, es wurde nichts übernommen oder ausgeführt.
