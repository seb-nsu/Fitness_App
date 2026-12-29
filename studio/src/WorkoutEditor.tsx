import { useMemo, useState } from "react";
import { blockTypes, workoutKinds, type Item } from "@fitcore/shared";
import type { Exercise } from "@fitcore/shared/exercise";
import { editItem, fromEditable, move, type EditBlock, type EditItem, type EditWorkout } from "@fitcore/shared/editor";
import { kindLabels, type GeneratedWorkout, type ItemEnv } from "@fitcore/shared/generator";
import { weightsFor } from "@fitcore/shared/profile";
import { useErrorsAfterLeaving } from "./errors.ts";
import { fold } from "./exercises.ts";

// Workout editor (v1.1): change a workout of the package or build one by hand.
// Exercises come only from the catalogue entries usable at the location.

const BLOCK_LABEL: Record<EditBlock["t"], string> = { warmup: "Warm-up", strength: "Kraft", metcon: "Metcon", cooldown: "Cool-down" };
const FORMATS = ["", "amrap", "emom", "fortime", "sets"] as const;
const FORMAT_LABEL: Record<(typeof FORMATS)[number], string> = { "": "ohne", amrap: "AMRAP", emom: "EMOM", fortime: "For Time", sets: "Sätze" };

function NumberField(props: { label: string; value: number | undefined; onChange: (n: number | undefined) => void; max?: number; step?: number }) {
  return (
    <label className="mini">
      {props.label}
      <input
        type="number"
        min={0}
        max={props.max ?? 10_000}
        step={props.step ?? 1}
        value={props.value ?? ""}
        onChange={(e) => props.onChange(e.target.value === "" ? undefined : Number(e.target.value))}
      />
    </label>
  );
}

function setAmount(item: Item, key: "r" | "s" | "m" | "kg", value: number | undefined): Item {
  const next = { ...item };
  if (value === undefined || Number.isNaN(value)) delete next[key];
  else next[key] = value;
  return next;
}

