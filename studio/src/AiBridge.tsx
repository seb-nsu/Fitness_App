import { useState } from "react";
import { workoutKinds } from "@fitcore/shared";
import { buildPrompt, parseAiAnswer, MAX_AI_ANSWER_CHARS, type AiImport } from "@fitcore/shared/ai";
import { kindLabels, type GeneratedWorkout, type ItemEnv } from "@fitcore/shared/generator";
import type { WorkoutKind } from "@fitcore/shared/settings";

// AI bridge (Konzept-v3 Kap. 9): copy a prompt into Claude/ChatGPT/Gemini, paste the answer back.
// The answer is checked like any untrusted input and shown as text only.

export function AiBridge(props: {
  env: ItemEnv | null;
  window: [number, number];
  recent: Partial<Record<WorkoutKind, number>>;
  recentDays: number;
  room: number;
  onTake: (workouts: GeneratedWorkout[]) => void;
}) {
  const [count, setCount] = useState(2);
  const [kinds, setKinds] = useState<WorkoutKind[]>(["metcon", "strength"]);
  const [wish, setWish] = useState("");
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<AiImport | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  if (!props.env) return null;
  const env = props.env;

  async function copyPrompt() {
    const prompt = buildPrompt({ env, window: props.window, count, kinds: kinds.length ? kinds : ["metcon"], recent: props.recent, recentDays: props.recentDays, wish });
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(`Prompt kopiert (${prompt.length.toLocaleString("de-DE")} Zeichen). In Claude, ChatGPT oder Gemini einfügen und die Antwort unten einfügen.`);
    } catch {
      setCopied("Kopieren nicht erlaubt. Bitte im Browser die Zwischenablage freigeben.");
    }
  }

  return (
    <details className="card ai">
      <summary>
        <h2 style={{ display: "inline" }}>KI-Brücke</h2> <span className="muted small">Workouts von einer KI vorschlagen lassen (Kopieren und Einfügen)</span>
      </summary>
      <div className="filters">
        <label>
          Anzahl
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {workoutKinds.map((k) => (
          <label key={k} className="check">
            <input type="checkbox" checked={kinds.includes(k)} onChange={(e) => setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))} /> {kindLabels[k]}
          </label>
        ))}
        <input type="text" placeholder="Wunsch, z. B. Fokus Oberkörper" maxLength={300} size={30} value={wish} onChange={(e) => setWish(e.target.value)} />
        <button onClick={copyPrompt}>Prompt kopieren</button>
      </div>
      {copied && <p className="muted small">{copied}</p>}
      <p className="muted small">Der Prompt enthält Ort, Equipment, Gewichte, Regeln, die Übungsliste und die Anzahl der letzten Trainings je Art. Beschwerden und Notizen kommen nicht hinein.</p>
      <textarea
        className="answer"
        rows={6}
        maxLength={MAX_AI_ANSWER_CHARS}
        placeholder="Antwort der KI hier einfügen"
        value={answer}
        onChange={(e) => {
          setAnswer(e.target.value);
          setResult(null);
        }}
      />
      <div className="actions">
        <button disabled={!answer.trim()} onClick={() => setResult(parseAiAnswer(answer, env))}>
          Antwort prüfen
        </button>
        {result && result.workouts.length > 0 && (
          <button
            className="primary"
            disabled={props.room <= 0}
            onClick={() => {
              props.onTake(result.workouts.slice(0, props.room));
              setResult(null);
              setAnswer("");
            }}
          >
            {Math.min(result.workouts.length, props.room)} Workout(s) ins Paket übernehmen
          </button>
        )}
      </div>
      {result && (
        <div className="report">
          {result.workouts.length > 0 && (
            <p className="ok">
              Geprüft und übernehmbar: {result.workouts.map((w) => w.workout.name).join(", ")}
              {result.workouts.length > props.room && ` (Platz im Paket nur für ${props.room}; vorher Workouts entfernen)`}
            </p>
          )}
          <ul className="small">
            {result.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}
