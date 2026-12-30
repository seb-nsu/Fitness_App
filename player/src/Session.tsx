import { useEffect, useRef, useState } from "react";
import { resultSchema, type Block, type Package, type PackageWorkout, type Result } from "@fitcore/shared";
import { ItemRows } from "./Items.tsx";
import { inputError, numberOrUndefined, parseTime, wholeOrUndefined, type InputKind } from "./inputs.ts";
import { addResult, DEFAULT_REST_SEC, type FormDraft, type Session, type Settings } from "./storage.ts";
import { completeSet, itemKey, resultItems, setsDone, shownItem, undoSet } from "./sets.ts";
import { beep, keepScreenOn, onWakeLockStatus, speak, unlockAudio, type WakeLockStatus } from "./device.ts";
import { blockSummary, kindLabel, timedFormat } from "./format.ts";
import {
  clockCuesBetween,
  clockView,
  startClock,
  type Clock,
  cuesBetween,
  elapsedMs,
  formatClock,
  pauseTimer,
  resumeTimer,
  startTimer,
  stopTimer,
  timerView,
  type TimerConfig,
  type TimerState,
} from "./timer.ts";

function timerConfig(block: Block): TimerConfig | null {
  const fmt = timedFormat(block);
  if (!fmt) return null;
  const capMs = block.cap ? block.cap * 60_000 : fmt === "fortime" ? Infinity : 0;
  return capMs > 0 ? { fmt, capMs } : null;
}

