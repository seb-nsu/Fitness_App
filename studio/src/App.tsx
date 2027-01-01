import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ExercisePref, LocationsFile, PreferencesFile } from "@fitcore/shared/profile";
import type { Muscle } from "@fitcore/shared/exercise";
import { newBests, performedExercises, type PersonalBest } from "@fitcore/shared/stats";
import type { HistoryEntry } from "@fitcore/shared";
import { HandleFolder } from "./folder.ts";
import {
  checkPackageText,
  countPackages,
  initDataFolder,
  inspectDataFolder,
  loadHistory,
  savePackage,
  MAX_PACKAGE_FILE_BYTES,
  type DataFolderState,
  type HistoryLoad,
} from "./data.ts";
import { importResults, DONE_DIR, REJECTED_DIR, type ImportReport } from "./importer.ts";
import {
  forgetHandle,
  hasPermission,
  isFileSystemAccessSupported,
  loadHandle,
  pickFolder,
  requestPermission,
  saveHandle,
  type FolderRole,
} from "./handles.ts";
import { KeptView } from "./drafts.tsx";
import { LoadError, Loading, SlowHint, useSlow } from "./States.tsx";
import { ExerciseBrowser } from "./ExerciseBrowser.tsx";
import { LocationsView } from "./LocationsView.tsx";
import { PackageView } from "./PackageView.tsx";
import { SettingsView } from "./SettingsView.tsx";
import { StatsView } from "./StatsView.tsx";
import { applyDesign, loadSettings, saveSettings } from "./settings.ts";
import { defaultSettings, type SettingsFile } from "@fitcore/shared/settings";
import { loadDetails, loadPackages } from "./packages.ts";
import { loadCatalog, type CatalogLoad } from "./exercises.ts";
import {
  EMPTY_PREFERENCES,
  loadLocations,
  loadPreferences,
  saveLocations,
  savePreferences,
  withPreference,
  type FileLoad,
} from "./profile.ts";
import { formatDateTime, formatScore, kindLabel, swapCount, trainingMinutes } from "./format.ts";

interface FolderSlot {
  handle: FileSystemDirectoryHandle | null;
  granted: boolean;
}

const EMPTY: FolderSlot = { handle: null, granted: false };
const NO_ENTRIES: HistoryEntry[] = [];

type View = "training" | "package" | "stats" | "exercises" | "locations" | "settings";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function App() {
  if (!isFileSystemAccessSupported()) return <Unsupported />;
  return <Studio />;
}

function Unsupported() {
  return (
    <div className="app">
      <h1>FITCORE Studio</h1>
      <section className="card">
        <h2>Bitte in Microsoft Edge öffnen</h2>
        <p>
          Das Studio liest und schreibt seine Daten direkt in Ordnern auf diesem Rechner. Das kann nur ein
          Chromium-Browser (Edge oder Chrome). Firefox unterstützt das nicht.
        </p>
        <p className="muted">Adresse kopieren und in Edge einfügen: {location.href}</p>
      </section>
    </div>
  );
}

