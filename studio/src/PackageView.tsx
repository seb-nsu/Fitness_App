import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { DrawingView } from "./DrawingView.tsx";
import { drawingOf } from "./drawings.ts";
import { drawQr, planQr } from "./qr.ts";
import { buildLink, shortWorkoutId, type Block, type HistoryEntry, type Item, type Package } from "@fitcore/shared";
import type { Exercise } from "@fitcore/shared/exercise";
import {
  analyzeHistory,
  usableExercises,
  generatePackage,
  kindLabels,
  newSeed,
  regenerateWorkout,
  toDetails,
  toPackage,
  type GeneratedPackage,
  type GeneratorInput,
  type HistoryFact,
} from "@fitcore/shared/generator";
import type { Location, PreferencesFile } from "@fitcore/shared/profile";
import { formatLabels, type SettingsFile } from "@fitcore/shared/settings";
import { workoutRecords } from "@fitcore/shared/stats";
import type { Folder } from "./folder.ts";
import { CatalogError, Loading } from "./States.tsx";
import { loadGeneratorHistory, saveGenerated } from "./packages.ts";
import { WorkoutEditor } from "./WorkoutEditor.tsx";
import { AiBridge } from "./AiBridge.tsx";
import { emptyWorkout, toEditable } from "@fitcore/shared/editor";
import type { LastPerformance } from "@fitcore/shared/progression";

// Konzept-v3 3.1: choose location and time window, generate, curate (lock, regenerate), save and send.

/** Konzept-v3 3.2: previous best for workouts done before (same name). */
export function withBest(pkg: Package, history: readonly HistoryEntry[]): Package {
  const best = new Map(workoutRecords(history).flatMap((r) => (r.best ? [[r.name, r.best.text] as const] : [])));
  return { ...pkg, w: pkg.w.map((w) => (best.has(w.name) ? { ...w, best: best.get(w.name)!.slice(0, 80) } : w)) };
}

export function localDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function amount(x: { r?: number; s?: number; m?: number; cal?: number; kg?: number }): string {
  const parts: string[] = [];
  if (x.r !== undefined) parts.push(`${x.r}×`);
  if (x.s !== undefined) parts.push(`${x.s} s`);
  if (x.m !== undefined) parts.push(`${x.m} m`);
  if (x.cal !== undefined) parts.push(`${x.cal} kcal`);
  return parts.join(" ");
}

export function blockTitle(b: Block): string {
  const base = { warmup: "Warm-up", strength: "Kraft", metcon: "Metcon", cooldown: b.rounds ? "Mobility" : "Cool-down" }[b.t];
  // One light set of each strength exercise before the working sets.
  if (b.t === "warmup" && b.rounds === 1 && b.x.every((x) => x.kg !== undefined)) return "Aufwärmsätze";
  if (b.fmt === "amrap") return `AMRAP ${b.cap}′`;
  if (b.fmt === "emom") return `EMOM ${b.cap}′`;
  if (b.fmt === "fortime") return `For Time · ${b.rounds} Runden, max. ${b.cap}′`;
  if (b.fmt === "sets") return `${base} · ${b.rounds} Sätze im Wechsel`;
  return b.rounds ? `${base} · ${b.rounds} Runden` : base;
}

/** Names open the line drawing below the item. Without a drawing the name stays plain text. */
function ItemLine({ x, exerciseId, altIds }: { x: Item; exerciseId?: string; altIds: readonly string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = [{ id: exerciseId, n: x.n }, ...(x.alt ?? []).map((a, i) => ({ id: altIds[i], n: a.n }))].find((e) => e.id !== undefined && e.id === open);
  const drawing = shown?.id ? drawingOf(shown.id) : undefined;
  const name = (id: string | undefined, n: string) =>
    id && drawingOf(id) ? (
      <button className="show-drawing" aria-expanded={open === id} title="Zeichnung zeigen" onClick={() => setOpen(open === id ? null : id)}>
        {n}
      </button>
    ) : (
      n
    );
  return (
    <li>
      <span className="amount">{amount(x)}</span> {name(exerciseId, x.n)}
      {x.kg !== undefined && <span className="tag">{x.kg.toLocaleString("de-DE")} kg</span>}
      {x.cue && <span className="muted small"> · {x.cue}</span>}
      {x.alt && (
        <div className="muted small">
          Alternativen:{" "}
          {x.alt.map((a, i) => (
            <Fragment key={i}>
              {i > 0 && " / "}
              {name(altIds[i], a.n)} ({amount(a)}
              {a.kg !== undefined && ` · ${a.kg.toLocaleString("de-DE")} kg`})
            </Fragment>
          ))}
        </div>
      )}
      {shown && drawing && <DrawingView key={shown.id} drawing={drawing} name={shown.n} />}
    </li>
  );
}

function QrBox({ link }: { link: string }) {
  const plan = useMemo(() => planQr(link), [link]);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (plan.ok && ref.current) drawQr(ref.current, plan);
  }, [plan]);
  if (!plan.ok) return <p className="muted small">{plan.reason}</p>;
  return (
    <div className="qr">
      <canvas ref={ref} aria-label="QR-Code mit dem Paket-Link" />
      <p className="muted small">QR-Code (Version {plan.version}) mit der iPhone-Kamera scannen.</p>
    </div>
  );
}

