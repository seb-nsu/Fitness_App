import { useEffect, useMemo, useState } from "react";
import { equipmentLabels, patternLabels, patterns, type EquipmentKey, type Exercise } from "@fitcore/shared/exercise";
import {
  WEIGHTED_EQUIPMENT,
  checkExercise,
  defaultLocations,
  formatWeights,
  locationsFileSchema,
  parseWeights,
  type EquipmentPreference,
  type Location,
  type LocationEquipment,
  type LocationOptions,
  type LocationsFile,
  type PreferencesFile,
} from "@fitcore/shared/profile";
import type { FileLoad } from "./profile.ts";
import { useErrorsAfterLeaving } from "./errors.ts";
import { Loading } from "./States.tsx";

// Edit orte.json: equipment, weights, pairs, preferences and options per location.
// Changes stay in a draft until "Speichern".

const EQUIPMENT: EquipmentKey[] = (Object.keys(equipmentLabels) as EquipmentKey[]).filter((k) => k !== "bodyweight");
const PAIRED: readonly EquipmentKey[] = ["dumbbell", "kettlebell"];

const OPTION_LABELS: Record<keyof LocationOptions, string> = {
  quiet: "leise (keine lauten Übungen)",
  noJumping: "kein Springen",
  noFloor: "keine Bodenübungen",
  smallSpace: "wenig Platz",
};

const EQUIPMENT_PREF_LABELS: Record<EquipmentPreference, string> = { favorite: "⭐ Favorit", normal: "Normal", dislike: "Ungern" };

export function LocationsView(props: {
  canWrite: boolean;
  locations: FileLoad<LocationsFile> | null;
  prefs: PreferencesFile;
  exercises: readonly Exercise[] | null;
  onSave: (file: LocationsFile) => Promise<void>;
}) {
  const { canWrite, locations, onSave } = props;
  if (!canWrite) return <section className="card">Erst im Reiter „Training“ den Datenordner wählen und einrichten. Die Orte werden dort gespeichert.</section>;
  if (!locations) return <Loading what="Orte" />;
  if (locations.state === "invalid")
    return (
      <p className="banner error" role="alert">
        <code>orte.json</code> im Datenordner ist ungültig ({locations.reason}). Bitte die Datei prüfen oder umbenennen.
      </p>
    );
  if (locations.state === "missing")
    return (
      <section className="card">
        <h2>Orte</h2>
        <div className="row">
          <p>Noch keine Orte angelegt. Die Vorlage enthält Zuhause, Arbeit, Studio und Outdoor mit dem Equipment aus dem Konzept.</p>
          <button className="primary" onClick={() => onSave(defaultLocations())}>
            Orte aus Vorlage anlegen
          </button>
        </div>
      </section>
    );
  return <Editor {...props} saved={locations.data} />;
}

function slug(name: string, taken: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 30) || "ort";
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

