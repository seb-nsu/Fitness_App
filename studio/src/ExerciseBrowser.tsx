import { useEffect, useMemo, useState } from "react";
import {
  difficulties,
  difficultyLabels,
  equipmentLabels,
  levelLabels,
  measureLabels,
  muscleLabels,
  patternLabels,
  patterns,
  spaceLabels,
  type EquipmentKey,
  type Exercise,
  type ExerciseCatalog,
} from "@fitcore/shared/exercise";
import { EMPTY_FILTER, filterExercises, loadCatalog, sortByGermanName, type CatalogLoad, type ExerciseFilter } from "./exercises.ts";

// Read-only view of the exercise catalogue. Corrections go into data/uebungen/korrekturen.json
// (then `pnpm build:uebungen`), see data/uebungen/README.md.

export function ExerciseBrowser() {
  const [load, setLoad] = useState<CatalogLoad | null>(null);
  const [filter, setFilter] = useState<ExerciseFilter>(EMPTY_FILTER);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    loadCatalog().then(setLoad, (e: unknown) => setLoad({ ok: false, error: String(e) }));
  }, []);

  if (!load) return <section className="card muted">Lade Übungen …</section>;
  if (!load.ok)
    return (
      <p className="banner error" role="alert">
        {load.error}
      </p>
    );
  return <Browser catalog={load.catalog} filter={filter} setFilter={setFilter} selected={selected} setSelected={setSelected} />;
}

function Browser(props: {
  catalog: ExerciseCatalog;
  filter: ExerciseFilter;
  setFilter: (f: ExerciseFilter) => void;
  selected: string | null;
  setSelected: (id: string | null) => void;
}) {
  const { catalog, filter, setFilter, selected, setSelected } = props;
  const all = useMemo(() => sortByGermanName(catalog.exercises), [catalog]);
  const byId = useMemo(() => new Map(all.map((e) => [e.id, e])), [all]);
  const shown = useMemo(() => filterExercises(all, filter), [all, filter]);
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
          <label>
            <input type="checkbox" checked={filter.noFloor} onChange={(e) => set({ noFloor: e.target.checked })} /> ohne Boden
          </label>
          <label>
            <input type="checkbox" checked={filter.noJumping} onChange={(e) => set({ noJumping: e.target.checked })} /> ohne Springen
          </label>
          <label>
            <input type="checkbox" checked={filter.onlyUnreviewed} onChange={(e) => set({ onlyUnreviewed: e.target.checked })} /> nur ungeprüfte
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
                    {e.nameDe}
                    {e.id.startsWith("own-") && <span className="tag">eigen</span>}
                  </td>
                  <td>{e.patterns.map((p) => patternLabels[p]).join(", ")}</td>
                  <td>{equipmentText(e)}</td>
                  <td className="nowrap">{difficultyLabels[e.difficulty]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card detail">
          {current ? <Detail e={current} byId={byId} onSelect={setSelected} /> : <p className="muted">Übung links anklicken.</p>}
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

function Detail({ e, byId, onSelect }: { e: Exercise; byId: Map<string, Exercise>; onSelect: (id: string) => void }) {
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
      {e.cueDe && <p className="cue">{e.cueDe}</p>}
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
