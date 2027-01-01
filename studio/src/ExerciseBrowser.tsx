import { useEffect, useMemo, useState } from "react";
import {
  difficulties,
  difficultyLabels,
  equipmentLabels,
  levelLabels,
  measureLabels,
  muscleLabels,
  muscles,
  patternLabels,
  patterns,
  spaceLabels,
  type EquipmentKey,
  type Exercise,
  type ExerciseCatalog,
  type Muscle,
} from "@fitcore/shared/exercise";
import {
  checkExercise,
  exercisePreferences,
  preferenceLabels,
  type ExercisePref,
  type ExercisePreference,
  type Location,
  type PreferencesFile,
  type Unavailable,
} from "@fitcore/shared/profile";
import { DrawingView } from "./DrawingView.tsx";
import { drawingOf } from "./drawings.ts";
import { CatalogError, Loading } from "./States.tsx";
import { EMPTY_FILTER, filterExercises, sortByGermanName, type CatalogLoad, type ExerciseFilter } from "./exercises.ts";

// Read-only view of the exercise catalogue. Corrections go into data/uebungen/korrekturen.json
// (then `pnpm build:uebungen`), see data/uebungen/README.md.

interface ProfileProps {
  locations: readonly Location[];
  prefs: PreferencesFile;
  /** null when no data folder is ready: preferences can then not be changed. */
  onPref: ((id: string, pref: ExercisePref) => Promise<void>) | null;
}

/** `ask`: show the exercises for a muscle, for example after a click on the muscle map. A new object asks again. */
export function ExerciseBrowser(props: { catalog: CatalogLoad | null; ask: { muscle: Muscle } | null } & ProfileProps) {
  const [filter, setFilter] = useState<ExerciseFilter>(EMPTY_FILTER);
  const [selected, setSelected] = useState<string | null>(null);
  const load = props.catalog;
  useEffect(() => {
    if (props.ask) setFilter({ ...EMPTY_FILTER, muscle: props.ask.muscle });
  }, [props.ask]);

  if (!load) return <Loading what="Übungen" hint="Läuft das Studio noch? Sonst neu starten und die Seite neu laden." />;
  if (!load.ok) return <CatalogError reason={load.error} />;
  return <Browser {...props} catalog={load.catalog} filter={filter} setFilter={setFilter} selected={selected} setSelected={setSelected} />;
}