function Editor(props: {
  saved: LocationsFile;
  prefs: PreferencesFile;
  exercises: readonly Exercise[] | null;
  onSave: (file: LocationsFile) => Promise<void>;
}) {
  const { saved, prefs, exercises, onSave } = props;
  const [draft, setDraft] = useState<LocationsFile>(saved);
  const [current, setCurrent] = useState(saved.locations[0]!.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(saved), [saved]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const valid = locationsFileSchema.safeParse(draft);
  const { errors: shownErrors, reveal } = useErrorsAfterLeaving(
    draft.locations.some((l) => !l.name.trim()) ? ["Jeder Ort braucht einen Namen."] : valid.success ? [] : [`Bitte prüfen: ${valid.error.issues[0]?.message}`],
  );
  const loc = draft.locations.find((l) => l.id === current) ?? draft.locations[0]!;

  const update = (next: Location) => setDraft({ ...draft, locations: draft.locations.map((l) => (l.id === loc.id ? next : l)) });
  const setItem = (key: EquipmentKey, item: LocationEquipment | null) => {
    const rest = loc.equipment.filter((e) => e.key !== key);
    const list = item ? [...rest, item] : rest;
    list.sort((a, b) => EQUIPMENT.indexOf(a.key) - EQUIPMENT.indexOf(b.key));
    update({ ...loc, equipment: list });
  };

  function addLocation() {
    const id = slug("Neuer Ort", new Set(draft.locations.map((l) => l.id)));
    setDraft({ ...draft, locations: [...draft.locations, { id, name: "Neuer Ort", equipment: [], options: {} }] });
    setCurrent(id);
  }

  function removeLocation() {
    const rest = draft.locations.filter((l) => l.id !== loc.id);
    setDraft({ ...draft, locations: rest });
    setCurrent(rest[0]?.id ?? "");
    setConfirmDelete(false);
  }

  async function save() {
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className="card">
        <h2>Orte</h2>
        <div className="row">
          <nav className="tabs">
            {draft.locations.map((l) => (
              <button key={l.id} aria-current={l.id === loc.id ? "page" : undefined} onClick={() => (setCurrent(l.id), setConfirmDelete(false))}>
                {l.name}
              </button>
            ))}
            <button className="link" disabled={draft.locations.length >= 12} onClick={addLocation}>
              + Ort
            </button>
          </nav>
          <div className="actions">
            <button disabled={!dirty || saving} onClick={() => setDraft(saved)}>
              Verwerfen
            </button>
            <button className="primary" disabled={!dirty || !valid.success || saving} onClick={save}>
              {saving ? "Speichere …" : dirty ? "Speichern" : "Gespeichert"}
            </button>
          </div>
        </div>
        {shownErrors.map((e) => (
          <p key={e} className="warn" role="alert">
            {e}
          </p>
        ))}
      </section>

      {draft.locations.length > 0 && (
        <div className="split">
          <section className="card">
            <div className="field">
              <label htmlFor="loc-name">Name</label>
              <input id="loc-name" type="text" value={loc.name} maxLength={40} onChange={(e) => update({ ...loc, name: e.target.value })} onBlur={reveal} aria-invalid={shownErrors.length > 0 && !loc.name.trim()} />
            </div>
            {loc.note && <p className="muted">{loc.note}</p>}

            <h3>Bedingungen</h3>
            <div className="options">
              {(Object.keys(OPTION_LABELS) as (keyof LocationOptions)[]).map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={loc.options[k] === true}
                    onChange={(e) => update({ ...loc, options: { ...loc.options, [k]: e.target.checked || undefined } })}
                  />{" "}
                  {OPTION_LABELS[k]}
                </label>
              ))}
            </div>

            <h3>Equipment</h3>
            <p className="muted small">Körpergewicht ist immer dabei. Gewichte mit Leerzeichen trennen, z. B. „4 6 8 12,5“.</p>
            <table className="equipment">
              <tbody>
                {EQUIPMENT.map((key) => (
                  <EquipmentRow key={`${loc.id}-${key}`} equipmentKey={key} item={loc.equipment.find((e) => e.key === key)} onChange={(item) => setItem(key, item)} />
                ))}
              </tbody>
            </table>

            <div className="row">
              {confirmDelete ? (
                <>
                  <p className="warn">„{loc.name}“ entfernen? Wird erst mit „Speichern“ wirksam.</p>
                  <span className="actions">
                    <button onClick={() => setConfirmDelete(false)}>Abbrechen</button>
                    <button onClick={removeLocation}>Entfernen</button>
                  </span>
                </>
              ) : (
                <button className="link" disabled={draft.locations.length <= 1} onClick={() => setConfirmDelete(true)}>
                  Ort entfernen
                </button>
              )}
            </div>
          </section>
          <section className="card detail">
            <Summary loc={loc} prefs={prefs} exercises={exercises} />
          </section>
        </div>
      )}
    </>
  );
}

