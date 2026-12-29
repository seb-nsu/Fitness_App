import { useCallback, useEffect, useState } from "react";
import { PackageError, decodePackage, extractPackageData, type Package, type PackageWorkout } from "@fitcore/shared";
import {
  clearSession,
  importPackage,
  loadPackage,
  loadResults,
  loadSession,
  loadSettings,
  pruneResults,
  saveSession,
  saveSettings,
  DEFAULT_REST_SEC,
  type Session,
  type Settings,
} from "./storage.ts";
import { isStandalone, onWakeLockStatus, setIgnoreSilentSwitch, type WakeLockStatus } from "./device.ts";
import { blockSummary, formatDate, kindLabel, loadLabel, workoutSummary } from "./format.ts";
import { SessionView } from "./Session.tsx";
import { ResultsView } from "./Results.tsx";
import { ItemRows, useSwaps } from "./Items.tsx";

type Screen =
  | { name: "list" }
  | { name: "workout"; workoutId: string }
  | { name: "session" }
  | { name: "results" }
  | { name: "import" };

type Notice = { kind: "ok" | "error"; text: string; details?: string[] | undefined };

function errorNotice(e: unknown): Notice {
  if (e instanceof PackageError) return { kind: "error", text: e.message, details: e.details };
  return { kind: "error", text: "Paket konnte nicht gelesen werden" };
}

export function App() {
  const [pkg, setPkg] = useState<Package | null>(() => loadPackage());
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [screen, setScreen] = useState<Screen>(() => (loadSession() ? { name: "session" } : { name: "list" }));
  const [notice, setNotice] = useState<Notice | null>(null);
  const [openResults, setOpenResults] = useState(() => loadResults().filter((r) => !r.sentAt).length);
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings());
  const [updateReady, setUpdateReady] = useState(false);

  const refreshResults = useCallback(() => setOpenResults(loadResults().filter((r) => !r.sentAt).length), []);

  const takeData = useCallback(async (input: string, source: "link" | "paste") => {
    const data = extractPackageData(input);
    if (!data) {
      if (source === "paste") setNotice({ kind: "error", text: "Kein Paket-Link erkannt (erwartet: …#p=…)" });
      return;
    }
    try {
      const next = await decodePackage(data);
      const outcome = importPackage(next, { force: source === "paste" });
      if (outcome === "not-stored") {
        setPkg(next);
        setScreen({ name: "list" });
        setNotice({ kind: "error", text: "Paket geöffnet, aber nicht gespeichert: Der Speicher ist voll oder gesperrt. Nach dem Schließen ist es weg; dann den Link noch einmal öffnen." });
      }
      if (outcome === "new") {
        setPkg(next);
        setScreen({ name: "list" });
        setNotice({ kind: "ok", text: `Paket „${next.loc}“ mit ${next.w.length} Workouts gespeichert` });
      }
    } catch (e) {
      setNotice(errorNotice(e));
    }
  }, []);

  // Package from the link (#p=…). Read on start and whenever the hash changes.
  useEffect(() => {
    const onHash = () => void takeData(location.hash, "link");
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [takeData]);

  useEffect(() => {
    pruneResults();
    setIgnoreSilentSwitch(settings.ignoreSilentSwitch);
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener("fitcore:sw-updated", onUpdate);
    return () => window.removeEventListener("fitcore:sw-updated", onUpdate);
  }, [settings.ignoreSilentSwitch]);

  const updateSettings = (s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
    setIgnoreSilentSwitch(s.ignoreSilentSwitch);
  };

  const startSession = (w: PackageWorkout, swaps: Record<string, number>) => {
    if (!pkg) return;
    const s: Session = {
      packageId: pkg.id,
      workoutId: w.id,
      started: new Date().toISOString(),
      swaps,
      timers: {},
      rounds: 0,
    };
    saveSession(s);
    setSession(s);
    setScreen({ name: "session" });
  };

  const endSession = (saved: boolean) => {
    clearSession();
    setSession(null);
    refreshResults();
    setScreen(saved ? { name: "results" } : { name: "list" });
  };

  const sessionWorkout = session && pkg?.id === session.packageId ? pkg.w.find((w) => w.id === session.workoutId) : undefined;

  let body;
  if (screen.name === "session" && session && sessionWorkout && pkg) {
    body = (
      <SessionView
        pkg={pkg}
        workout={sessionWorkout}
        session={session}
        settings={settings}
        onChange={(s) => {
          setSession(s);
          saveSession(s);
        }}
        onEnd={endSession}
      />
    );
  } else if (screen.name === "results") {
    body = <ResultsView onBack={() => setScreen({ name: "list" })} onChange={refreshResults} />;
  } else if (screen.name === "import" || !pkg) {
    body = <ImportView hasPackage={!!pkg} onData={(text) => void takeData(text, "paste")} onBack={() => setScreen({ name: "list" })} />;
  } else if (screen.name === "workout") {
    const w = pkg.w.find((x) => x.id === screen.workoutId);
    body = w ? (
      <WorkoutView workout={w} onBack={() => setScreen({ name: "list" })} onStart={(swaps) => startSession(w, swaps)} />
    ) : null;
  } else {
    body = (
      <ListView
        pkg={pkg}
        openResults={openResults}
        hasSession={!!session}
        settings={settings}
        onSettings={updateSettings}
        onOpen={(id) => setScreen({ name: "workout", workoutId: id })}
        onResume={() => setScreen({ name: "session" })}
        onResults={() => setScreen({ name: "results" })}
        onImport={() => setScreen({ name: "import" })}
      />
    );
  }

  return (
    <div className="app">
      {updateReady && !session && (
        <button className="banner" onClick={() => location.reload()}>
          Neue Version geladen – tippen zum Aktualisieren
        </button>
      )}
      {notice && (
        <div className={`notice ${notice.kind}`} role="status" onClick={() => setNotice(null)}>
          <strong>{notice.text}</strong>
          {notice.details?.map((d) => <div key={d}>{d}</div>)}
          <div className="hint">Tippen zum Schließen</div>
        </div>
      )}
      {body}
    </div>
  );
}