function Browser(props: ProfileProps & {
  catalog: ExerciseCatalog;
  filter: ExerciseFilter;
  setFilter: (f: ExerciseFilter) => void;
  selected: string | null;
  setSelected: (id: string | null) => void;
}) {
  const { catalog, filter, setFilter, selected, setSelected, locations, prefs, onPref } = props;
  const all = useMemo(() => sortByGermanName(catalog.exercises), [catalog]);
  const byId = useMemo(() => new Map(all.map((e) => [e.id, e])), [all]);
  const shown = useMemo(() => filterExercises(all, filter, { locations, prefs: prefs.exercises }), [all, filter, locations, prefs]);
  const usedEquipment = useMemo(
    () => (Object.keys(equipmentLabels) as EquipmentKey[]).filter((k) => all.some((e) => e.equipment.includes(k))),
    [all],
  );
  const current = selected ? byId.get(selected) : undefined;
  const set = (patch: Partial<ExerciseFilter>) => setFilter({ ...filter, ...patch });
  const reviewed = all.filter((e) => e.reviewed).length;

  return (
    <>
      <section className="card">
        <h2>Übungen</h2>
        <p className="muted">
          {all.length} Übungen, {reviewed} davon geprüft. Zusatzfelder (Belastung, Sprung, Lärm, Platz, Boden) sind
          per Regel vorbefüllt und noch zu prüfen.
        </p>
        <div className="filters">
          <input
            type="search"
            placeholder="Suchen (deutsch oder englisch)"
            value={filter.query}
            onChange={(e) => set({ query: e.target.value })}
            aria-label="Suchen"
          />
          <select value={filter.pattern} onChange={(e) => set({ pattern: e.target.value as ExerciseFilter["pattern"] })} aria-label="Muster">
            <option value="">Alle Muster</option>
            {patterns.map((p) => (
              <option key={p} value={p}>
                {patternLabels[p]}
              </option>
            ))}
          </select>
          <select value={filter.muscle} onChange={(e) => set({ muscle: e.target.value as ExerciseFilter["muscle"] })} aria-label="Muskel">
            <option value="">Alle Muskeln</option>
            {[...muscles]
              .sort((a, b) => muscleLabels[a].localeCompare(muscleLabels[b], "de"))
              .map((m) => (
                <option key={m} value={m}>
                  {muscleLabels[m]}
                </option>
              ))}
          </select>
          <select value={filter.equipment} onChange={(e) => set({ equipment: e.target.value as ExerciseFilter["equipment"] })} aria-label="Equipment">
            <option value="">Alles Equipment</option>
            {usedEquipment.map((k) => (
              <option key={k} value={k}>
                {equipmentLabels[k]}
              </option>
            ))}
          </select>
          <select value={filter.difficulty} onChange={(e) => set({ difficulty: e.target.value as ExerciseFilter["difficulty"] })} aria-label="Stufe">
            <option value="">Alle Stufen</option>
            {difficulties.map((d) => (
              <option key={d} value={d}>
                {difficultyLabels[d]}
              </option>
            ))}
          </select>
          {locations.length > 0 && (
            <select value={filter.location} onChange={(e) => set({ location: e.target.value })} aria-label="Ort">
              <option value="">Alle Orte</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  möglich: {l.name}
                </option>
              ))}
            </select>
          )}
          <select value={filter.preference} onChange={(e) => set({ preference: e.target.value as ExerciseFilter["preference"] })} aria-label="Vorliebe">
            <option value="">Alle Vorlieben</option>
            {exercisePreferences.map((p) => (
              <option key={p} value={p}>
                {preferenceLabels[p]}
              </option>
            ))}
            <option value="mastered">beherrscht</option>
          </select>
          <label>
            <input type="checkbox" checked={filter.noFloor} onChange={(e) => set({ noFloor: e.target.checked })} /> ohne Boden
          </label>
          <label>
            <input type="checkbox" checked={filter.noJumping} onChange={(e) => set({ noJumping: e.target.checked })} /> ohne Springen
          </label>
          <label>
            <input type="checkbox" checked={filter.onlyUnreviewed} onChange={(e) => set({ onlyUnreviewed: e.target.checked })} /> nur ungeprüfte
          </label>
          <label>
            <input type="checkbox" checked={filter.onlyDrawn} onChange={(e) => set({ onlyDrawn: e.target.checked })} /> mit Zeichnung
          </label>
          <button className="link" onClick={() => setFilter(EMPTY_FILTER)}>
            Zurücksetzen
          </button>
        </div>
        <p className="muted small">{shown.length} Treffer</p>
      </section>

      <div className="split">
        <section className="card list">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Muster</th>
                <th>Equipment</th>
                <th>Stufe</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className={e.id === selected ? "selected" : undefined} onClick={() => setSelected(e.id)}>
                  <td>
                    {/* The whole row reacts to the mouse, the button makes it work with the keyboard. */}
                    <button className="row-name" aria-pressed={e.id === selected} onClick={() => setSelected(e.id)}>
                      {e.nameDe}
                    </button>
                    {prefs.exercises[e.id]?.preference === "favorite" && " ⭐"}
                    {e.id.startsWith("own-") && <span className="tag">eigen</span>}
                  </td>
                  <td>{e.patterns.map((p) => patternLabels[p]).join(", ")}</td>
                  <td>{equipmentText(e)}</td>
                  <td className="nowrap">{difficultyLabels[e.difficulty]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && (
            <div className="no-hits">
              <p>
                <strong>Keine Übung gefunden{filter.query.trim() && ` für „${filter.query.trim()}“`}.</strong>
              </p>
              <p className="muted small">Anders schreiben, englisch suchen oder Filter weglassen.</p>
              <button onClick={() => setFilter(EMPTY_FILTER)}>Alle Übungen zeigen</button>
            </div>
          )}
        </section>
        <section className="card detail">
          {current ? (
            <Detail e={current} byId={byId} onSelect={setSelected} locations={locations} pref={prefs.exercises[current.id] ?? {}} onPref={onPref} />
          ) : (
            <p className="muted">Übung links anklicken.</p>
          )}
        </section>
      </div>

      <section className="card">
        <p className="muted small">
          {catalog.sources.map((s) => (
            <span key={s.dataset} className="credit">
              {s.attribution ?? `${s.name}, ${s.license}`} Quelle: {s.url}
            </span>
          ))}
        </p>
      </section>
    </>
  );
}

function equipmentText(e: Exercise): string {
  const names = e.equipment.map((k) => equipmentLabels[k]).join(", ");
  return e.implements === 2 ? `${names} (Paar)` : names;
}

function reasonText(r: Unavailable): string {
  switch (r.kind) {
    case "equipment":
      return `fehlt: ${r.missing.map((k) => equipmentLabels[k]).join(", ")}`;
    case "pair":
      return `braucht zwei ${equipmentLabels[r.key]}`;
    case "option":
      return { quiet: "zu laut", noJumping: "Springen", noFloor: "Boden", smallSpace: "zu wenig Platz" }[r.option];
    case "excluded":
      return "ausgeschlossen";
  }
}

