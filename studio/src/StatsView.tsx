import { useEffect, useMemo, useState } from "react";
import type { HistoryEntry, Package } from "@fitcore/shared";
import { muscleLabels, type Exercise, type Muscle } from "@fitcore/shared/exercise";
import { kindLabels, type PackageDetails } from "@fitcore/shared/generator";
import type { SettingsFile } from "@fitcore/shared/settings";
import {
  calendar,
  exerciseProgress,
  mixActualVsTarget,
  muscleVolume,
  performedExercises,
  summary,
  swapUsage,
  workoutRecords,
  type ExerciseProgress,
} from "@fitcore/shared/stats";
import type { Folder } from "./folder.ts";
import { MuscleMap } from "./MuscleMap.tsx";
import { LoadError } from "./States.tsx";
import { loadDetails, loadPackages } from "./packages.ts";

// Konzept-v3 Kap. 10: calendar, frequency, mix actual vs. target, loads per exercise, estimated 1RM,
// volume per muscle, workout records, alternatives used. Everything is computed from the data folder.

const kg = (n: number) => `${n.toLocaleString("de-DE")} kg`;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });

export function StatsView(props: {
  canRead: boolean;
  data: Folder | null;
  history: readonly HistoryEntry[];
  exercises: readonly Exercise[] | null;
  settings: SettingsFile;
  /** Show the exercises for a muscle. */
  onMuscle: (m: Muscle) => void;
}) {
  const [files, setFiles] = useState<{ packages: Map<string, Package>; details: Map<string, PackageDetails> } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [days, setDays] = useState(28);

  useEffect(() => {
    let cancelled = false;
    if (!props.data) return;
    setFailed(null);
    const ids = props.history.map((e) => e.result.packageId);
    Promise.all([loadPackages(props.data, ids), loadDetails(props.data, ids)]).then(
      ([packages, details]) => !cancelled && setFiles({ packages, details }),
      (e: unknown) => !cancelled && setFailed(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [props.data, props.history, attempt]);

  const catalog = useMemo(() => new Map((props.exercises ?? []).map((e) => [e.id, e])), [props.exercises]);
  const now = useMemo(() => new Date(), [props.history]);
  const performed = useMemo(
    () => (files ? performedExercises({ entries: props.history, packages: files.packages, details: files.details, catalog }) : []),
    [files, props.history, catalog],
  );

  if (!props.canRead) return <section className="card">Erst im Reiter „Training“ den Datenordner wählen und einrichten.</section>;
  if (props.history.length === 0)
    return <section className="card">Noch keine Trainings in der Historie. Sobald Ergebnisse vom iPhone eingelesen sind, erscheinen hier Kalender, Rekorde und Verläufe.</section>;

  if (failed)
    return <LoadError title="Die Pakete zu den Trainings ließen sich nicht lesen." reason={failed} help="Die Trainings selbst sind unverändert." action="Noch einmal versuchen" onAction={() => setAttempt(attempt + 1)} />;

  const s = summary(props.history, days, now);
  const mix = mixActualVsTarget(props.history, props.settings.generator, now);
  const progress = exerciseProgress(performed);
  const records = workoutRecords(props.history);
  const volume = muscleVolume(performed, catalog, days, now);
  const swaps = swapUsage(performed);

  return (
    <div className="stack">
      <section className="card">
        <div className="row" style={{ marginTop: 0 }}>
          <h2 style={{ margin: 0 }}>Überblick</h2>
          <label className="muted small">
            Zeitraum{" "}
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={7}>7 Tage</option>
              <option value={28}>4 Wochen</option>
              <option value={91}>3 Monate</option>
              <option value={365}>1 Jahr</option>
            </select>
          </label>
        </div>
        <div className="tiles">
          <Tile label="Trainings" value={String(s.count)} />
          <Tile label="Stunden" value={(s.minutes / 60).toLocaleString("de-DE", { maximumFractionDigits: 1 })} />
          <Tile label="Ø Anstrengung (RPE)" value={s.avgRpe !== undefined ? s.avgRpe.toLocaleString("de-DE") : "–"} />
          <Tile label="Pro Woche" value={(s.count / (days / 7)).toLocaleString("de-DE", { maximumFractionDigits: 1 })} />
        </div>
        <Calendar history={props.history} now={now} />
      </section>

      <div className="split-even">
        <section className="card">
          <h2>Ziel-Mix, letzte {props.settings.generator.historyDays} Tage</h2>
          <Bars
            rows={mix.map((r) => ({ label: kindLabels[r.kind], value: r.actual, marker: r.target, text: `${r.actual} % · Soll ${r.target} %` }))}
            max={Math.max(100, ...mix.map((r) => Math.max(r.actual, r.target)))}
          />
          <p className="muted small">Balken = Ist, Strich = Soll aus den Einstellungen.</p>
        </section>
        <section className="card">
          <h2>Nach Ort und Art</h2>
          <Bars rows={s.perLocation.map((l) => ({ label: l.loc, value: l.count, text: String(l.count) }))} max={Math.max(1, ...s.perLocation.map((l) => l.count))} />
          <Bars
            rows={Object.entries(s.perKind)
              .filter(([, v]) => v > 0)
              .map(([k, v]) => ({ label: k === "unknown" ? "ohne Art" : kindLabels[k as keyof typeof kindLabels], value: v, text: String(v) }))}
            max={Math.max(1, ...Object.values(s.perKind))}
          />
        </section>
      </div>

      <section className="card">
        <h2>Verlauf je Übung</h2>
        {!files ? <p className="muted">Lade Pakete …</p> : progress.length === 0 ? <p className="muted">Noch keine Übungen mit Gewicht oder protokollierten Wiederholungen.</p> : <Progress list={progress} />}
      </section>

      <div className="split-even">
        <section className="card">
          <h2>Rekorde je Workout</h2>
          <table>
            <thead>
              <tr>
                <th>Workout</th>
                <th>Mal</th>
                <th>Bestwert</th>
              </tr>
            </thead>
            <tbody>
              {records.slice(0, 15).map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{r.times}</td>
                  <td className="nowrap">{r.best ? `${r.best.text} (${shortDate(r.best.finished)})` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>Volumen je Muskel ({days} Tage)</h2>
          {volume.length === 0 ? (
            <p className="muted">Nur für Pakete aus dem Generator (mit Übungs-IDs).</p>
          ) : (
            <>
              <MuscleMap volume={volume} onMuscle={props.onMuscle} />
              <Bars
                rows={volume.map((v) => ({ label: muscleLabels[v.muscle], value: v.sets, text: `${v.sets.toLocaleString("de-DE")} Sätze`, onClick: () => props.onMuscle(v.muscle) }))}
                max={volume[0]!.sets}
              />
            </>
          )}
          <p className="muted small">Sätze laut Protokoll, sonst 1 je Übung; Nebenmuskeln zählen halb. Klick auf einen Muskel zeigt die Übungen dazu.</p>
        </section>
      </div>

      <section className="card">
        <h2>Genutzte Alternativen</h2>
        {swaps.length === 0 ? (
          <p className="muted">Bisher keine Übung getauscht.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Geplant</th>
                <th>Getauscht</th>
                <th>Stattdessen</th>
              </tr>
            </thead>
            <tbody>
              {swaps.map((w) => (
                <tr key={w.planned}>
                  <td>{w.planned}</td>
                  <td>{w.times}×</td>
                  <td>{w.used.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Tile(props: { label: string; value: string }) {
  return (
    <div className="tile">
      <div className="tile-value">{props.value}</div>
      <div className="muted small">{props.label}</div>
    </div>
  );
}

function Calendar(props: { history: readonly HistoryEntry[]; now: Date }) {
  const days = calendar(props.history, 12, props.now);
  const weeks: (typeof days)[] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return (
    <div className="calendar" role="img" aria-label="Trainingskalender der letzten 12 Wochen">
      <div className="cal-days muted small">
        {["Mo", "", "Mi", "", "Fr", "", "So"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      {weeks.map((w) => (
        <div key={w[0]!.date} className="cal-week">
          {w.map((d) => (
            <span
              key={d.date}
              className={`cal-cell c${Math.min(d.count, 2)}`}
              title={`${new Date(`${d.date}T12:00:00`).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" })}: ${d.count ? `${d.count} Training(s), ${d.minutes} Min.` : "kein Training"}`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function Bars(props: { rows: { label: string; value: number; marker?: number; text: string; onClick?: () => void }[]; max: number }) {
  return (
    <div className="bars">
      {props.rows.map((r) => (
        <div key={r.label} className="bar-row" title={`${r.label}: ${r.text}`}>
          {r.onClick ? (
            <button className="bar-label" onClick={r.onClick}>
              {r.label}
            </button>
          ) : (
            <span className="bar-label">{r.label}</span>
          )}
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${(r.value / props.max) * 100}%` }} />
            {r.marker !== undefined && <span className="bar-marker" style={{ left: `${(r.marker / props.max) * 100}%` }} />}
          </span>
          <span className="bar-text">{r.text}</span>
        </div>
      ))}
    </div>
  );
}

function Progress({ list }: { list: ExerciseProgress[] }) {
  const [key, setKey] = useState(list[0]!.key);
  const g = list.find((x) => x.key === key) ?? list[0]!;
  const W = 1000;
  const H = 240;
  const pad = { l: 44, r: 12, t: 12, b: 24 };
  const pts = g.points;
  const times = pts.map((p) => Date.parse(p.finished));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const inKg = g.unit === "kg";
  const values = pts.map((p) => (inKg ? p.kg : p.bestReps) ?? 0);
  const show = (v: number) => (inKg ? kg(v) : `${v} Wdh.`);
  const vmax = Math.max(...values) * 1.1;
  const x = (t: number) => pad.l + (t1 === t0 ? (W - pad.l - pad.r) / 2 : ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / vmax) * (H - pad.t - pad.b);
  const ticks = [0, vmax / 2, vmax].map((v) => Math.round(v));
  return (
    <>
      <div className="filters">
        <label>
          Übung
          <select value={g.key} onChange={(e) => setKey(e.target.value)}>
            {list.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name} ({p.points.length}×)
              </option>
            ))}
          </select>
        </label>
        <span className="muted">
          {inKg ? `Höchstes Gewicht ${kg(g.maxKg)}` : `Meiste Wiederholungen ${g.maxReps}`}
          {g.bestE1rm !== undefined && ` · geschätztes 1RM ${kg(g.bestE1rm)}`}
        </span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${inKg ? "Gewichtsverlauf" : "Beste Wiederholungen"} ${g.name}`}>
        {ticks.map((v) => (
          <g key={v}>
            <line className="grid" x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} />
            <text className="axis" x={pad.l - 6} y={y(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        <polyline className="series" points={pts.map((_, i) => `${x(times[i]!)},${y(values[i]!)}`).join(" ")} />
        {pts.map((p, i) => (
          <g key={i}>
            <circle className="hit" cx={x(times[i]!)} cy={y(values[i]!)} r={12}>
              <title>{`${shortDate(p.finished)}: ${show(values[i]!)}${inKg && p.bestReps !== undefined ? ` × ${p.bestReps}` : ""}${p.e1rm !== undefined ? ` (1RM ≈ ${kg(p.e1rm)})` : ""}`}</title>
            </circle>
            <circle className="dot" cx={x(times[i]!)} cy={y(values[i]!)} r={4} />
          </g>
        ))}
        <text className="axis" x={pad.l} y={H - 6}>
          {shortDate(pts[0]!.finished)}
        </text>
        {pts.length > 1 && (
          <text className="axis" x={W - pad.r} y={H - 6} textAnchor="end">
            {shortDate(pts.at(-1)!.finished)}
          </text>
        )}
      </svg>
      <details>
        <summary className="muted small">Als Tabelle</summary>
        <table>
          <thead>
            <tr>
              <th>Datum</th>
              {inKg && <th>Gewicht</th>}
              <th>Beste Wdh.</th>
              {inKg && <th>1RM geschätzt</th>}
            </tr>
          </thead>
          <tbody>
            {pts.map((p, i) => (
              <tr key={i}>
                <td>{shortDate(p.finished)}</td>
                {inKg && <td>{kg(p.kg ?? 0)}</td>}
                <td>{p.bestReps ?? "–"}</td>
                {inKg && <td>{p.e1rm !== undefined ? kg(p.e1rm) : "–"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