function EquipmentRow(props: { equipmentKey: EquipmentKey; item: LocationEquipment | undefined; onChange: (item: LocationEquipment | null) => void }) {
  const { equipmentKey: key, item, onChange } = props;
  const weighted = WEIGHTED_EQUIPMENT.includes(key);
  const paired = PAIRED.includes(key);
  return (
    <tr className={item ? undefined : "off"}>
      <td>
        <label>
          <input
            type="checkbox"
            checked={!!item}
            onChange={(e) => onChange(e.target.checked ? { key, ...(weighted ? { weightsKg: [] } : {}), ...(key === "dumbbell" ? { pairs: true } : {}) } : null)}
          />{" "}
          {equipmentLabels[key]}
        </label>
      </td>
      <td>
        {item && weighted && <WeightsInput value={item.weightsKg} onCommit={(weightsKg) => onChange({ ...item, weightsKg })} />}
      </td>
      <td className="nowrap">
        {item && paired && (
          <label className="muted">
            <input type="checkbox" checked={item.pairs === true} onChange={(e) => onChange({ ...item, pairs: e.target.checked })} /> als Paar
          </label>
        )}
      </td>
      <td>
        {item && (
          <select
            aria-label={`Vorliebe ${equipmentLabels[key]}`}
            value={item.preference ?? "normal"}
            onChange={(e) => {
              const p = e.target.value as EquipmentPreference;
              const { preference: _old, ...rest } = item;
              void _old;
              onChange(p === "normal" ? rest : { ...rest, preference: p });
            }}
          >
            {(Object.keys(EQUIPMENT_PREF_LABELS) as EquipmentPreference[]).map((p) => (
              <option key={p} value={p}>
                {EQUIPMENT_PREF_LABELS[p]}
              </option>
            ))}
          </select>
        )}
      </td>
    </tr>
  );
}

function WeightsInput({ value, onCommit }: { value: number[] | undefined; onCommit: (w: number[]) => void }) {
  const [text, setText] = useState(formatWeights(value));
  const [bad, setBad] = useState<string | null>(null);
  useEffect(() => setText(formatWeights(value)), [value]);
  const commit = () => {
    const r = parseWeights(text);
    if (!r.ok) return setBad(r.bad);
    setBad(null);
    setText(formatWeights(r.weights));
    if (JSON.stringify(r.weights) !== JSON.stringify(value ?? [])) onCommit(r.weights);
  };
  return (
    <span>
      <input
        type="text"
        className="weights"
        placeholder="kg, noch offen"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (bad !== null && parseWeights(e.target.value).ok) setBad(null);
        }}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        aria-invalid={bad !== null}
      />{" "}
      <span className="muted small">kg</span>
      {bad && <span className="warn small"> „{bad}“ ist kein Gewicht. Das Feld ist noch nicht übernommen.</span>}
    </span>
  );
}

function Summary({ loc, prefs, exercises }: { loc: Location; prefs: PreferencesFile; exercises: readonly Exercise[] | null }) {
  const stats = useMemo(() => {
    if (!exercises) return null;
    const ok: Exercise[] = [];
    let needPair = 0;
    let byOption = 0;
    for (const e of exercises) {
      const a = checkExercise(e, loc, prefs.exercises[e.id]);
      if (a.ok) ok.push(e);
      else if (a.reasons.every((r) => r.kind === "pair")) needPair++;
      else if (a.reasons.every((r) => r.kind === "option")) byOption++;
    }
    return { ok, needPair, byOption };
  }, [exercises, loc, prefs]);
  if (!stats) return <p className="muted">Die Zahl der möglichen Übungen erscheint, sobald der Übungskatalog geladen ist.</p>;
  const openWeights = loc.equipment.filter((e) => WEIGHTED_EQUIPMENT.includes(e.key) && (e.weightsKg ?? []).length === 0);
  return (
    <div>
      <h3>{stats.ok.length} Übungen möglich</h3>
      <dl>
        {patterns.map((p) => (
          <FragmentRow key={p} label={patternLabels[p]} count={stats.ok.filter((e) => e.patterns.includes(p)).length} />
        ))}
      </dl>
      {stats.byOption > 0 && <p className="muted small">{stats.byOption} weitere fallen nur wegen der Bedingungen weg.</p>}
      {stats.needPair > 0 && <p className="muted small">{stats.needPair} weitere bräuchten ein Paar (zwei gleiche Gewichte).</p>}
      {openWeights.length > 0 && (
        <p className="warn small">Gewichte noch offen: {openWeights.map((e) => equipmentLabels[e.key]).join(", ")}. Der Generator braucht sie für Lastvorschläge.</p>
      )}
    </div>
  );
}

function FragmentRow({ label, count }: { label: string; count: number }) {
  return (
    <>
      <dt>{label}</dt>
      <dd className={count === 0 ? "muted" : undefined}>{count}</dd>
    </>
  );
}
