import { useEffect, useState } from "react";
import { workoutKinds } from "@fitcore/shared";
import { kindLabels } from "@fitcore/shared/generator";
import {
  accentLabels,
  accents,
  defaultSettings,
  formatLabels,
  generatorFormats,
  scaleMix,
  settingsFileSchema,
  type Accent,
  type GeneratorSettings,
  type SettingsFile,
} from "@fitcore/shared/settings";
import type { FileLoad } from "./profile.ts";
import { numberError, useErrorsAfterLeaving } from "./errors.ts";
import { Loading } from "./States.tsx";

// Edit einstellungen.json. Starting values are the proposals from Konzept-v3; everything stays a draft until "Speichern".

type Safety = GeneratorSettings["safety"];

const SAFETY_FIELDS: { key: Exclude<keyof Safety, "advancedOnlyIfMastered">; label: string; max: number; min?: number }[] = [
  { key: "maxJumpExercises", label: "Übungen mit Sprüngen je Workout (höchstens)", max: 6 },
  { key: "maxLoadedHinges", label: "Hüftscharnier mit Gewicht je Workout (höchstens)", max: 6 },
  { key: "maxOverhead", label: "Überkopf-Übungen je Workout (höchstens)", max: 6 },
  { key: "heavyDayRecoveryDays", label: "Tage nach schwerem Beintag mit weniger Beinlast", max: 7 },
  { key: "maxHingeRepsAfterHeavy", label: "… und Hüftscharnier dann höchstens Wdh.", max: 30, min: 3 },
  { key: "complaintDays", label: "Tage, die eine gemeldete Beschwerde berücksichtigt wird", max: 28 },
];

function Num(props: { value: number; min: number; max: number; step?: number; onChange: (n: number) => void; label: string }) {
  const error = numberError(props.value, props.min, props.max);
  const { errors, reveal } = useErrorsAfterLeaving(error ? [error] : []);
  return (
    <span className="num">
      <input
      type="number"
      onBlur={reveal}
      aria-invalid={errors.length > 0}
      aria-label={props.label}
      value={Number.isFinite(props.value) ? props.value : ""}
      min={props.min}
      max={props.max}
      step={props.step ?? 1}
      onChange={(e) => props.onChange(e.target.value === "" ? NaN : Number(e.target.value))}
    />
      {errors[0] && (
        <span className="warn small" role="alert">
          {errors[0]}
        </span>
      )}
    </span>
  );
}

export function SettingsView(props: { canWrite: boolean; settings: FileLoad<SettingsFile> | null; onSave: (file: SettingsFile) => Promise<void> }) {
  const { canWrite, settings, onSave } = props;
  if (!canWrite) return <section className="card">Erst im Reiter „Training“ den Datenordner wählen und einrichten. Die Einstellungen werden dort gespeichert.</section>;
  if (!settings) return <Loading what="Einstellungen" />;
  if (settings.state === "invalid")
    return (
      <section className="card">
        <p className="banner error" role="alert">
          <code>einstellungen.json</code> im Datenordner ist ungültig ({settings.reason}).
        </p>
        <div className="row">
          <p>Die Datei prüfen oder mit den Vorgaben aus dem Konzept überschreiben.</p>
          <button onClick={() => onSave(defaultSettings())}>Mit Vorgaben überschreiben</button>
        </div>
      </section>
    );
  const saved = settings.state === "ok" ? settings.data : defaultSettings();
  return <Editor saved={saved} isNew={settings.state === "missing"} onSave={onSave} />;
}