export function WorkoutEditor(props: {
  initial: EditWorkout;
  reasons: string[];
  env: ItemEnv;
  catalog: ReadonlyMap<string, Exercise>;
  usable: readonly Exercise[];
  onSave: (w: GeneratedWorkout) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<EditWorkout>(props.initial);
  const [picker, setPicker] = useState<{ block: number; item: number | null } | null>(null);
  const usableIds = useMemo(() => new Set(props.usable.map((e) => e.id)), [props.usable]);
  const check = useMemo(
    () => fromEditable(draft, { catalog: props.catalog, settings: props.env.settings, usable: usableIds }, [...props.reasons.filter((r) => r !== "Von Hand bearbeitet"), "Von Hand bearbeitet"]),
    [draft, props.catalog, props.env.settings, usableIds, props.reasons],
  );

  const { errors, reveal } = useErrorsAfterLeaving(check.errors);

  const setBlock = (bi: number, patch: Partial<EditBlock>) => setDraft((d) => ({ ...d, b: d.b.map((b, i) => (i === bi ? { ...b, ...patch } : b)) }));
  const setItem = (bi: number, ii: number, it: EditItem) => setBlock(bi, { x: draft.b[bi]!.x.map((x, i) => (i === ii ? it : x)) });

  function choose(ex: Exercise) {
    if (!picker) return;
    const { block: bi, item: ii } = picker;
    const old = ii !== null ? draft.b[bi]!.x[ii] : undefined;
    const keep = old ? { ...(old.item.r !== undefined ? { r: old.item.r } : {}), ...(old.item.s !== undefined ? { s: old.item.s } : {}) } : undefined;
    const next = editItem(props.env, ex, ex.measure[0] === "distance" ? undefined : keep);
    setBlock(bi, { x: ii === null ? [...draft.b[bi]!.x, next] : draft.b[bi]!.x.map((x, i) => (i === ii ? next : x)) });
    setPicker(null);
  }

  return (
    <section className="card workout editor" onBlur={(e) => e.target instanceof HTMLInputElement && e.target.type !== "search" && reveal()}>
      <div className="editor-head">
        <label className="mini grow">
          Name
          <input type="text" maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label className="mini">
          Art
          <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as EditWorkout["kind"] })}>
            {workoutKinds.map((k) => (
              <option key={k} value={k}>
                {kindLabels[k]}
              </option>
            ))}
          </select>
        </label>
        <NumberField label="Min." value={draft.min} max={180} onChange={(n) => setDraft({ ...draft, min: n ?? 0 })} />
        <label className="mini">
          Belastung
          <select value={draft.load} onChange={(e) => setDraft({ ...draft, load: Number(e.target.value) as 1 | 2 | 3 })}>
            <option value={1}>leicht</option>
            <option value={2}>mittel</option>
            <option value={3}>hoch</option>
          </select>
        </label>
      </div>

      {draft.b.map((b, bi) => (
        <div key={bi} className="block edit-block">
          <div className="edit-row">
            <select value={b.t} onChange={(e) => setBlock(bi, { t: e.target.value as EditBlock["t"] })} aria-label="Blockart">
              {blockTypes.map((t) => (
                <option key={t} value={t}>
                  {BLOCK_LABEL[t]}
                </option>
              ))}
            </select>
            <select
              value={b.fmt && b.fmt in FORMAT_LABEL ? b.fmt : ""}
              onChange={(e) => {
                const fmt = e.target.value as (typeof FORMATS)[number];
                const { fmt: _f, ...rest } = b;
                setDraft((d) => ({ ...d, b: d.b.map((x, i) => (i === bi ? { ...rest, ...(fmt ? { fmt } : {}) } : x)) }));
              }}
              aria-label="Format"
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {FORMAT_LABEL[f]}
                </option>
              ))}
            </select>
            <NumberField label="Zeitlimit" value={b.cap} max={180} onChange={(n) => setBlock(bi, { cap: n })} />
            <NumberField label={b.fmt === "sets" ? "Sätze" : "Runden"} value={b.rounds} max={100} onChange={(n) => setBlock(bi, { rounds: n })} />
            <span className="actions">
              <button className="link" disabled={bi === 0} onClick={() => setDraft({ ...draft, b: move(draft.b, bi, bi - 1) })} title="nach oben">
                ↑
              </button>
              <button className="link" disabled={bi === draft.b.length - 1} onClick={() => setDraft({ ...draft, b: move(draft.b, bi, bi + 1) })} title="nach unten">
                ↓
              </button>
              <button className="link" onClick={() => setDraft({ ...draft, b: draft.b.filter((_, i) => i !== bi) })}>
                Block entfernen
              </button>
            </span>
          </div>
          <ul className="edit-items">
            {b.x.map((it, ii) => {
              const ex = it.exerciseId ? props.catalog.get(it.exerciseId) : undefined;
              const weights = ex ? weightsFor(ex, props.env.location) : [];
              return (
                <li key={ii}>
                  <span className="edit-name">{it.item.n}</span>
                  <NumberField label="Wdh" value={it.item.r} max={1000} onChange={(n) => setItem(bi, ii, { ...it, item: setAmount(it.item, "r", n) })} />
                  <NumberField label="Sek." value={it.item.s} max={3600} onChange={(n) => setItem(bi, ii, { ...it, item: setAmount(it.item, "s", n) })} />
                  <NumberField label="m" value={it.item.m} max={20_000} step={50} onChange={(n) => setItem(bi, ii, { ...it, item: setAmount(it.item, "m", n) })} />
                  {weights.length > 0 ? (
                    <label className="mini">
                      kg
                      <select value={it.item.kg ?? ""} onChange={(e) => setItem(bi, ii, { ...it, item: setAmount(it.item, "kg", e.target.value === "" ? undefined : Number(e.target.value)) })}>
                        <option value="">–</option>
                        {weights.map((w) => (
                          <option key={w} value={w}>
                            {w.toLocaleString("de-DE")}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <NumberField label="kg" value={it.item.kg} max={500} step={0.5} onChange={(n) => setItem(bi, ii, { ...it, item: setAmount(it.item, "kg", n) })} />
                  )}
                  <span className="actions">
                    <button className="link" disabled={ii === 0} onClick={() => setBlock(bi, { x: move(b.x, ii, ii - 1) })}>
                      ↑
                    </button>
                    <button className="link" disabled={ii === b.x.length - 1} onClick={() => setBlock(bi, { x: move(b.x, ii, ii + 1) })}>
                      ↓
                    </button>
                    <button className="link" onClick={() => setPicker({ block: bi, item: ii })}>
                      Ersetzen
                    </button>
                    <button className="link" onClick={() => setBlock(bi, { x: b.x.filter((_, i) => i !== ii) })}>
                      ✕
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          {picker?.block === bi ? (
            <ExercisePicker usable={props.usable} title={picker.item === null ? "Übung hinzufügen" : "Übung ersetzen"} onPick={choose} onCancel={() => setPicker(null)} />
          ) : (
            <button className="link" onClick={() => setPicker({ block: bi, item: null })}>
              + Übung
            </button>
          )}
        </div>
      ))}
      <button className="link" disabled={draft.b.length >= 8} onClick={() => setDraft({ ...draft, b: [...draft.b, { t: "metcon", fmt: "amrap", cap: 10, x: [] }] })}>
        + Block
      </button>

      {errors.map((e) => (
        <p key={e} className="banner error small" role="alert">
          {e}
        </p>
      ))}
      {check.warnings.map((w) => (
        <p key={w} className="banner warnbox small">
          {w}
        </p>
      ))}
      <div className="actions">
        <button className="primary" onClick={() => (check.workout ? props.onSave(check.workout) : reveal())}>
          Übernehmen
        </button>
        <button onClick={props.onCancel}>Abbrechen</button>
      </div>
    </section>
  );
}

function ExercisePicker(props: { usable: readonly Exercise[]; title: string; onPick: (ex: Exercise) => void; onCancel: () => void }) {
  const [q, setQ] = useState("");
  const words = fold(q).split(/\s+/).filter(Boolean);
  const hits = props.usable
    .filter((e) => words.length > 0 && words.every((w) => fold([e.nameDe, e.nameEn, e.id, ...e.aliases].join(" ")).includes(w)))
    .slice(0, 12);
  return (
    <div className="picker">
      <div className="edit-row">
        <input type="search" autoFocus placeholder={`${props.title}: Name suchen …`} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="link" onClick={props.onCancel}>
          Abbrechen
        </button>
      </div>
      {words.length > 0 && hits.length === 0 && <p className="muted small">Keine passende Übung an diesem Ort.</p>}
      <ul>
        {hits.map((e) => (
          <li key={e.id}>
            <button className="link pick" onClick={() => props.onPick(e)}>
              {e.nameDe}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