export function PackageView(props: {
  /** The tab is open. While hidden, the view keeps its state but reads nothing. */
  active: boolean;
  canWrite: boolean;
  data: Folder | null;
  exercises: readonly Exercise[] | null;
  catalogError: string | null;
  locations: readonly Location[];
  /** Why orte.json could not be used, if it exists but is invalid. */
  locationsProblem: string | null;
  prefs: PreferencesFile;
  settings: SettingsFile;
  history: readonly HistoryEntry[];
  onSaved: (pkg: Package) => void;
}) {
  const { settings, locations } = props;
  const g = settings.generator;
  const [locId, setLocId] = useState(locations[0]?.id ?? "");
  const [windowIndex, setWindowIndex] = useState(0);
  const [size, setSize] = useState(g.packageSize);
  const [seed, setSeed] = useState(() => newSeed());
  const [gen, setGen] = useState<GeneratedPackage | null>(null);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [progression, setProgression] = useState<Map<string, LastPerformance>>(new Map());
  const [locked, setLocked] = useState<Set<number>>(new Set());
  const [facts, setFacts] = useState<HistoryFact[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ pkg: Package; link: string; copied: boolean } | null>(null);

  useEffect(() => setSize(g.packageSize), [g.packageSize]);
  useEffect(() => {
    if (windowIndex >= g.windows.length) setWindowIndex(0);
  }, [g.windows.length, windowIndex]);
  useEffect(() => {
    if (!locations.some((l) => l.id === locId)) setLocId(locations[0]?.id ?? "");
  }, [locations, locId]);

  // History facts (patterns come from the details files of earlier packages), read again on every visit.
  useEffect(() => {
    let cancelled = false;
    if (!props.active || !props.data || !props.exercises) return;
    loadGeneratorHistory(props.data, props.history, props.exercises, Math.max(g.historyDays, 28), new Date()).then(
      (h) => {
        if (cancelled) return;
        setHistoryFailed(false);
        setFacts(h.facts);
        setProgression(h.progression);
      },
      () => {
        if (cancelled) return;
        setFacts([]);
        setHistoryFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [props.active, props.data, props.history, props.exercises, g.historyDays]);

  const location = locations.find((l) => l.id === locId);
  const win = g.windows[windowIndex] ?? g.windows[0]!;

  const input = useMemo((): GeneratorInput | null => {
    if (!location || !props.exercises || !facts) return null;
    return {
      catalog: props.exercises,
      location,
      prefs: props.prefs.exercises,
      window: [win[0], win[1]],
      size,
      settings: g,
      history: facts,
      progression,
      now: new Date(),
      seed,
    };
  }, [location, props.exercises, props.prefs, win, size, g, facts, seed, progression]);
  const catalogMap = useMemo(() => new Map((props.exercises ?? []).map((e) => [e.id, e])), [props.exercises]);
  const usable = useMemo(() => (input ? usableExercises(input) : []), [input]);

  if (!props.canWrite) return <section className="card">Erst im Reiter „Training“ den Datenordner wählen und einrichten.</section>;
  if (props.catalogError) return <CatalogError reason={props.catalogError} />;
  if (!props.exercises) return <Loading what="Übungskatalog" hint="Läuft das Studio noch? Sonst neu starten und die Seite neu laden." />;
  if (props.locationsProblem)
    return (
      <p className="banner error" role="alert">
        <code>orte.json</code> im Datenordner ist ungültig ({props.locationsProblem}). Bitte die Datei prüfen oder umbenennen, dann die Seite neu laden.
      </p>
    );
  if (locations.length === 0) return <section className="card">Erst im Reiter „Orte“ die Orte anlegen.</section>;

  function run(nextSeed: string, keepLocked: boolean) {
    if (!input) return;
    setError(null);
    setSaved(null);
    try {
      const keep = keepLocked && gen ? gen.workouts.map((w, i) => (locked.has(i) ? w : undefined)) : [];
      setSeed(nextSeed);
      setGen(generatePackage({ ...input, seed: nextSeed }, keep));
      if (!keepLocked) setLocked(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function basePackage(): GeneratedPackage | null {
    if (gen) return gen;
    if (!input || !location) return null;
    return { seed, window: [win[0], win[1]], locationId: location.id, workouts: [], warnings: [], history: analyzeHistory(input.history, g, input.now) };
  }

  function putWorkout(index: number | "new", w: GeneratedPackage["workouts"][number]) {
    const base = basePackage();
    if (!base) return;
    setSaved(null);
    setGen({ ...base, workouts: index === "new" ? [...base.workouts, w] : base.workouts.map((x, i) => (i === index ? w : x)) });
    setEditing(null);
  }

  function removeWorkout(i: number) {
    if (!gen) return;
    setSaved(null);
    setGen({ ...gen, workouts: gen.workouts.filter((_, j) => j !== i) });
    setLocked((s) => new Set([...s].filter((x) => x !== i).map((x) => (x > i ? x - 1 : x))));
  }

  function regenerate(i: number) {
    if (!input || !gen) return;
    setSaved(null);
    setGen(regenerateWorkout(input, gen, i, newSeed()));
  }

  function toggleLock(i: number) {
    setLocked((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  }

  async function save() {
    if (!gen || !location || !props.data) return;
    setError(null);
    try {
      const pkg = withBest(
        toPackage(gen, { id: crypto.randomUUID(), created: localDate(), locationName: location.name, workoutId: shortWorkoutId }),
        props.history,
      );
      await saveGenerated(props.data, pkg, toDetails(gen, pkg));
      const link = await buildLink(settings.playerUrl, pkg);
      let copied = false;
      try {
        await navigator.clipboard.writeText(link);
        copied = true;
      } catch {
        copied = false;
      }
      setSaved({ pkg, link, copied });
      props.onSaved(pkg);
    } catch (e) {
      setError(`Speichern fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const tooSmall = gen && gen.workouts.length < 6;
  const count = gen?.workouts.length ?? 0;
  const recent = facts && input ? analyzeHistory(facts, g, input.now).kindCounts : {};

  return (
    <div className="stack">
      <section className="card">
        <h2>Neues Paket</h2>
        <div className="filters">
          <label>
            Ort
            <select value={locId} onChange={(e) => setLocId(e.target.value)}>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Zeitfenster
            <select value={windowIndex} onChange={(e) => setWindowIndex(Number(e.target.value))}>
              {g.windows.map((w, i) => (
                <option key={i} value={i}>
                  {w[0]}–{w[1]} Min.
                </option>
              ))}
            </select>
          </label>
          <label>
            Workouts
            <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
              {[6, 7, 8, 9, 10, 11, 12].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Seed
            <input type="text" value={seed} size={8} maxLength={40} onChange={(e) => setSeed(e.target.value.trim())} onBlur={() => !seed && setSeed(newSeed())} />
          </label>
          <button className="primary" disabled={!input} onClick={() => run(seed || newSeed(), false)}>
            Generieren
          </button>
          {gen && (
            <button onClick={() => run(newSeed(), true)} title="Gesperrte Workouts bleiben">
              Neu würfeln{locked.size > 0 ? ` (${locked.size} gesperrt)` : ""}
            </button>
          )}
        </div>
        <p className="muted small">
          {facts === null
            ? "Lese Historie …"
            : historyFailed
              ? "Die Historie ließ sich nicht auswerten. Das Paket entsteht ohne sie, also auch ohne Rücksicht auf die letzten Trainings."
            : `Historie: ${facts.length} Training(s) der letzten Wochen berücksichtigt. Gleicher Seed, gleiche Eingaben → gleiches Paket.`}
        </p>
      </section>

      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}

      {input && (
        <AiBridge
          env={input}
          window={[win[0], win[1]]}
          recent={recent}
          recentDays={g.historyDays}
          room={12 - count}
          onTake={(ws) => {
            const base = basePackage();
            if (!base) return;
            setSaved(null);
            setGen({ ...base, workouts: [...base.workouts, ...ws].slice(0, 12) });
          }}
        />
      )}

      {editing === "new" && input && (
        <WorkoutEditor initial={emptyWorkout()} reasons={["Eigenes Workout"]} env={input} catalog={catalogMap} usable={usable} onSave={(w) => putWorkout("new", w)} onCancel={() => setEditing(null)} />
      )}

      {gen && (
        <>
          {gen.warnings.map((w) => (
            <p key={w} className="banner warnbox" role="status">
              {w}
            </p>
          ))}
          <section className="card">
            <div className="row" style={{ marginTop: 0 }}>
              <p>
                <strong>{location?.name}</strong> · {gen.window[0]}–{gen.window[1]} Min. · {gen.workouts.length} Workouts · Seed <code>{gen.seed}</code>
              </p>
              <span className="actions">
              {tooSmall && <span className="warn small">mindestens 6 Workouts nötig</span>}
              <button disabled={count >= 12 || editing !== null || !!saved} onClick={() => setEditing("new")}>
                + Eigenes Workout
              </button>
              <button className="primary" disabled={!!tooSmall || !!saved || editing !== null} onClick={save}>
                {saved ? "Gespeichert" : "Paket speichern und Link kopieren"}
              </button>
              </span>
            </div>
            {saved && (
              <div className="saved">
                <p className="ok">
                  Gespeichert als <code>pakete/{saved.pkg.id}.json</code>. {saved.copied ? "Link ist in der Zwischenablage" : "Link unten kopieren"} ({saved.link.length.toLocaleString("de-DE")} Zeichen).
                </p>
                <textarea readOnly rows={3} value={saved.link} onFocus={(e) => e.currentTarget.select()} />
                <QrBox link={saved.link} />
              </div>
            )}
          </section>
          <div className="workouts">
            {gen.workouts.map((w, i) =>
              editing === i && input ? (
                <WorkoutEditor key={i} initial={toEditable(w)} reasons={w.reasons} env={input} catalog={catalogMap} usable={usable} onSave={(nw) => putWorkout(i, nw)} onCancel={() => setEditing(null)} />
              ) : (
              <section key={i} className={`card workout${locked.has(i) ? " locked" : ""}`}>
                <div className="workout-head">
                  <div>
                    <h3>{w.workout.name}</h3>
                    <p className="muted small">
                      {kindLabels[w.workout.kind]}
                      {w.format ? ` · ${formatLabels[w.format]}` : ""} · ca. {w.workout.min} Min. · Belastung {"●".repeat(w.workout.load)}
                      {"○".repeat(3 - w.workout.load)}
                    </p>
                  </div>
                  <div className="actions">
                    <button aria-pressed={locked.has(i)} onClick={() => toggleLock(i)} title="Bleibt beim Neu-Würfeln erhalten">
                      {locked.has(i) ? "🔒 Gesperrt" : "Sperren"}
                    </button>
                    <button disabled={locked.has(i) || !!saved} onClick={() => regenerate(i)}>
                      Tauschen
                    </button>
                    <button disabled={!!saved || editing !== null} onClick={() => setEditing(i)}>
                      Bearbeiten
                    </button>
                    <button disabled={locked.has(i) || !!saved} onClick={() => removeWorkout(i)} title="Aus dem Paket nehmen">
                      ✕
                    </button>
                  </div>
                </div>
                {w.workout.b.map((b, bi) => (
                  <div key={bi} className="block">
                    <div className="block-title">{blockTitle(b)}</div>
                    <ul>
                      {b.x.map((x, xi) => {
                        const ref = w.refs.find((r) => r.block === bi && r.item === xi);
                        return <ItemLine key={xi} x={x} exerciseId={ref?.id} altIds={ref?.alt ?? []} />;
                      })}
                    </ul>
                  </div>
                ))}
                <details>
                  <summary className="muted small">Begründung</summary>
                  <ul className="small">
                    {w.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </details>
              </section>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}