/** Re-renders every 250 ms while active. Display only: all values come from timestamps. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    const onVisible = () => setNow(Date.now());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active]);
  return now;
}

export function SessionView(props: {
  pkg: Package;
  workout: PackageWorkout;
  session: Session;
  settings: Settings;
  onChange: (s: Session) => void;
  onEnd: (saved: boolean) => void;
}) {
  const { workout: w, session, settings } = props;
  const [finishing, setFinishing] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [wake, setWake] = useState<WakeLockStatus>("aus");

  const running = Object.entries(session.timers).some(([bi, t]) => {
    const cfg = timerConfig(w.b[Number(bi)]!);
    return cfg && timerView(cfg, t, Date.now()).phase !== "done";
  });
  const clockRunning = !!session.clock && clockView(session.clock, Date.now()).phase !== "done";
  const now = useNow(running || clockRunning);

  // Keep the screen on for the whole session (rest between sets included).
  useEffect(() => {
    keepScreenOn(true);
    const off = onWakeLockStatus(setWake);
    return () => {
      off();
      keepScreenOn(false);
    };
  }, []);

  // Cues: compare the elapsed time with the last check, fire what lies in between.
  const last = useRef<Record<string, number>>({});
  useEffect(() => {
    for (const [bi, t] of Object.entries(session.timers)) {
      const cfg = timerConfig(w.b[Number(bi)]!);
      if (!cfg) continue;
      const e = elapsedMs(cfg, t, now);
      const prev = last.current[bi];
      last.current[bi] = e;
      if (prev === undefined || t.pausedAt !== null) continue;
      for (const cue of cuesBetween(cfg, prev, e)) {
        if (settings.sound) beep(cue.kind === "say" ? "tick" : cue.kind);
        if (settings.speech && "say" in cue) speak(cue.say);
        if (cue.kind !== "tick") {
          setFlash(cue.kind);
          setTimeout(() => setFlash(null), 600);
        }
      }
    }
  }, [now, session.timers, w.b, settings.sound, settings.speech]);

  const lastClockCheck = useRef<number | null>(null);
  useEffect(() => {
    const c = session.clock;
    const prev = lastClockCheck.current;
    lastClockCheck.current = now;
    if (!c || prev === null) return;
    for (const cue of clockCuesBetween(c, prev, now)) {
      if (settings.sound) beep(cue.kind === "say" ? "tick" : cue.kind);
      if (settings.speech && "say" in cue) speak(cue.say);
      if (cue.kind !== "tick") {
        setFlash(cue.kind);
        setTimeout(() => setFlash(null), 600);
      }
    }
  }, [now, session.clock, settings.sound, settings.speech]);

  const setClock = (clock: Clock | null) => props.onChange({ ...session, clock });
  const startWork = (key: string, label: string, seconds: number) => {
    unlockAudio();
    setClock(startClock(key, label, "work", seconds * 1000, Date.now()));
  };

  // Rounds and time counted after a look at the form win over what was typed there before.
  const formWithout = (patch: { rounds?: undefined; time?: undefined }) => (session.form ? { form: { ...session.form, ...patch } } : {});
  const setTimer = (bi: number, t: TimerState) =>
    props.onChange({ ...session, timers: { ...session.timers, [bi]: t }, ...(t.stoppedAt !== null ? formWithout({ time: undefined }) : {}) });

  const onSwap = (key: string, alt: number | null) => {
    const swaps = { ...session.swaps };
    if (alt === null) delete swaps[key];
    else swaps[key] = alt;
    // A load typed into the result form belongs to the exercise it was typed for.
    const { [key]: _old, ...kg } = session.form?.kg ?? {};
    void _old;
    props.onChange({ ...session, swaps, ...(session.form ? { form: { ...session.form, kg } } : {}) });
  };

  // The training stays mounted behind the form, so loads and reps typed for the current set are still there.
  return (
    <>
    {finishing && (
      <ResultForm
        pkg={props.pkg}
        workout={w}
        session={session}
        now={Date.now()}
        onForm={(form) => props.onChange({ ...session, form })}
        onBack={() => setFinishing(false)}
        onSaved={() => props.onEnd(true)}
      />
    )}
    <main className={flash ? `flash-${flash}` : ""} hidden={finishing}>
      <div className="session-head">
        <h1>
          {kindLabel[w.kind].icon} {w.name}
        </h1>
        <span className={`wake ${wake === "aktiv" ? "on" : "off"}`}>{wake === "aktiv" ? "☀︎ Bildschirm bleibt an" : `☾ Wach halten: ${wake}`}</span>
      </div>
      {session.clock && <ClockPanel clock={session.clock} now={now} onChange={setClock} />}
      {w.b.map((b, bi) => {
        const cfg = timerConfig(b);
        return (
          <section key={bi} className="block">
            <h2>{blockSummary(b)}</h2>
            {cfg && (
              <TimerPanel
                cfg={cfg}
                block={b}
                state={session.timers[bi]}
                now={now}
                rounds={session.rounds}
                settings={settings}
                onState={(t) => setTimer(bi, t)}
                onRounds={(r) => props.onChange({ ...session, rounds: r, ...formWithout({ rounds: undefined }) })}
              />
            )}
            {b.fmt === "sets" && (
              <SetTracker
                block={b}
                blockIndex={bi}
                session={session}
                onDone={(entries) => {
                  unlockAudio();
                  props.onChange(completeSet(session, bi, b, entries, settings.restSec ?? DEFAULT_REST_SEC, Date.now()));
                }}
                onUndo={() => props.onChange(undoSet(session, bi, b))}
              />
            )}
            <ItemRows block={bi} items={b.x} swaps={session.swaps} onSwap={onSwap} onTimed={cfg ? undefined : startWork} activeClock={session.clock?.key} />
          </section>
        );
      })}
      <button className="primary wide" onClick={() => setFinishing(true)}>
        Training beenden
      </button>
      <button
        className="wide danger"
        onClick={() => {
          if (confirmAbort()) props.onEnd(false);
        }}
      >
        Abbrechen ohne Ergebnis
      </button>
    </main>
    </>
  );
}

// window.confirm would block the page; a second tap within 3 s confirms instead.
let abortArmedAt = 0;
function confirmAbort(): boolean {
  const now = Date.now();
  if (now - abortArmedAt < 3000) return true;
  abortArmedAt = now;
  speak("Zum Abbrechen noch einmal tippen");
  return false;
}

function TimerPanel(props: {
  cfg: TimerConfig;
  block: Block;
  state: TimerState | undefined;
  now: number;
  rounds: number;
  settings: Settings;
  onState: (t: TimerState) => void;
  onRounds: (r: number) => void;
}) {
  const { cfg, state, now } = props;
  if (!state) {
    return (
      <button
        className="start"
        onClick={() => {
          // Inside the tap: unlock audio and speech for iOS.
          unlockAudio();
          if (props.settings.speech) speak("Achtung");
          props.onState(startTimer(Date.now()));
        }}
      >
        ▶ {cfg.fmt === "amrap" ? "AMRAP" : cfg.fmt === "emom" ? "EMOM" : "For Time"} starten
        <span className="small">10 s Vorlauf, Ton wird freigeschaltet</span>
      </button>
    );
  }
  const v = timerView(cfg, state, now);
  const big = v.phase === "lead-in" ? formatClock(v.displayMs, true) : formatClock(v.displayMs, cfg.fmt !== "fortime");
  const emomItem = cfg.fmt === "emom" && v.phase !== "lead-in" ? props.block.x[v.interval % props.block.x.length] : undefined;
  return (
    <div className={`timer phase-${v.phase}`}>
      <div className="timer-label">
        {v.phase === "lead-in" && "Gleich geht's los"}
        {v.phase === "running" && cfg.fmt === "amrap" && "verbleibend"}
        {v.phase === "running" && cfg.fmt === "emom" && `Minute ${v.interval + 1} von ${Math.ceil(cfg.capMs / 60_000)}`}
        {v.phase === "running" && cfg.fmt === "fortime" && (Number.isFinite(cfg.capMs) ? `Zeitlimit ${formatClock(cfg.capMs)}` : "läuft")}
        {v.phase === "paused" && "Pause"}
        {v.phase === "done" && "Fertig"}
      </div>
      <div className="timer-big">{big}</div>
      {emomItem && <div className="timer-sub">{emomItem.n}</div>}
      <div className="progress">
        <div style={{ width: `${v.progress * 100}%` }} />
      </div>
      <div className="timer-actions">
        {cfg.fmt === "amrap" && v.phase !== "lead-in" && (
          <>
            <button className="round" onClick={() => props.onRounds(Math.max(0, props.rounds - 1))}>
              −
            </button>
            <button className="round big-tap" onClick={() => props.onRounds(props.rounds + 1)}>
              Runde {props.rounds} <span className="small">+1</span>
            </button>
          </>
        )}
        {cfg.fmt === "fortime" && v.phase === "running" && (
          <button className="primary" onClick={() => props.onState(stopTimer(state, Date.now()))}>
            Fertig!
          </button>
        )}
        {v.phase === "running" && (
          <button className="secondary" onClick={() => props.onState(pauseTimer(state, Date.now()))}>
            Pause
          </button>
        )}
        {v.phase === "paused" && (
          <button
            className="primary"
            onClick={() => {
              unlockAudio();
              props.onState(resumeTimer(state, Date.now()));
            }}
          >
            Weiter
          </button>
        )}
      </div>
    </div>
  );
}

function ClockPanel(props: { clock: Clock; now: number; onChange: (c: Clock | null) => void }) {
  const { clock } = props;
  const v = clockView(clock, props.now);
  return (
    <div className={`timer clock phase-${v.phase === "done" ? "done" : v.phase}`}>
      <div className="timer-label">
        {clock.label}
        {v.phase === "lead-in" && " – gleich"}
        {v.phase === "done" && (clock.kind === "rest" ? " – weiter geht's" : " – fertig")}
      </div>
      <div className="timer-big">{formatClock(v.displayMs, true)}</div>
      <div className="progress">
        <div style={{ width: `${v.progress * 100}%` }} />
      </div>
      <div className="timer-actions">
        {clock.kind === "rest" && v.phase !== "done" && (
          <button className="secondary" onClick={() => props.onChange({ ...clock, durationMs: clock.durationMs + 15_000 })}>
            +15 s
          </button>
        )}
        <button className={v.phase === "done" ? "primary" : "secondary"} onClick={() => props.onChange(null)}>
          {v.phase === "done" ? "OK" : clock.kind === "rest" ? "Pause überspringen" : "Stopp"}
        </button>
      </div>
    </div>
  );
}

/** Which fields were left with an entry. Only those show their error, so nobody is corrected while typing. */
function useLeft() {
  const [left, setLeft] = useState<Record<string, boolean>>({});
  return {
    leave: (...keys: string[]) => setLeft((l) => ({ ...l, ...Object.fromEntries(keys.map((k) => [k, true])) })),
    reset: () => setLeft({}),
    error: (key: string, kind: InputKind, text: string) => (left[key] ? inputError(kind, text) : null),
  };
}