function Studio() {
  const [data, setData] = useState<FolderSlot>(EMPTY);
  const [inbox, setInbox] = useState<FolderSlot>(EMPTY);
  const [dataState, setDataState] = useState<DataFolderState | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [bests, setBests] = useState<PersonalBest[]>([]);
  const [askMuscle, setAskMuscle] = useState<{ muscle: Muscle } | null>(null);
  const [history, setHistory] = useState<HistoryLoad | null>(null);
  const [packageCount, setPackageCount] = useState(0);
  const [view, showView] = useState<View>("training");
  const [visited, setVisited] = useState<ReadonlySet<View>>(new Set());
  // Counts changes of the data folder: drafts belong to the folder they were made for.
  const [folderNo, setFolderNo] = useState(0);
  const [settings, setSettings] = useState<FileLoad<SettingsFile> | null>(null);
  const [catalog, setCatalog] = useState<CatalogLoad | null>(null);
  const [locations, setLocations] = useState<FileLoad<LocationsFile> | null>(null);
  const [prefs, setPrefs] = useState<PreferencesFile>(EMPTY_PREFERENCES);
  const [prefsProblem, setPrefsProblem] = useState<string | null>(null);

  useEffect(() => {
    loadCatalog().then(setCatalog, (e: unknown) => setCatalog({ ok: false, error: errorText(e) }));
  }, []);

  const setView = (next: View) => {
    showView(next);
    setVisited((v) => new Set(v).add(next));
  };

  const ready = data.granted && dataState === "ready";
  const canImport = ready && inbox.granted;

  const refreshData = useCallback(async (handle: FileSystemDirectoryHandle) => {
    const folder = new HandleFolder(handle);
    setReadError(null);
    try {
      return await readData(folder);
    } catch (e) {
      // Without this the views would stay on "Lade …" or look empty.
      setReadError(errorText(e));
      throw e;
    }
  }, []);

  async function readData(folder: HandleFolder) {
    const state = await inspectDataFolder(folder);
    setDataState(state);
    if (state === "ready") {
      setHistory(await loadHistory(folder));
      setPackageCount(await countPackages(folder));
      setLocations(await loadLocations(folder));
      setSettings(await loadSettings(folder));
      const p = await loadPreferences(folder);
      setPrefs(p.state === "ok" ? p.data : EMPTY_PREFERENCES);
      setPrefsProblem(p.state === "invalid" ? p.reason : null);
    } else {
      setHistory(null);
      setPackageCount(0);
      setLocations(null);
      setSettings(null);
      setPrefs(EMPTY_PREFERENCES);
      setPrefsProblem(null);
    }
    return state;
  }

  const importing = useRef(false);
  const runImport = useCallback(
    async (dataHandle: FileSystemDirectoryHandle, inboxHandle: FileSystemDirectoryHandle) => {
      // Never two imports at once (start-up and a click, or React's double effect in development).
      if (importing.current) return;
      importing.current = true;
      setBusy(true);
      setError(null);
      try {
        const dataFolder = new HandleFolder(dataHandle);
        const done = await importResults(new HandleFolder(inboxHandle), dataFolder);
        setBests([]);
        setReport(done);
        const loadedHistory = await loadHistory(dataFolder);
        setHistory(loadedHistory);
        setBests(await findBests(dataFolder, loadedHistory.entries, done));
      } catch (e) {
        setError(`Einlesen fehlgeschlagen: ${errorText(e)}`);
      } finally {
        importing.current = false;
        setBusy(false);
      }
    },
    [],
  );

  // On start: restore folders; if both are still allowed, read the inbox right away (Konzept-v3 3.5).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [d, i] = await Promise.all([loadHandle("data"), loadHandle("inbox")]);
        const dSlot = { handle: d, granted: d ? await hasPermission(d) : false };
        const iSlot = { handle: i, granted: i ? await hasPermission(i) : false };
        if (cancelled) return;
        setData(dSlot);
        setInbox(iSlot);
        const state = dSlot.granted && d ? await refreshData(d) : null;
        if (!cancelled && state === "ready" && iSlot.granted && d && i) await runImport(d, i);
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshData, runImport]);

  async function choose(role: FolderRole) {
    setError(null);
    setNotice(null);
    try {
      const handle = await pickFolder(role);
      if (!handle) return;
      const other = role === "data" ? inbox.handle : data.handle;
      if (other && (await handle.isSameEntry(other))) {
        setError("Datenordner und Eingangsordner müssen verschiedene Ordner sein.");
        return;
      }
      if (other && ((await handle.resolve(other)) !== null || (await other.resolve(handle)) !== null)) {
        setError("Der eine Ordner liegt im anderen. Bitte zwei getrennte Ordner wählen.");
        return;
      }
      await saveHandle(role, handle);
      const slot = { handle, granted: await hasPermission(handle) };
      if (role === "data") {
        if (!data.handle || !(await handle.isSameEntry(data.handle))) setFolderNo((n) => n + 1);
        setData(slot);
        if (slot.granted) await refreshData(handle);
      } else {
        setInbox(slot);
        setReport(null);
      }
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function allowAccess() {
    setError(null);
    try {
      const d = data.handle && !data.granted ? await requestPermission(data.handle) : data.granted;
      const i = inbox.handle && !inbox.granted ? await requestPermission(inbox.handle) : inbox.granted;
      setData((s) => ({ ...s, granted: d }));
      setInbox((s) => ({ ...s, granted: i }));
      const state = d && data.handle ? await refreshData(data.handle) : null;
      if (state === "ready" && i && data.handle && inbox.handle) await runImport(data.handle, inbox.handle);
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function forget(role: FolderRole) {
    await forgetHandle(role);
    if (role === "data") {
      setFolderNo((n) => n + 1);
      setData(EMPTY);
      setDataState(null);
      setHistory(null);
    } else {
      setInbox(EMPTY);
      setReport(null);
    }
  }

  async function storeLocations(file: LocationsFile) {
    if (!data.handle) return;
    setError(null);
    try {
      await saveLocations(new HandleFolder(data.handle), file);
      setLocations({ state: "ok", data: file });
      setNotice("Orte gespeichert.");
    } catch (e) {
      setError(`Orte speichern fehlgeschlagen: ${errorText(e)}`);
    }
  }

  async function storeSettings(file: SettingsFile) {
    if (!data.handle) return;
    setError(null);
    try {
      await saveSettings(new HandleFolder(data.handle), file);
      setSettings({ state: "ok", data: file });
      setNotice("Einstellungen gespeichert.");
    } catch (e) {
      setError(`Einstellungen speichern fehlgeschlagen: ${errorText(e)}`);
    }
  }

  async function storePreference(id: string, pref: ExercisePref) {
    if (!data.handle) return;
    setError(null);
    const next = withPreference(prefs, id, pref);
    try {
      await savePreferences(new HandleFolder(data.handle), next);
      setPrefs(next);
    } catch (e) {
      setError(`Vorliebe speichern fehlgeschlagen: ${errorText(e)}`);
    }
  }

  async function setUpDataFolder() {
    if (!data.handle) return;
    setError(null);
    try {
      await initDataFolder(new HandleFolder(data.handle));
      await refreshData(data.handle);
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function addPackage() {
    if (!data.handle) return;
    setError(null);
    setNotice(null);
    try {
      const [fileHandle] = await window.showOpenFilePicker!({
        id: "fitcore-package",
        types: [{ description: "FITCORE-Paket", accept: { "application/json": [".json"] } }],
      });
      if (!fileHandle) return;
      const file = await fileHandle.getFile();
      if (file.size > MAX_PACKAGE_FILE_BYTES) {
        setError(`Paketdatei zu groß (${Math.ceil(file.size / 1024)} KB).`);
        return;
      }
      const check = checkPackageText(await file.text());
      if (!check.ok) {
        setError(`${file.name}: ${check.reason}`);
        return;
      }
      const folder = new HandleFolder(data.handle);
      const outcome = await savePackage(folder, check.pkg);
      setPackageCount(await countPackages(folder));
      setNotice(
        outcome === "saved"
          ? `Paket „${check.pkg.loc}“ mit ${check.pkg.w.length} Workouts übernommen.`
          : "Dieses Paket ist schon vorhanden.",
      );
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError(errorText(e));
    }
  }

  const activeSettings = useMemo(() => (settings?.state === "ok" ? settings.data : defaultSettings()), [settings]);
  const dataFolder = useMemo(() => (data.handle && data.granted ? new HandleFolder(data.handle) : null), [data.handle, data.granted]);
  useEffect(() => applyDesign(activeSettings.design), [activeSettings.design]);

  // Until all files are read, the views show "Lade …" or the read error instead of an empty state.
  const starting = !loaded && !ready;
  const reading = ready && !(history && locations && settings);
  const gate =
    readError && data.granted ? (
      <LoadError
        title="Der Datenordner ließ sich nicht vollständig lesen."
        reason={readError}
        help="Ist die Datei gesperrt oder noch nicht aus OneDrive geladen? Danach noch einmal versuchen."
        action="Noch einmal versuchen"
        onAction={() => data.handle && refreshData(data.handle).catch(() => undefined)}
      />
    ) : starting || reading ? (
      <Loading what="Datenordner" />
    ) : null;
  const catalogError = catalog && !catalog.ok ? catalog.error : null;
  const importSlow = useSlow(busy);

  const needsPermission = (data.handle && !data.granted) || (inbox.handle && !inbox.granted);

  return (
    <div className="app">
      <header>
        <h1>FITCORE Studio</h1>
        <p className="muted">Rechner plant, Handy spielt ab.</p>
      </header>

      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="banner ok" role="status">
          {notice}
        </p>
      )}

      <nav className="tabs">
        <button aria-current={view === "training" ? "page" : undefined} onClick={() => setView("training")}>
          Training
        </button>
        <button aria-current={view === "package" ? "page" : undefined} onClick={() => setView("package")}>
          Paket
        </button>
        <button aria-current={view === "stats" ? "page" : undefined} onClick={() => setView("stats")}>
          Statistik
        </button>
        <button aria-current={view === "exercises" ? "page" : undefined} onClick={() => setView("exercises")}>
          Übungen
        </button>
        <button aria-current={view === "locations" ? "page" : undefined} onClick={() => setView("locations")}>
          Orte
        </button>
        <button aria-current={view === "settings" ? "page" : undefined} onClick={() => setView("settings")}>
          Einstellungen
        </button>
      </nav>

      {ready && prefsProblem && (
        <p className="banner error" role="alert">
          <code>vorlieben.json</code> ist ungültig ({prefsProblem}). Änderungen an Vorlieben würden sie überschreiben.
        </p>
      )}

      <KeptView active={view === "exercises"} visited={visited.has("exercises")}>
        <ExerciseBrowser
          catalog={catalog}
          ask={askMuscle}
          locations={locations?.state === "ok" ? locations.data.locations : []}
          prefs={prefs}
          onPref={ready && !prefsProblem ? storePreference : null}
        />
      </KeptView>

      {gate && view !== "exercises" && gate}

      <KeptView key={`package-${folderNo}`} active={view === "package" && !gate} visited={visited.has("package")}>
        <PackageView
          active={view === "package" && !gate}
          canWrite={ready}
          data={ready ? dataFolder : null}
          exercises={catalog?.ok ? catalog.catalog.exercises : null}
          catalogError={catalogError}
          locations={locations?.state === "ok" ? locations.data.locations : []}
          locationsProblem={locations?.state === "invalid" ? locations.reason : null}
          prefs={prefs}
          settings={activeSettings}
          history={history?.entries ?? NO_ENTRIES}
          onSaved={async () => dataFolder && setPackageCount(await countPackages(dataFolder))}
        />
      </KeptView>

      {view === "stats" && !gate && (
        <StatsView
          canRead={ready}
          data={ready ? dataFolder : null}
          history={history?.entries ?? NO_ENTRIES}
          exercises={catalog?.ok ? catalog.catalog.exercises : null}
          settings={activeSettings}
          onMuscle={(muscle) => {
            setAskMuscle({ muscle });
            setView("exercises");
          }}
        />
      )}

      <KeptView key={`settings-${folderNo}`} active={view === "settings" && !gate} visited={visited.has("settings")}>
        <SettingsView canWrite={ready} settings={settings} onSave={storeSettings} />
      </KeptView>

      <KeptView key={`locations-${folderNo}`} active={view === "locations" && !gate} visited={visited.has("locations")}>
        <LocationsView
          canWrite={ready}
          locations={locations}
          prefs={prefs}
          exercises={catalog?.ok ? catalog.catalog.exercises : null}
          onSave={storeLocations}
        />
      </KeptView>

      <div className="stack" hidden={view !== "training"}>


      <section className="card">
        <h2>Ordner</h2>
        <FolderRow
          label="Datenordner"
          hint="Historie und Pakete als JSON-Dateien. Am besten ein eigener, privater Ordner (später privates Git-Repo)."
          slot={data}
          onChoose={() => choose("data")}
          onForget={() => forget("data")}
        />
        <FolderRow
          label="Eingangsordner"
          hint="Der OneDrive-Ordner, in den das iPhone die Ergebnisdateien legt, z. B. OneDrive\FITCORE-Eingang."
          slot={inbox}
          onChoose={() => choose("inbox")}
          onForget={() => forget("inbox")}
        />
        {needsPermission && loaded && (
          <div className="row">
            <p>Edge fragt nach einem Neustart erneut nach dem Zugriff.</p>
            <button className="primary" onClick={allowAccess}>
              Zugriff erlauben
            </button>
          </div>
        )}
        {data.granted && dataState === "empty" && (
          <div className="row">
            <p>Der Datenordner ist leer.</p>
            <button className="primary" onClick={setUpDataFolder}>
              Als FITCORE-Datenordner einrichten
            </button>
          </div>
        )}
        {data.granted && dataState === "foreign" && (
          <div className="row">
            <p className="warn">
              Dieser Ordner enthält schon Dateien, aber keine <code>fitcore-daten.json</code>. Ist es der richtige
              Ordner?
            </p>
            <button onClick={setUpDataFolder}>Trotzdem einrichten</button>
          </div>
        )}
        {data.granted && dataState === "invalid-marker" && (
          <p className="warn">
            <code>fitcore-daten.json</code> ist beschädigt oder stammt von einer neueren Version.
          </p>
        )}
      </section>

      {ready && (
        <section className="card">
          <h2>Eingang</h2>
          <div className="row">
            <p>
              {inbox.granted
                ? "Ergebnisse werden beim Start automatisch eingelesen."
                : "Erst den Eingangsordner wählen."}
            </p>
            <button className="primary" disabled={!canImport || busy} onClick={() => runImport(data.handle!, inbox.handle!)}>
              {busy ? "Lese ein …" : "Jetzt einlesen"}
            </button>
          </div>
          {importSlow && <SlowHint />}
          {report && <ImportSummary report={report} bests={bests} />}
        </section>
      )}

      {ready && (
        <section className="card">
          <h2>Pakete</h2>
          <div className="row">
            <p>
              {packageCount === 1 ? "1 Paket" : `${packageCount} Pakete`} im Datenordner. Ergebnisse werden über
              Paket und Workout zugeordnet.
            </p>
            <button onClick={addPackage}>Paketdatei hinzufügen</button>
          </div>
        </section>
      )}

      {ready && history && <HistoryTable history={history} />}
      </div>
    </div>
  );
}

function FolderRow(props: {
  label: string;
  hint: string;
  slot: FolderSlot;
  onChoose: () => void;
  onForget: () => void;
}) {
  const { slot } = props;
  return (
    <div className="folder">
      <div>
        <strong>{props.label}</strong>{" "}
        {slot.handle ? (
          <span className={slot.granted ? "tag ok" : "tag warn"}>
            {slot.handle.name}
            {slot.granted ? "" : " (Zugriff nötig)"}
          </span>
        ) : (
          <span className="tag">nicht gewählt</span>
        )}
        <p className="muted small">{props.hint}</p>
      </div>
      <div className="actions">
        <button onClick={props.onChoose}>{slot.handle ? "Ändern" : "Wählen"}</button>
        {slot.handle && (
          <button className="link" onClick={props.onForget}>
            Vergessen
          </button>
        )}
      </div>
    </div>
  );
}

/** Personal bests in the results just read. They are an extra: if a package cannot be read, there are none. */
async function findBests(data: HandleFolder, entries: readonly HistoryEntry[], report: ImportReport): Promise<PersonalBest[]> {
  const ids = new Set(report.outcomes.flatMap((o) => (o.status === "imported" ? [o.entry.result.id] : [])));
  if (ids.size === 0) return [];
  try {
    const packageIds = entries.map((e) => e.result.packageId);
    const [packages, details] = await Promise.all([loadPackages(data, packageIds), loadDetails(data, packageIds)]);
    return newBests(performedExercises({ entries, packages, details, catalog: new Map() }), ids);
  } catch {
    return [];
  }
}

const performanceText = (p: { kg?: number; reps: number }) => (p.kg !== undefined ? `${p.kg.toLocaleString("de-DE")} kg × ${p.reps}` : `${p.reps} Wdh.`);

function ImportSummary({ report, bests }: { report: ImportReport; bests: readonly PersonalBest[] }) {
  const total = report.outcomes.length;
  if (total === 0) return <p className="muted">Keine neuen Ergebnisdateien im Eingang.</p>;
  return (
    <div className="report">
      <p>
        {report.imported} übernommen
        {report.duplicates > 0 && `, ${report.duplicates} schon vorhanden`}
        {report.rejected > 0 && `, ${report.rejected} fehlerhaft`}
        {report.failed > 0 && `, ${report.failed} nicht lesbar`}.
      </p>
      {bests.length > 0 && (
        <div className="bests">
          <strong>{bests.length === 1 ? "Neue Bestleistung" : `${bests.length} neue Bestleistungen`}</strong>
          <ul>
            {bests.map((b, i) => (
              <li key={i}>
                {b.name}: {performanceText(b)} <span className="muted">(bisher {performanceText(b.before)})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul>
        {report.outcomes.map((o) => (
          <li key={o.file} className={o.status === "imported" ? "" : o.status === "duplicate" ? "muted" : "warn"}>
            <code>{o.file}</code>{" "}
            {o.status === "imported" && `→ ${o.entry.workout?.name ?? "Workout unbekannt"}`}
            {o.status === "duplicate" && `→ schon importiert, nach „${DONE_DIR}“ verschoben`}
            {o.status === "rejected" && `→ ${o.reason}, nach „${REJECTED_DIR}“ verschoben`}
            {o.status === "failed" && `→ ${o.reason}`}
          </li>
        ))}
      </ul>
    </div>
  );
}

function HistoryTable({ history }: { history: HistoryLoad }) {
  return (
    <section className="card">
      <h2>Historie</h2>
      {history.entries.length === 0 ? (
        history.problems.length === 0 && (
        <p className="muted">Noch keine Trainings. Auf dem iPhone nach dem Training „Ergebnis teilen“ und im Eingangsordner sichern, dann hier „Jetzt einlesen“.</p>
        )
      ) : (
        <table>
          <thead>
            <tr>
              <th>Datum</th>
              <th>Workout</th>
              <th>Ort</th>
              <th>Dauer</th>
              <th>Ergebnis</th>
              <th>RPE</th>
              <th>Getauscht</th>
              <th>Notiz</th>
            </tr>
          </thead>
          <tbody>
            {history.entries.map((e) => (
              <HistoryRow key={e.result.id} entry={e} />
            ))}
          </tbody>
        </table>
      )}
      {history.problems.length > 0 && (
        <details className="warn">
          <summary>
            {history.problems.length === 1 ? "1 Datei" : `${history.problems.length} Dateien`} in der Historie nicht lesbar. {history.entries.length > 0 && "Die übrigen Trainings sind da. "}Es wurde
            nichts gelöscht.
          </summary>
          <ul>
            {history.problems.map((p) => (
              <li key={p.file}>
                <code>{p.file}</code>: {p.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const r = entry.result;
  const minutes = trainingMinutes(r);
  const note = [r.complaint ? `Beschwerde: ${r.complaint.area}` : null, r.note].filter(Boolean).join(" · ");
  return (
    <tr>
      <td className="nowrap">{formatDateTime(r.finished)}</td>
      <td>
        {entry.workout ? (
          <>
            {entry.workout.name} <span className="muted small">{kindLabel(entry.workout.kind)}</span>
          </>
        ) : (
          <span className="muted" title={`Paket ${r.packageId}`}>
            {r.workoutId} (Paket unbekannt)
          </span>
        )}
      </td>
      <td>{entry.workout?.loc ?? "–"}</td>
      <td className="nowrap">{minutes > 0 ? `${minutes} Min.` : "–"}</td>
      <td>{formatScore(r.score)}</td>
      <td>{r.rpe ?? "–"}</td>
      <td>{swapCount(entry) || "–"}</td>
      <td className="note">{note || "–"}</td>
    </tr>
  );
}
