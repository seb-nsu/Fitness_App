import { useEffect, useRef, useState } from "react";
import { resultSchema, type Block, type Package, type PackageWorkout, type Result } from "@fitcore/shared";
import { ItemRows } from "./Items.tsx";
import { addResult, type Session, type Settings } from "./storage.ts";
import { beep, keepScreenOn, onWakeLockStatus, speak, unlockAudio, type WakeLockStatus } from "./device.ts";
import { blockSummary, kindLabel, timedFormat } from "./format.ts";
import {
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
  const now = useNow(running);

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

  const setTimer = (bi: number, t: TimerState) => props.onChange({ ...session, timers: { ...session.timers, [bi]: t } });

  const onSwap = (key: string, alt: number | null) => {
    const swaps = { ...session.swaps };
    if (alt === null) delete swaps[key];
    else swaps[key] = alt;
    props.onChange({ ...session, swaps });
  };

  if (finishing) {
    return <ResultForm pkg={props.pkg} workout={w} session={session} now={Date.now()} onBack={() => setFinishing(false)} onSaved={() => props.onEnd(true)} />;
  }

  return (
    <main className={flash ? `flash-${flash}` : ""}>
      <div className="session-head">
        <h1>
          {kindLabel[w.kind].icon} {w.name}
        </h1>
        <span className={`wake ${wake === "aktiv" ? "on" : "off"}`}>{wake === "aktiv" ? "☀︎ Bildschirm bleibt an" : `☾ Wach halten: ${wake}`}</span>
      </div>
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
                onRounds={(r) => props.onChange({ ...session, rounds: r })}
              />
            )}
            <ItemRows block={bi} items={b.x} swaps={session.swaps} onSwap={onSwap} />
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

function mainTimed(w: PackageWorkout, session: Session) {
  for (let bi = 0; bi < w.b.length; bi++) {
    const b = w.b[bi]!;
    const cfg = timerConfig(b);
    const t = session.timers[bi];
    if (cfg && b.t === "metcon") return { cfg, t };
  }
  return null;
}

function ResultForm(props: { pkg: Package; workout: PackageWorkout; session: Session; now: number; onBack: () => void; onSaved: () => void }) {
  const { workout: w, session } = props;
  const main = mainTimed(w, session);
  const forTimeSec =
    main?.cfg.fmt === "fortime" && main.t?.stoppedAt != null && elapsedMs(main.cfg, main.t, props.now) < main.cfg.capMs
      ? Math.round(elapsedMs(main.cfg, main.t, props.now) / 1000)
      : undefined;
  const [rounds, setRounds] = useState(main?.cfg.fmt === "amrap" ? String(session.rounds) : "");
  const [reps, setReps] = useState("");
  const [timeText, setTimeText] = useState(forTimeSec !== undefined ? formatClock(forTimeSec * 1000) : "");
  const [scoreText, setScoreText] = useState("");
  const [rpe, setRpe] = useState(7);
  const [complaintArea, setComplaintArea] = useState("");
  const [complaintNote, setComplaintNote] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const parseTime = (s: string): number | undefined => {
    const m = /^(\d{1,3}):([0-5]\d)$/.exec(s.trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
  };
  const int = (s: string) => (s.trim() && /^\d+$/.test(s.trim()) ? Number(s.trim()) : undefined);

  const save = () => {
    const score = {
      rounds: int(rounds),
      reps: int(reps),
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
      items: Object.entries(session.swaps).map(([key, alt]) => {
        const [block, item] = key.split(".").map(Number);
        return { block: block!, item: item!, swappedTo: alt };
      }),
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
      setError("Speichern fehlgeschlagen (Speicher voll?)");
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
              <input inputMode="numeric" value={rounds} onChange={(e) => setRounds(e.target.value)} />
            </label>
            <label>
              + Wiederholungen
              <input inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} />
            </label>
          </div>
        )}
        {main?.cfg.fmt === "fortime" && (
          <label>
            Zeit (m:ss, leer wenn Zeitlimit erreicht)
            <input inputMode="numeric" value={timeText} onChange={(e) => setTimeText(e.target.value)} placeholder="12:34" />
          </label>
        )}
        <label>
          Ergebnis als Text (optional)
          <input value={scoreText} maxLength={200} onChange={(e) => setScoreText(e.target.value)} placeholder="z. B. 5×5 mit 12 kg" />
        </label>
        <label>
          Anstrengung (RPE): <strong>{rpe}</strong>
          <input type="range" min={1} max={10} value={rpe} onChange={(e) => setRpe(Number(e.target.value))} />
        </label>
        <label>
          Beschwerden (Körperstelle, optional)
          <input value={complaintArea} maxLength={60} onChange={(e) => setComplaintArea(e.target.value)} placeholder="z. B. Knie links" />
        </label>
        {complaintArea.trim() && (
          <label>
            Beschwerden, Notiz
            <input value={complaintNote} maxLength={300} onChange={(e) => setComplaintNote(e.target.value)} />
          </label>
        )}
        <label>
          Notiz
          <textarea value={note} maxLength={1000} rows={3} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary wide" onClick={save}>
          Ergebnis speichern
        </button>
      </div>
    </main>
  );
}