function SetTracker(props: {
  block: Block;
  blockIndex: number;
  session: Session;
  onDone: (entries: { item: number; reps?: number; kg?: number }[]) => void;
  onUndo: () => void;
}) {
  const { block, blockIndex: bi, session } = props;
  const total = block.rounds ?? 1;
  const done = setsDone(session, bi);
  // Inputs start with the plan (or the last logged load); key includes the swap so a new choice resets them.
  const shown = block.x.map((_, i) => shownItem(block, bi, i, session.swaps));
  const swapKey = block.x.map((_, i) => session.swaps[itemKey(bi, i)] ?? "-").join(",");
  const [kg, setKg] = useState<Record<number, string>>({});
  const [reps, setReps] = useState<Record<number, string>>({});
  const left = useLeft();
  useEffect(() => {
    setKg({});
    setReps({});
    left.reset();
  }, [swapKey]);
  const kgValue = (i: number) => kg[i] ?? String(session.log?.[itemKey(bi, i)]?.kg ?? shown[i]!.kg ?? "").replace(".", ",");
  const repsValue = (i: number) => reps[i] ?? (shown[i]!.r !== undefined ? String(shown[i]!.r) : "");

  const wrong = shown.flatMap((x, i) =>
    x.r === undefined ? [] : [...(inputError("kg", kgValue(i)) ? [`kg${i}`] : []), ...(inputError("reps", repsValue(i)) ? [`reps${i}`] : [])],
  );

  return (
    <div className="sets">
      <div className="sets-head">{done >= total ? `Alle ${total} Sätze erledigt ✓` : `Satz ${done + 1} von ${total}`}</div>
      {shown.map((x, i) => {
        const log = session.log?.[itemKey(bi, i)];
        const kgError = left.error(`kg${i}`, "kg", kgValue(i));
        const repsError = left.error(`reps${i}`, "reps", repsValue(i));
        return (
          <div key={i} className="set-row">
            <div className="set-name">{x.n}</div>
            <div className="set-inputs">
              {x.r !== undefined && (
                <label>
                  <input inputMode="decimal" value={kgValue(i)} onChange={(e) => setKg({ ...kg, [i]: e.target.value })} onBlur={() => left.leave(`kg${i}`)} aria-invalid={!!kgError} aria-label={`${x.n} kg`} /> kg
                </label>
              )}
              {x.r !== undefined && (
                <label>
                  <input inputMode="numeric" value={repsValue(i)} onChange={(e) => setReps({ ...reps, [i]: e.target.value })} onBlur={() => left.leave(`reps${i}`)} aria-invalid={!!repsError} aria-label={`${x.n} Wdh`} /> Wdh
                </label>
              )}
              {x.r === undefined && x.s !== undefined && <span className="muted">{x.s} s</span>}
            </div>
            {x.r !== undefined && (kgError || repsError) && (
              <div className="error" role="alert">
                {kgError ? `Gewicht: ${kgError}` : `Wdh: ${repsError}`}
              </div>
            )}
            {log?.reps?.length ? <div className="muted small">erledigt: {log.reps.join(" · ")}</div> : null}
          </div>
        );
      })}
      <div className="timer-actions">
        <button
          className="primary big-tap"
          disabled={done >= total}
          onClick={() => {
            if (wrong.length > 0) return left.leave(...wrong);
            props.onDone(
              shown.map((x, i) => ({
                item: i,
                reps: x.r !== undefined ? numberOrUndefined(repsValue(i)) : undefined,
                kg: numberOrUndefined(kgValue(i)),
              })),
            );
          }}
        >
          Satz {Math.min(done + 1, total)} fertig
        </button>
        {done > 0 && (
          <button className="secondary" onClick={props.onUndo}>
            Rückgängig
          </button>
        )}
      </div>
    </div>
  );
}