function ListView(props: {
  pkg: Package;
  openResults: number;
  hasSession: boolean;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onOpen: (id: string) => void;
  onResume: () => void;
  onResults: () => void;
  onImport: () => void;
}) {
  const { pkg, settings } = props;
  const [wake, setWake] = useState<WakeLockStatus>("aus");
  useEffect(() => onWakeLockStatus(setWake), []);
  return (
    <main>
      <header className="pkg-head">
        <h1>
          {pkg.loc} · {pkg.win[0]}–{pkg.win[1]} Min · {pkg.w.length} Workouts
        </h1>
        <p className="muted">Paket vom {formatDate(pkg.created)}</p>
      </header>
      {props.hasSession && (
        <button className="primary wide" onClick={props.onResume}>
          ▶ Laufendes Training fortsetzen
        </button>
      )}
      <ul className="workouts">
        {pkg.w.map((w) => (
          <li key={w.id}>
            <button className="workout-row" onClick={() => props.onOpen(w.id)}>
              <span className="icon">{kindLabel[w.kind].icon}</span>
              <span className="name">{w.name}</span>
              <span className="meta">{workoutSummary(w)}</span>
            </button>
          </li>
        ))}
      </ul>
      <button className="wide secondary" onClick={props.onResults}>
        {props.openResults > 0 ? `⏳ ${props.openResults} Ergebnis${props.openResults > 1 ? "se" : ""} noch nicht gesendet` : "Ergebnisse"}
      </button>
      <details className="settings">
        <summary>Einstellungen und Status</summary>
        <label>
          <input type="checkbox" checked={settings.sound} onChange={(e) => props.onSettings({ ...settings, sound: e.target.checked })} /> Töne
        </label>
        <label>
          <input type="checkbox" checked={settings.speech} onChange={(e) => props.onSettings({ ...settings, speech: e.target.checked })} /> Sprachansagen
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.ignoreSilentSwitch}
            onChange={(e) => props.onSettings({ ...settings, ignoreSilentSwitch: e.target.checked })}
          />{" "}
          Töne auch bei Stummschalter
        </label>
        <label className="rest-setting">
          Pause zwischen Kraftsätzen
          <select value={settings.restSec ?? DEFAULT_REST_SEC} onChange={(e) => props.onSettings({ ...settings, restSec: Number(e.target.value) })}>
            {[45, 60, 75, 90, 120, 150, 180].map((s) => (
              <option key={s} value={s}>
                {s} s
              </option>
            ))}
          </select>
        </label>
        <ul className="status">
          <li>Als Home-Bildschirm-App: {isStandalone() ? "ja" : "nein (Safari)"}</li>
          <li>Offline bereit: {navigator.serviceWorker?.controller ? "ja" : "noch nicht"}</li>
          <li>Bildschirm wach halten: {wake}</li>
          <li>Ton-Sitzung (Stummschalter): {"audioSession" in navigator ? "steuerbar" : "nicht steuerbar"}</li>
        </ul>
        <button className="secondary" onClick={props.onImport}>
          Paket-Link einfügen
        </button>
        <p className="muted small">
          Übungsnamen teils von MoveKit (movekit.com), Lizenz CC BY 4.0, gekürzt und um eigene Hinweise ergänzt.
        </p>
      </details>
    </main>
  );
}

function WorkoutView(props: { workout: PackageWorkout; onBack: () => void; onStart: (swaps: Record<string, number>) => void }) {
  const w = props.workout;
  const [swaps, onSwap] = useSwaps({});
  return (
    <main>
      <button className="back" onClick={props.onBack}>
        ‹ Paket
      </button>
      <h1>
        {kindLabel[w.kind].icon} {w.name}
      </h1>
      <p className="muted">
        {kindLabel[w.kind].label} · ca. {w.min} Min. · Belastung {loadLabel[w.load]}
      </p>
      {w.best && <p className="best">Bisher bestes Ergebnis: {w.best}</p>}
      {w.b.map((b, bi) => (
        <section key={bi} className="block">
          <h2>{blockSummary(b)}</h2>
          <ItemRows block={bi} items={b.x} swaps={swaps} onSwap={onSwap} />
        </section>
      ))}
      <button className="primary wide sticky" onClick={() => props.onStart(swaps)}>
        Training starten
      </button>
    </main>
  );
}

function ImportView(props: { hasPackage: boolean; onData: (text: string) => void; onBack: () => void }) {
  const [text, setText] = useState("");
  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      setText(clip);
      props.onData(clip);
    } catch {
      /* user declined or not supported: the text field remains */
    }
  };
  return (
    <main>
      {props.hasPackage && (
        <button className="back" onClick={props.onBack}>
          ‹ Paket
        </button>
      )}
      <h1>FITCORE Player</h1>
      {!props.hasPackage && <p>Noch kein Workout-Paket gespeichert. Öffne den Paket-Link vom Rechner oder füge ihn hier ein.</p>}
      <p className="muted small">
        Als Home-Bildschirm-App öffnet iOS neue Links in Safari, nicht in der App. Dann den Link kopieren und hier einfügen.
      </p>
      <button className="primary wide" onClick={() => void paste()}>
        Link aus Zwischenablage einfügen
      </button>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="https://…#p=…"
        rows={5}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <button className="wide secondary" disabled={!text.trim()} onClick={() => props.onData(text)}>
        Paket übernehmen
      </button>
    </main>
  );
}