function Editor(props: { saved: SettingsFile; isNew: boolean; onSave: (file: SettingsFile) => Promise<void> }) {
  const [draft, setDraft] = useState<SettingsFile>(props.saved);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(props.saved), [props.saved]);

  const urlOk = settingsFileSchema.shape.playerUrl.safeParse(draft.playerUrl).success;
  const { errors: urlErrors, reveal: revealUrl } = useErrorsAfterLeaving(urlOk ? [] : ["Bitte eine Adresse mit https:// eingeben"]);

  const g = draft.generator;
  const setG = (patch: Partial<GeneratorSettings>) => setDraft((d) => ({ ...d, generator: { ...d.generator, ...patch } }));
  const setSafety = (patch: Partial<Safety>) => setG({ safety: { ...g.safety, ...patch } });
  const dirty = props.isNew || JSON.stringify(draft) !== JSON.stringify(props.saved);
  const targetSum = workoutKinds.reduce((s, k) => s + (g.targetMix[k] || 0), 0);
  const preview = Number.isInteger(g.packageSize) && g.packageSize >= 6 && g.packageSize <= 12 ? scaleMix(g.mix, g.packageSize) : null;

  async function save() {
    const parsed = settingsFileSchema.safeParse(draft);
    if (!parsed.success) {
      const i = parsed.error.issues[0];
      setProblem(`Nicht gespeichert. Bitte prüfen: ${fieldName(i?.path ?? [])} – ${i?.message}`);
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      await props.onSave(parsed.data);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {props.isNew && (
        <p className="banner ok" role="status">
          Noch keine Einstellungen gespeichert. Angezeigt werden die Vorschläge aus dem Konzept; „Speichern“ legt <code>einstellungen.json</code> im Datenordner an.
        </p>
      )}

      <section className="card">
        <h2>Paket-Mix</h2>
        <p className="muted small">Wie viele Workouts welcher Art ein Paket enthält. Die Zahlen sind Anteile und werden auf die Paketgröße umgerechnet.</p>
        <div className="grid-form">
          <label>Paketgröße (6–12)</label>
          <Num label="Paketgröße" value={g.packageSize} min={6} max={12} onChange={(n) => setG({ packageSize: n })} />
          {workoutKinds.map((k) => (
            <FragmentRow key={k} label={kindLabels[k]}>
              <Num label={`Mix ${kindLabels[k]}`} value={g.mix[k]} min={0} max={12} onChange={(n) => setG({ mix: { ...g.mix, [k]: n } })} />
              {preview && <span className="muted small">→ {preview[k]} im Paket</span>}
            </FragmentRow>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Ziel-Mix über die Historie</h2>
        <p className="muted small">Verteilung, die über die letzten Tage erreicht werden soll. Fehlt eine Art, verschiebt der Generator bis zu der eingestellten Zahl von Plätzen dorthin.</p>
        <label className="check">
          <input type="checkbox" checked={g.progression !== false} onChange={(e) => setG({ progression: e.target.checked })} /> Progression: Gewicht und Wdh. aus dem letzten
          Ergebnis derselben Übung ableiten (Doppelprogression)
        </label>
        <label className="check">
          <input type="checkbox" checked={g.balanceWithHistory} onChange={(e) => setG({ balanceWithHistory: e.target.checked })} /> Paket an die Historie anpassen
        </label>
        <div className="grid-form">
          {workoutKinds.map((k) => (
            <FragmentRow key={k} label={`${kindLabels[k]} %`}>
              <Num label={`Ziel ${kindLabels[k]}`} value={g.targetMix[k]} min={0} max={100} onChange={(n) => setG({ targetMix: { ...g.targetMix, [k]: n } })} />
            </FragmentRow>
          ))}
          <label>Summe</label>
          <span className={targetSum === 100 ? "muted" : "warn"}>{targetSum} %{targetSum !== 100 && " (wird anteilig gerechnet)"}</span>
          <label>Zeitraum in Tagen</label>
          <Num label="Zeitraum" value={g.historyDays} min={3} max={42} onChange={(n) => setG({ historyDays: n })} />
          <label>Höchstens verschobene Plätze</label>
          <Num label="Verschiebung" value={g.maxShift} min={0} max={6} onChange={(n) => setG({ maxShift: n })} />
        </div>
      </section>

      <section className="card">
        <h2>Zeitfenster und Formate</h2>
        <div className="grid-form">
          {g.windows.map((w, i) => (
            <FragmentRow key={i} label={`Fenster ${i + 1} (Min.)`}>
              <Num label="von" value={w[0]} min={20} max={180} onChange={(n) => setG({ windows: g.windows.map((x, j) => (j === i ? [n, x[1]] : x)) })} />
              <span>–</span>
              <Num label="bis" value={w[1]} min={20} max={180} onChange={(n) => setG({ windows: g.windows.map((x, j) => (j === i ? [x[0], n] : x)) })} />
              <button className="link" disabled={g.windows.length <= 1} onClick={() => setG({ windows: g.windows.filter((_, j) => j !== i) })}>
                entfernen
              </button>
            </FragmentRow>
          ))}
        </div>
        <button disabled={g.windows.length >= 8} onClick={() => setG({ windows: [...g.windows, [20, 30]] })}>
          Zeitfenster hinzufügen
        </button>
        <h3>Formate für Metcon, Bodyweight und Hybrid</h3>
        <div className="options">
          {generatorFormats.map((f) => (
            <label key={f} className="check">
              <input
                type="checkbox"
                checked={g.formats.includes(f)}
                onChange={(e) => setG({ formats: e.target.checked ? generatorFormats.filter((x) => x === f || g.formats.includes(x)) : g.formats.filter((x) => x !== f) })}
              />{" "}
              {formatLabels[f]}
            </label>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Sicherheitsregeln</h2>
        <div className="grid-form">
          {SAFETY_FIELDS.map((f) => (
            <FragmentRow key={f.key} label={f.label}>
              <Num label={f.label} value={g.safety[f.key]} min={f.min ?? 0} max={f.max} onChange={(n) => setSafety({ [f.key]: n })} />
            </FragmentRow>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={g.safety.advancedOnlyIfMastered} onChange={(e) => setSafety({ advancedOnlyIfMastered: e.target.checked })} /> Fortgeschrittene Übungen nur, wenn
          als „beherrscht“ markiert
        </label>
        <p className="muted small">Immer aktiv: kein Maximaltest (Kraftsätze mindestens 5 Wdh.), Alternativen bringen keine zusätzlichen Sprünge, Überkopf- oder Hinge-Lasten.</p>
      </section>

      <section className="card">
        <h2>Design und Player</h2>
        <div className="grid-form">
          <label>Darstellung</label>
          <select value={draft.design.theme} onChange={(e) => setDraft((d) => ({ ...d, design: { ...d.design, theme: e.target.value as "dark" | "light" } }))}>
            <option value="dark">Dunkel</option>
            <option value="light">Hell</option>
          </select>
          <label>Akzentfarbe</label>
          <span className="actions">
            {(Object.keys(accents) as Accent[]).map((a) => (
              <button
                key={a}
                className="swatch"
                aria-pressed={draft.design.accent === a}
                style={{ background: accents[a] }}
                title={accentLabels[a]}
                onClick={() => setDraft((d) => ({ ...d, design: { ...d.design, accent: a } }))}
              >
                {accentLabels[a]}
              </button>
            ))}
          </span>
          <label>Adresse des Players</label>
          <input type="text" value={draft.playerUrl} size={44} onChange={(e) => setDraft((d) => ({ ...d, playerUrl: e.target.value.trim() }))} onBlur={revealUrl} aria-invalid={urlErrors.length > 0} />
          {urlErrors[0] && (
            <>
              <span />
              <span className="warn small" role="alert">
                {urlErrors[0]}
              </span>
            </>
          )}
        </div>
        <p className="muted small">Design gilt für das Studio. Der Player behält vorerst sein Aussehen.</p>
      </section>

      {problem && (
        <p className="banner error" role="alert">
          {problem}
        </p>
      )}
      <div className="actions sticky-actions">
        <button className="primary" disabled={!dirty || busy} onClick={save}>
          Speichern
        </button>
        <button disabled={!dirty || busy || props.isNew} onClick={() => setDraft(props.saved)}>
          Änderungen verwerfen
        </button>
        <button onClick={() => setDraft(defaultSettings())}>Auf Konzept-Vorgaben zurücksetzen</button>
      </div>
    </div>
  );
}

const FIELD_NAMES: Record<string, string> = {
  packageSize: "Paketgröße",
  mix: "Paket-Mix",
  targetMix: "Ziel-Mix",
  historyDays: "Zeitraum in Tagen",
  maxShift: "Höchstens verschobene Plätze",
  windows: "Zeitfenster",
  formats: "Formate",
  playerUrl: "Adresse des Players",
  ...Object.fromEntries(SAFETY_FIELDS.map((f) => [f.key, f.label])),
  ...kindLabels,
};

/** "generator.mix.metcon" → "Paket-Mix › Metcon" */
function fieldName(path: readonly PropertyKey[]): string {
  const names = path.flatMap((p) => (typeof p === "number" ? [String(p + 1)] : FIELD_NAMES[String(p)] ? [FIELD_NAMES[String(p)]!] : []));
  return names.join(" › ") || "Einstellungen";
}

function FragmentRow(props: { label: string; children: React.ReactNode }) {
  return (
    <>
      <label>{props.label}</label>
      <span className="actions">{props.children}</span>
    </>
  );
}