function mainTimed(w: PackageWorkout, session: Session) {
  for (let bi = 0; bi < w.b.length; bi++) {
    const b = w.b[bi]!;
    const cfg = timerConfig(b);
    const t = session.timers[bi];
    if (cfg && b.t === "metcon") return { cfg, t };
  }
  return null;
}

export function ResultForm(props: {
  pkg: Package;
  workout: PackageWorkout;
  session: Session;
  now: number;
  /** Every entry goes into the stored session: going back or a reload must not empty the form. */
  onForm: (form: FormDraft) => void;
  onBack: () => void;
  onSaved: () => void;
}) {
  const { workout: w, session } = props;
  const main = mainTimed(w, session);
  const forTimeSec =
    main?.cfg.fmt === "fortime" && main.t?.stoppedAt != null && elapsedMs(main.cfg, main.t, props.now) < main.cfg.capMs
      ? Math.round(elapsedMs(main.cfg, main.t, props.now) / 1000)
      : undefined;
  const form = session.form ?? {};
  const set = (patch: FormDraft) => props.onForm({ ...form, ...patch });
  const rounds = form.rounds ?? (main?.cfg.fmt === "amrap" ? String(session.rounds) : "");
  const reps = form.reps ?? "";
  const timeText = form.time ?? (forTimeSec !== undefined ? formatClock(forTimeSec * 1000) : "");
  const scoreText = form.text ?? "";
  const rpe = form.rpe ?? 7;
  const complaintArea = form.complaintArea ?? "";
  const complaintNote = form.complaintNote ?? "";
  const note = form.note ?? "";
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  // Loads in timed blocks (sets are logged during the session): planned value, editable.
  const loaded = w.b.flatMap((b, bi) =>
    b.fmt === "sets" || b.t === "warmup" || b.t === "cooldown"
      ? []
      : b.x.flatMap((_, ii) => {
          const x = shownItem(b, bi, ii, session.swaps);
          return x.kg !== undefined ? [{ key: itemKey(bi, ii), name: x.n, kg: x.kg }] : [];
        }),
  );
  const kgText: Record<string, string> = Object.fromEntries(loaded.map((l) => [l.key, form.kg?.[l.key] ?? String(l.kg).replace(".", ",")]));

  const left = useLeft();
  const fields: [key: string, kind: InputKind, text: string][] = [
    ["rounds", "whole", rounds],
    ["reps", "whole", reps],
    ["time", "time", timeText],
    ...loaded.map((l): [string, InputKind, string] => [l.key, "kg", kgText[l.key] ?? ""]),
  ];
  const wrong = fields.filter(([, kind, text]) => inputError(kind, text));
  const errorOf = (key: string) => {
    const field = fields.find((f) => f[0] === key);
    return field ? left.error(...field) : null;
  };
  const fieldError = (key: string) => {
    const text = errorOf(key);
    return text && (
      <span className="error" role="alert">
        {text}
      </span>
    );
  };
  const watch = (key: string) => ({ onBlur: () => left.leave(key), "aria-invalid": !!errorOf(key) });


  const save = () => {
    if (wrong.length > 0) {
      left.leave(...wrong.map((f) => f[0]));
      setBlocked(true);
      return;
    }
    setBlocked(false);
    setError(null);
    const score = {
      rounds: wholeOrUndefined(rounds),
      reps: wholeOrUndefined(reps),
      timeSec: parseTime(timeText),
      text: scoreText.trim() || undefined,
    };
    const hasScore = Object.values(score).some((v) => v !== undefined);
    const draft: Result = {
      v: 1,
      id: crypto.randomUUID(),
      packageId: props.pkg.id,
      workoutId: w.id,
      started: session.started,
      finished: new Date().toISOString(),
      score: hasScore ? score : undefined,
      items: resultItems(
        session,
        Object.fromEntries(
          loaded.flatMap((l) => {
            const n = numberOrUndefined(kgText[l.key] ?? "");
            return n !== undefined && n !== l.kg ? [[l.key, n]] : [];
          }),
        ),
      ),
      rpe,
      complaint: complaintArea.trim() ? { area: complaintArea.trim(), note: complaintNote.trim() || undefined } : undefined,
      note: note.trim() || undefined,
    };
    const parsed = resultSchema.safeParse(JSON.parse(JSON.stringify(draft)));
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
      return;
    }
    if (!addResult(parsed.data)) {
      setError("Speichern fehlgeschlagen: Der Speicher ist voll oder gesperrt. Die Eingaben bleiben stehen. Speicher freigeben und noch einmal auf „Ergebnis speichern“ tippen.");
      return;
    }
    props.onSaved();
  };

  return (
    <main>
      <button className="back" onClick={props.onBack}>
        ‹ Zurück zum Training
      </button>
      <h1>Ergebnis: {w.name}</h1>
      {w.best && <p className="best">Bisher: {w.best}</p>}
      <div className="form">
        {main?.cfg.fmt === "amrap" && (
          <div className="row2">
            <label>
              Runden
              <input inputMode="numeric" value={rounds} onChange={(e) => set({ rounds: e.target.value })} {...watch("rounds")} />
              {fieldError("rounds")}
            </label>
            <label>
              + Wiederholungen
              <input inputMode="numeric" value={reps} onChange={(e) => set({ reps: e.target.value })} {...watch("reps")} />
              {fieldError("reps")}
            </label>
          </div>
        )}
        {main?.cfg.fmt === "fortime" && (
          <label>
            Zeit (m:ss, leer wenn Zeitlimit erreicht)
            <input inputMode="numeric" value={timeText} onChange={(e) => set({ time: e.target.value })} placeholder="12:34" {...watch("time")} />
            {fieldError("time")}
          </label>
        )}
        {loaded.length > 0 && (
          <fieldset className="kg-list">
            <legend>Gewichte (nur ändern, wenn anders als geplant)</legend>
            {loaded.map((l) => (
              <label key={l.key} className="kg-row">
                <span>{l.name}</span>
                <span>
                  <input inputMode="decimal" value={kgText[l.key] ?? ""} onChange={(e) => set({ kg: { ...form.kg, [l.key]: e.target.value } })} {...watch(l.key)} /> kg
                  {fieldError(l.key)}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <label>
          Ergebnis als Text (optional)
          <input value={scoreText} maxLength={200} onChange={(e) => set({ text: e.target.value })} placeholder="z. B. 5×5 mit 12 kg" />
        </label>
        <label>
          Anstrengung (RPE): <strong>{rpe}</strong>
          <input type="range" min={1} max={10} value={rpe} onChange={(e) => set({ rpe: Number(e.target.value) })} />
        </label>
        <label>
          Beschwerden (Körperstelle, optional)
          <input value={complaintArea} maxLength={60} onChange={(e) => set({ complaintArea: e.target.value })} placeholder="z. B. Knie links" />
        </label>
        {complaintArea.trim() && (
          <label>
            Beschwerden, Notiz
            <input value={complaintNote} maxLength={300} onChange={(e) => set({ complaintNote: e.target.value })} />
          </label>
        )}
        <label>
          Notiz
          <textarea value={note} maxLength={1000} rows={3} onChange={(e) => set({ note: e.target.value })} />
        </label>
        {blocked && wrong.length > 0 && (
          <p className="error" role="alert">
            Noch nicht gespeichert. Bitte die markierten Felder prüfen.
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary wide" onClick={save}>
          Ergebnis speichern
        </button>
      </div>
    </main>
  );
}