function Detail(props: {
  e: Exercise;
  byId: Map<string, Exercise>;
  onSelect: (id: string) => void;
  locations: readonly Location[];
  pref: ExercisePref;
  onPref: ProfileProps["onPref"];
}) {
  const { e, byId, onSelect, locations, pref, onPref } = props;
  const drawing = drawingOf(e.id);
  const links = (ids: string[]) =>
    ids.length === 0 ? (
      <span className="muted">–</span>
    ) : (
      ids.map((id) => (
        <button key={id} className="chip" onClick={() => onSelect(id)}>
          {byId.get(id)?.nameDe ?? id}
        </button>
      ))
    );
  return (
    <div>
      <h3>{e.nameDe}</h3>
      <p className="muted">
        {e.nameEn}
        {e.aliases.length > 0 && ` · ${e.aliases.slice(0, 4).join(" · ")}`}
      </p>
      {drawing && <DrawingView key={e.id} drawing={drawing} name={e.nameDe} />}
      {e.cueDe && <p className="cue">{e.cueDe}</p>}

      <div className="pref">
        <select
          aria-label="Vorliebe"
          value={pref.preference ?? "normal"}
          disabled={!onPref}
          onChange={(ev) => onPref?.(e.id, { ...pref, preference: ev.target.value as ExercisePreference })}
        >
          {exercisePreferences.map((p) => (
            <option key={p} value={p}>
              {preferenceLabels[p]}
            </option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={pref.mastered === true} disabled={!onPref} onChange={(ev) => onPref?.(e.id, { ...pref, mastered: ev.target.checked })} /> beherrscht
        </label>
        {!onPref && <span className="muted small">Zum Ändern Datenordner einrichten.</span>}
      </div>
      {locations.length > 0 && (
        <p className="small">
          {locations.map((l) => {
            const a = checkExercise(e, l, pref);
            return (
              <span key={l.id} className={a.ok ? "loc ok" : "loc no"}>
                {a.ok ? "✓" : "✗"} {l.name}
                {!a.ok && <span className="muted"> ({a.reasons.map(reasonText).join(", ")})</span>}
              </span>
            );
          })}
        </p>
      )}
      {e.descriptionDe && <p>{e.descriptionDe}</p>}

      <dl>
        <dt>Muster</dt>
        <dd>{e.patterns.map((p) => patternLabels[p]).join(", ")}</dd>
        <dt>Equipment</dt>
        <dd>{equipmentText(e)}</dd>
        <dt>Stufe</dt>
        <dd>
          {difficultyLabels[e.difficulty]}
          {e.unilateral && " · einseitig"}
        </dd>
        <dt>Muskeln</dt>
        <dd>
          {e.primaryMuscles.map((m) => muscleLabels[m]).join(", ") || "–"}
          {e.secondaryMuscles.length > 0 && <span className="muted"> · {e.secondaryMuscles.map((m) => muscleLabels[m]).join(", ")}</span>}
        </dd>
        <dt>Belastung</dt>
        <dd>{levelLabels[e.load]}</dd>
        <dt>Springen</dt>
        <dd>{e.impact ? "ja" : "nein"}</dd>
        <dt>Lärm</dt>
        <dd>{levelLabels[e.noise]}</dd>
        <dt>Platz</dt>
        <dd>{spaceLabels[e.space]}</dd>
        <dt>Boden</dt>
        <dd>{e.floor ? "ja" : "nein"}</dd>
        <dt>Messart</dt>
        <dd>
          {e.measure.map((m) => measureLabels[m]).join(", ")}
          {e.secondsPerRep !== undefined && <span className="muted"> · ca. {e.secondsPerRep.toLocaleString("de-DE")} s je Wdh</span>}
        </dd>
        <dt>Leichter</dt>
        <dd>{links(e.easier)}</dd>
        <dt>Schwerer</dt>
        <dd>{links(e.harder)}</dd>
        <dt>Alternativen</dt>
        <dd>{links(e.alternatives)}</dd>
        <dt>Geprüft</dt>
        <dd>{e.reviewed ? "ja" : <span className="warn">nein</span>}</dd>
        <dt>ID</dt>
        <dd>
          <code>{e.id}</code>
        </dd>
      </dl>

      {e.instructionsEn && (
        <details>
          <summary>Anleitung (englisch, Free Exercise DB)</summary>
          <ol>
            {e.instructionsEn.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </details>
      )}
      <p className="muted small">
        Quelle: {e.source.map((s) => `${s.dataset} (${s.license})`).join(", ")}
      </p>
    </div>
  );
}
