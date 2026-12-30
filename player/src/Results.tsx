import { useState } from "react";
import { resultFileName } from "@fitcore/shared";
import { countBrokenResults, loadPackage, loadResults, markResultSent, type StoredResult } from "./storage.ts";
import { shareFile, type ShareOutcome } from "./device.ts";
import { formatClock } from "./timer.ts";

const outcomeText: Record<ShareOutcome, string> = {
  shared: "Geteilt",
  downloaded: "Als Download gespeichert",
  cancelled: "Teilen abgebrochen",
  failed: "Teilen nicht möglich",
};

function scoreText(r: StoredResult["result"]): string {
  const s = r.score;
  if (!s) return "ohne Wertung";
  const parts: string[] = [];
  if (s.rounds !== undefined) parts.push(`${s.rounds} Runden${s.reps ? ` + ${s.reps}` : ""}`);
  else if (s.reps !== undefined) parts.push(`${s.reps} Wdh`);
  if (s.timeSec !== undefined) parts.push(formatClock(s.timeSec * 1000));
  if (s.text) parts.push(s.text);
  return parts.join(" · ");
}

export function ResultsView(props: { onBack: () => void; onChange: () => void }) {
  const [results, setResults] = useState(() => loadResults());
  const [message, setMessage] = useState<Record<string, string>>({});
  const broken = countBrokenResults();
  const pkg = loadPackage();
  const nameOf = (r: StoredResult["result"]) =>
    pkg?.id === r.packageId ? (pkg.w.find((w) => w.id === r.workoutId)?.name ?? "Workout") : "Workout aus älterem Paket";

  const share = async (r: StoredResult["result"]) => {
    const outcome = await shareFile(resultFileName(r), JSON.stringify(r, null, 2));
    if (outcome === "shared" || outcome === "downloaded") markResultSent(r.id);
    setMessage((m) => ({ ...m, [r.id]: outcomeText[outcome] }));
    setResults(loadResults());
    props.onChange();
  };

  const markSent = (id: string) => {
    markResultSent(id);
    setResults(loadResults());
    props.onChange();
  };

  const sorted = [...results].sort((a, b) => b.result.finished.localeCompare(a.result.finished));
  return (
    <main>
      <button className="back" onClick={props.onBack}>
        ‹ Paket
      </button>
      <h1>Ergebnisse</h1>
      <p className="muted small">„Teilen“ öffnet das iOS-Teilen-Menü. Dort „In Dateien sichern“ und den Ordner FITCORE-Eingang (iCloud Drive oder OneDrive) wählen.</p>
      {broken > 0 && (
        <p className="error" role="alert">
          {broken === 1 ? "Ein gespeichertes Ergebnis ist" : `${broken} gespeicherte Ergebnisse sind`} beschädigt und {broken === 1 ? "lässt" : "lassen"} sich nicht anzeigen oder teilen. Es wurde nichts
          gelöscht, alle anderen Ergebnisse stehen hier.
        </p>
      )}
      {sorted.length === 0 && <p>Noch keine Ergebnisse. Nach einem Training auf „Training beenden“ tippen, dann steht das Ergebnis hier zum Teilen.</p>}
      <ul className="results">
        {sorted.map(({ result: r, sentAt }) => (
          <li key={r.id} className={sentAt ? "sent" : "open"}>
            <div className="item-main">
              <span className="item-name">{nameOf(r)}</span>
              <span className="item-rx">{new Date(r.finished).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}</span>
            </div>
            <div className="muted">
              {scoreText(r)}
              {r.rpe ? ` · RPE ${r.rpe}` : ""}
            </div>
            <div className="muted small">{sentAt ? `✓ gesendet ${new Date(sentAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}` : "⏳ noch nicht gesendet"}</div>
            <div className="result-actions">
              <button className={sentAt ? "secondary" : "primary"} onClick={() => void share(r)}>
                {sentAt ? "Erneut teilen" : "Ergebnis teilen"}
              </button>
              {!sentAt && (
                <button className="secondary" onClick={() => markSent(r.id)}>
                  Als gesendet markieren
                </button>
              )}
            </div>
            {message[r.id] && <div className="small">{message[r.id]}</div>}
          </li>
        ))}
      </ul>
    </main>
  );
}
